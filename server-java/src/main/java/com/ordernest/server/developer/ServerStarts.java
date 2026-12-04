package com.ordernest.server.developer;

import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

/**
 * Remembers every time the server starts. On Render's free plan a start is either a wake-up after being idle or a new
 * deploy, so the number of starts shows how often visitors waited for the server to wake.
 */
@Component
class ServerStarts {

    static final String COLLECTION = "serverstarts";
    private static final int KEEP = 300;
    private static final Logger log = LoggerFactory.getLogger(ServerStarts.class);

    private final MongoTemplate mongo;
    private final Environment env;

    ServerStarts(MongoTemplate mongo, Environment env) {
        this.mongo = mongo;
        this.env = env;
    }

    @EventListener(ApplicationReadyEvent.class)
    void started() {
        try {
            String commit = env.getProperty("RENDER_GIT_COMMIT", "");
            mongo.getCollection(COLLECTION).insertOne(new Document("at", new Date())
                    .append("commit", commit.length() > 7 ? commit.substring(0, 7) : commit));
            // keep the newest ones only
            List<Document> old = mongo.getCollection(COLLECTION).find().sort(new Document("at", -1)).skip(KEEP)
                    .projection(new Document("_id", 1)).into(new java.util.ArrayList<>());
            if (!old.isEmpty()) {
                mongo.getCollection(COLLECTION).deleteMany(new Document("_id", new Document("$in",
                        old.stream().map(d -> d.get("_id")).toList())));
            }
        } catch (RuntimeException e) {
            log.warn("Could not note the server start: {}", e.getMessage());
        }
    }

    /** The newest starts, newest first. */
    List<Document> recent(int limit) {
        return mongo.getCollection(COLLECTION).find().sort(new Document("at", -1)).limit(limit)
                .into(new java.util.ArrayList<>());
    }

    long since(Date from) {
        return mongo.getCollection(COLLECTION).countDocuments(new Document("at", new Document("$gte", from)));
    }
}
