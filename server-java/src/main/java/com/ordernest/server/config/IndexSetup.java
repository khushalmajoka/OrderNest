package com.ordernest.server.config;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.mongodb.client.model.IndexOptions;

/**
 * Makes sure the database has the indexes the app relies on (the old Node server used to create them).
 * It only ever ADDS a missing index. If one cannot be made (for example old data has duplicates) it writes a
 * warning and carries on, so the server always starts.
 */
@Component
public class IndexSetup {

    private static final Logger log = LoggerFactory.getLogger(IndexSetup.class);
    private static final long DAY = 24 * 60 * 60L;

    private final MongoTemplate mongo;
    private final boolean enabled;

    IndexSetup(MongoTemplate mongo, @Value("${ordernest.indexes.enabled:true}") boolean enabled) {
        this.mongo = mongo;
        this.enabled = enabled;
    }

    private record Wanted(String collection, Document keys, IndexOptions options) {
    }

    private static Wanted plain(String collection, Document keys) {
        return new Wanted(collection, keys, new IndexOptions());
    }

    private static Wanted unique(String collection, Document keys) {
        return new Wanted(collection, keys, new IndexOptions().unique(true));
    }

    private static Document k(Object... pairs) {
        Document d = new Document();
        for (int i = 0; i < pairs.length; i += 2) {
            d.append((String) pairs[i], pairs[i + 1]);
        }
        return d;
    }

    static List<Wanted> wanted() {
        return List.of(
                plain("activities", k("shop", 1, "createdAt", -1)),
                new Wanted("activities", k("createdAt", 1), new IndexOptions().expireAfter(180 * DAY, TimeUnit.SECONDS)),
                unique("users", k("email", 1)),
                new Wanted("users", k("username", 1), new IndexOptions().unique(true).sparse(true)),
                unique("orders", k("shop", 1, "orderId", 1)),
                plain("orders", k("orderId", 1)),
                plain("orders", k("shop", 1, "createdAt", -1)),
                plain("orders", k("shop", 1, "updatedAt", -1)),
                unique("categories", k("shop", 1, "nameKey", 1)),
                unique("productfamilies", k("shop", 1, "nameKey", 1)),
                plain("productfamilies", k("shop", 1, "category", 1)),
                plain("productfamilies", k("shop", 1, "categories", 1)),
                new Wanted("shops", k("catalog.token", 1), new IndexOptions().unique(true).sparse(true)),
                unique("usagecounts", k("shop", 1, "day", 1, "feature", 1)),
                new Wanted("usagecounts", k("createdAt", 1), new IndexOptions().expireAfter(400 * DAY, TimeUnit.SECONDS)),
                unique("products", k("shop", 1, "nameKey", 1)),
                plain("products", k("shop", 1, "active", 1, "name", 1)),
                plain("products", k("shop", 1, "category", 1)),
                plain("products", k("shop", 1, "family", 1)),
                plain("productimages", k("shop", 1, "product", 1)),
                new Wanted("contactmessages", k("createdAt", 1), new IndexOptions().expireAfter(365 * DAY, TimeUnit.SECONDS)));
    }

    @EventListener(ApplicationReadyEvent.class)
    void atStart() {
        if (enabled) {
            ensure();
        }
    }

    /** Creates what is missing. Safe to run again and again. Returns how many could not be made. */
    public int ensure() {
        Map<String, Integer> done = new LinkedHashMap<>();
        int failed = 0;
        for (Wanted w : wanted()) {
            try {
                mongo.getCollection(w.collection()).createIndex(w.keys(), w.options());
                done.merge(w.collection(), 1, Integer::sum);
            } catch (RuntimeException e) {
                failed++;
                log.warn("Index {} on {} not made, skipped: {}", w.keys().toJson(), w.collection(), e.getMessage());
            }
        }
        log.info("Indexes checked: {} in place, {} skipped", done.values().stream().mapToInt(Integer::intValue).sum(), failed);
        return failed;
    }
}
