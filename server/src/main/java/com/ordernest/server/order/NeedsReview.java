package com.ordernest.server.order;

import java.time.LocalDate;
import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;

/** Open orders whose delivery date passed a while ago: probably delivered but not marked. */
final class NeedsReview {

    static final int SNOOZE_DAYS = 3;

    record Settings(boolean enabled, int days) {
    }

    private NeedsReview() {
    }

    /** Not set means on, 5 days. */
    static Settings of(Document shop) {
        Document saved = shop.get("needsReview") instanceof Document d ? d : new Document();
        int days = saved.get("days") instanceof Number n && n.doubleValue() == Math.rint(n.doubleValue()) ? n.intValue() : 5;
        return new Settings(!Boolean.FALSE.equals(saved.get("enabled")), Math.clamp(days, 1, 60));
    }

    /** The orders of one shop that need review right now. */
    static Document filter(ObjectId shop, Settings settings, LocalDate today, Object status) {
        Date now = new Date();
        return new Document("shop", shop)
                .append("status", status)
                .append("expectedDeliveryDate", new Document("$lte", Days.startUtc(today.minusDays(settings.days()))))
                .append("$or", List.of(
                        new Document("reviewSnoozedUntil", new Document("$exists", false)),
                        new Document("reviewSnoozedUntil", null),
                        new Document("reviewSnoozedUntil", new Document("$lte", now))));
    }

    static Document probablyDelivered() {
        return new Document("$in", OrderStatuses.PROBABLY_DELIVERED);
    }

    static Document late() {
        List<String> not = new java.util.ArrayList<>(OrderStatuses.FINISHED);
        not.addAll(OrderStatuses.PROBABLY_DELIVERED);
        return new Document("$nin", not);
    }
}
