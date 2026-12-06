package com.ordernest.server.shop;

import java.util.Map;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;

import com.ordernest.server.common.ApiException;

/**
 * Reading and writing shops. Only the named fields are ever written, and the
 * catalog link is never read along.
 */
@Repository
public class Shops {

    private static final String COLLECTION = "shops";

    private final MongoTemplate mongo;

    Shops(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    Document byId(ObjectId id) {
        return mongo.findOne(without(Query.query(Criteria.where("_id").is(id))), Document.class, COLLECTION);
    }

    public Document ownedBy(ObjectId owner) {
        return mongo.findOne(without(Query.query(Criteria.where("owner").is(owner))), Document.class, COLLECTION);
    }

    Document insert(Document shop) {
        return mongo.insert(shop, COLLECTION);
    }

    /** Changes the owner's shop and gives it back as it now is; 404 when there is none. */
    Document change(ObjectId owner, Map<String, Object> values) {
        Update update = new Update();
        values.forEach(update::set);
        Document shop = mongo.findAndModify(without(Query.query(Criteria.where("owner").is(owner))), update,
                FindAndModifyOptions.options().returnNew(true), Document.class, COLLECTION);
        if (shop == null) {
            throw ApiException.error(404, "Shop not found");
        }
        return shop;
    }

    private static Query without(Query query) {
        query.fields().exclude("catalog");
        return query;
    }
}
