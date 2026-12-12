package com.ordernest.server.order;

import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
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

    /**
     * Numbers that were jumped over and have no order yet. They are looked for
     * from "missingFrom" (set at the first jump) up to the last number counted.
     */
    record Missing(long from, long to, long count, List<Long> numbers) {
    }

    private static final Pattern NUMBER = Pattern.compile("^ORD-[0-9]{8}-([0-9]{1,7})-[0-9]+$");
    private static final int SHOWN = 50;

    Missing missing(ObjectId shop) {
        Document counted = mongo.getCollection("shops").find(new Document("_id", shop))
                .projection(new Document("totalOrderCount", 1).append("missingFrom", 1).append("unusedNumbers", 1)).first();
        if (counted == null || !(counted.get("missingFrom") instanceof Number start)
                || !(counted.get("totalOrderCount") instanceof Number total)) {
            return new Missing(0, 0, 0, List.of());
        }
        long from = start.longValue();
        long to = total.longValue();
        Set<Long> taken = new HashSet<>();
        mongo.getCollection("orders").find(new Document("shop", shop)).projection(new Document("orderId", 1)).forEach(o -> {
            Matcher m = NUMBER.matcher(String.valueOf(o.getString("orderId")));
            if (m.matches()) {
                taken.add(Long.valueOf(m.group(1)));
            }
        });
        if (counted.get("unusedNumbers") instanceof List<?> unused) {
            unused.stream().filter(Number.class::isInstance).forEach(n -> taken.add(((Number) n).longValue()));
        }
        long count = Math.max(0, to - from + 1) - taken.stream().filter(n -> n >= from && n <= to).count();
        List<Long> numbers = new ArrayList<>();
        for (long n = from; n <= to && numbers.size() < Math.min(SHOWN, count); n++) {
            if (!taken.contains(n)) {
                numbers.add(n);
            }
        }
        return new Missing(from, to, count, numbers);
    }

    /** The first jump decides where to start looking; later ones change nothing. */
    void watchFrom(ObjectId shop, long number) {
        mongo.getCollection("shops").updateOne(new Document("_id", shop).append("missingFrom", new Document("$exists", false)),
                new Document("$set", new Document("missingFrom", number)));
    }

    /** The admin says where to look from. */
    void lookFrom(ObjectId shop, long number) {
        mongo.getCollection("shops").updateOne(new Document("_id", shop),
                new Document("$set", new Document("missingFrom", number)));
    }

    /** A slip that was never used (torn, cancelled): stop asking about it. */
    void unused(ObjectId shop, long number) {
        mongo.getCollection("shops").updateOne(new Document("_id", shop),
                new Document("$addToSet", new Document("unusedNumbers", number)));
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
