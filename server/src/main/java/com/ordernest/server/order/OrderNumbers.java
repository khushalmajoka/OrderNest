package com.ordernest.server.order;

import java.util.stream.Collectors;
import java.util.stream.LongStream;
import org.bson.BsonRegularExpression;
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
            // after a clash inside this shop, take the very next numbers (so it matches what
            // next() showed); only after many clashes skip ahead by 1, 2, 4...
            int step = count + (attempt < 10 ? 0 : 1 << (attempt - 10));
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
            // a number typed by hand (from a paper slip) may be there already, on any day
            if (holder(shop, LongStream.range(total - count + 1, total + 1).boxed().toList()) == null) {
                return ids;
            }
        }
        throw new IllegalStateException("Could not allocate unique order IDs");
    }

    /** The order ID that already has one of these running numbers, or null. */
    String holder(ObjectId shop, List<Long> numbers) {
        String any = numbers.stream().map(String::valueOf).collect(Collectors.joining("|"));
        Document found = mongo.getCollection("orders")
                .find(new Document("shop", shop).append("orderId",
                        new BsonRegularExpression("^ORD-[0-9]{8}-(" + any + ")-[0-9]+$")))
                .projection(new Document("orderId", 1))
                .first();
        return found == null ? null : found.getString("orderId");
    }

    /** The number the next new order gets. */
    long next(ObjectId shop) {
        Document counted = mongo.getCollection("shops").find(new Document("_id", shop))
                .projection(new Document("totalOrderCount", 1)).first();
        Number total = counted == null ? null : (Number) counted.get("totalOrderCount");
        long next = (total == null ? 0 : total.longValue()) + 1;
        for (int tries = 0; tries < 1000 && holder(shop, List.of(next)) != null; tries++) {
            next++;
        }
        return next;
    }

    /** The admin sets where the counting goes on. The number must be free (see holder). */
    void continueFrom(ObjectId shop, long next) {
        mongo.getCollection("shops").updateOne(new Document("_id", shop),
                new Document("$set", new Document("totalOrderCount", next - 1)));
    }

    /**
     * The order ID for a number typed by a person, dated {@code date}. The counter
     * only ever moves forward here: an older number does not pull it back.
     */
    String claim(ObjectId shop, long number, String date) {
        Document counted = mongo.getCollection("shops").findOneAndUpdate(
                new Document("_id", shop),
                new Document("$max", new Document("totalOrderCount", number))
                        .append("$inc", new Document("dailyOrderCounts." + date, 1)),
                new FindOneAndUpdateOptions().returnDocument(ReturnDocument.AFTER)
                        .projection(new Document("dailyOrderCounts", 1)));
        if (counted == null) {
            throw new IllegalStateException("Shop not found");
        }
        long ofThatDay = ((Number) counted.get("dailyOrderCounts", Document.class).get(date)).longValue();
        return "ORD-" + date + "-" + number + "-" + ofThatDay;
    }
}
