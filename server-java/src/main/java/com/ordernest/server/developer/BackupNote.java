package com.ordernest.server.developer;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.mongodb.client.model.ReplaceOptions;

/**
 * The free database has no automatic backups, so the developer makes one by hand about once a month and presses
 * "I made a backup". This only remembers that date and says how long ago it was. It never touches the data.
 */
@Component
class BackupNote {

    static final String COLLECTION = "devnotes";
    private static final String ID = "lastBackup";
    /** After this many days the page asks for a new backup. */
    static final long DUE_AFTER_DAYS = 30;

    private final MongoTemplate mongo;

    BackupNote(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    void markDone() {
        mongo.getCollection(COLLECTION).replaceOne(new Document("_id", ID),
                new Document("_id", ID).append("at", new Date()), new ReplaceOptions().upsert(true));
    }

    Map<String, Object> state() {
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("dueAfterDays", DUE_AFTER_DAYS);
        Document note = mongo.getCollection(COLLECTION).find(new Document("_id", ID)).first();
        if (note != null && note.get("at") instanceof Date at) {
            long days = Duration.between(at.toInstant(), Instant.now()).toDays();
            shown.put("lastAt", at.toInstant().toString());
            shown.put("daysAgo", days);
            shown.put("due", days >= DUE_AFTER_DAYS);
        } else {
            shown.put("lastAt", null);
            shown.put("due", true);
        }
        return shown;
    }
}
