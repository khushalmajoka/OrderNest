package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.mongodb.client.model.FindOneAndUpdateOptions;
import com.mongodb.client.model.ReturnDocument;
import com.ordernest.server.common.BusinessDay;

/**
 * Reserves order numbers for a shop. The counters are bumped in one atomic
 * step in the database, so two requests at the same moment (also one on the
 * Node server and one here) never get the same number.
 */
@Component
class OrderNumbers {

    private static final int MAX_ATTEMPTS = 20;

    private final MongoTemplate mongo;
    private final BusinessDay day;

    OrderNumbers(MongoTemplate mongo, BusinessDay day) {
        this.mongo = mongo;
        this.day = day;
    }

    List<String> reserve(ObjectId shop, int count) {
        String date = day.today();
        for (int attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            // after a clash inside this shop, skip ahead by 1, 2, 4...
            int step = count + (attempt == 0 ? 0 : 1 << (attempt - 1));
            Document counted = mongo.getCollection("shops").findOneAndUpdate(
                    new Document("_id", shop),
                    new Document("$inc", new Document("totalOrderCount", step).append("dailyOrderCounts." + date, step)),
                    new FindOneAndUpdateOptions().returnDocument(ReturnDocument.AFTER)
                            .projection(new Document("totalOrderCount", 1).append("dailyOrderCounts", 1)));
            if (counted == null) {
                throw new IllegalStateException("Shop not found");
            }
            long total = ((Number) counted.get("totalOrderCount")).longValue();
            long today = ((Number) counted.get("dailyOrderCounts", Document.class).get(date)).longValue();

            List<String> ids = new ArrayList<>(count);
            for (int i = 0; i < count; i++) {
                ids.add("ORD-" + date + "-" + (total - count + 1 + i) + "-" + (today - count + 1 + i));
            }
            Document taken = new Document("shop", shop).append("orderId", new Document("$in", ids));
            if (mongo.getCollection("orders").find(taken).projection(new Document("_id", 1)).first() == null) {
                return ids;
            }
        }
        throw new IllegalStateException("Could not allocate unique order IDs");
    }
}
