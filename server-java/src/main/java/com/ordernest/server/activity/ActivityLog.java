package com.ordernest.server.activity;

import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.ordernest.server.security.Account;

/**
 * Writes lines of the Activity history. Writing never slows down or breaks the
 * action itself: a failure is only printed in the server log.
 */
@Component
public class ActivityLog {

    private static final Logger log = LoggerFactory.getLogger(ActivityLog.class);

    private final MongoTemplate mongo;

    public ActivityLog(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    /** One changed thing, as readable text. */
    public record Change(String field, String from, String to) {
    }

    /** @param kind "order", "staff" or "product" */
    public void add(Account account, ObjectId shop, String kind, String action, String targetLabel, String summary,
            List<Change> changes) {
        if (shop == null) {
            return;
        }
        // the developer working inside a shop: the line says who really did it, never the owner
        Account.DeveloperActor developer = account.developerActor();
        Document actor = developer != null
                ? new Document("id", new ObjectId(developer.id())).append("name", developer.name()).append("role", "admin")
                : new Document("id", account.id()).append("name", account.name());
        if (developer == null) {
            if (account.username() != null) {
                actor.append("username", account.username());
            }
            actor.append("role", account.role());
        }
        List<Document> changed = changes.stream()
                .map(c -> new Document("field", c.field()).append("from", cut(c.from(), 200)).append("to", cut(c.to(), 200)))
                .toList();
        // the id is given here, so two lines of one action keep their order
        Document line = new Document("_id", new ObjectId())
                .append("shop", shop)
                .append("byDeveloper", developer != null)
                .append("actor", actor)
                .append("kind", kind)
                .append("action", action)
                .append("targetLabel", targetLabel)
                .append("summary", cut(summary, 500))
                .append("changes", changed)
                .append("createdAt", new Date())
                .append("__v", 0);
        Thread.ofVirtual().start(() -> {
            try {
                mongo.insert(line, "activities");
            } catch (RuntimeException e) {
                log.error("Could not write the activity: {}", e.getMessage());
            }
        });
    }

    private static String cut(String text, int length) {
        return text == null ? "" : text.substring(0, Math.min(length, text.length()));
    }
}
