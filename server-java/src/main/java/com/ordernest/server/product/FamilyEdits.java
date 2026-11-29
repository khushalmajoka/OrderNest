package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import com.ordernest.server.activity.ActivityLog.Change;
import com.ordernest.server.common.Ids;
import com.ordernest.server.security.Account;

import tools.jackson.databind.JsonNode;

/** Changing a product's name, notes, category and catalog tick. */
@Component
class FamilyEdits {

    private final MongoTemplate mongo;
    private final Families families;

    FamilyEdits(MongoTemplate mongo, Families families) {
        this.mongo = mongo;
        this.families = families;
    }

    /** @param skip not sent, or not the admin: the category stays as it is */
    record Category(boolean skip, ObjectId id, String name) {
    }

    /** Only the admin sets a category. */
    Category category(Account account, ObjectId shop, JsonNode body) {
        if (!account.isAdmin() || !body.has("category")) {
            return new Category(true, null, null);
        }
        JsonNode sent = body.get("category");
        if (sent.isNull() || "".equals(ProductInput.textOf(sent))) {
            return new Category(false, null, null);
        }
        String id = ProductInput.textOf(sent);
        Document found = Ids.valid(id) ? families.one(Families.CATEGORIES, Families.mine(new ObjectId(id), shop)) : null;
        if (found == null) {
            throw new ProductInput.Wrong("Please choose a category.");
        }
        return new Category(false, found.getObjectId("_id"), found.getString("name"));
    }

    record Rename(String name, String nameKey, boolean same) {
    }

    /** Is this a good new name for the product? Nothing is changed. */
    Rename checkRename(ObjectId shop, Document family, String typed) {
        String name = Families.cleanName(typed);
        if (name.isEmpty()) {
            throw new ProductInput.Wrong("Please enter the product name.");
        }
        String nameKey = Families.key(name);
        if (!nameKey.equals(family.getString("nameKey")) && mongo.exists(Query.query(Criteria.where("shop").is(shop)
                .and("nameKey").is(nameKey).and("_id").ne(family.get("_id"))), Families.FAMILIES)) {
            throw new ProductInput.Wrong("A product with this name already exists. Open it and add a size instead.");
        }
        return new Rename(name, nameKey, name.equals(family.getString("name")));
    }

    /** Every size gets the new name. The given family is updated too. @return the change, or null */
    Change rename(ObjectId shop, Document family, Rename rename) {
        if (rename.same()) {
            return null;
        }
        List<Document> sizes = mongo.find(Query.query(Criteria.where("shop").is(shop).and("family").is(family.get("_id"))),
                Document.class, Families.PRODUCTS);
        for (Document size : sizes) {
            mongo.updateFirst(Query.query(Criteria.where("_id").is(size.get("_id"))),
                    new Update().set("name", rename.name())
                            .set("nameKey", rename.nameKey() + "|" + str(size, "sizeLabel").toLowerCase(Locale.ROOT))
                            .set("updatedAt", new Date()),
                    Families.PRODUCTS);
        }
        String old = family.getString("name");
        family.put("name", rename.name());
        family.put("nameKey", rename.nameKey());
        save(family, new Update().set("name", rename.name()).set("nameKey", rename.nameKey()));
        return new Change("Name", old, rename.name());
    }

    /** Notes, category (admin only) and the catalog tick. @return what changed; the family is saved */
    List<Change> apply(Account account, ObjectId shop, Document family, JsonNode body) {
        List<Change> changes = new ArrayList<>();
        Update update = new Update();
        if (body.has("notes")) {
            String to = notes(body.get("notes"));
            if (!to.equals(str(family, "notes"))) {
                changes.add(new Change("Notes", orNone(str(family, "notes")), orNone(to)));
                family.put("notes", to);
                update.set("notes", to);
            }
        }
        Category category = category(account, shop, body);
        if (!category.skip() && !Objects.equals(family.get("category"), category.id())) {
            Document old = family.get("category") == null ? null
                    : families.one(Families.CATEGORIES, Criteria.where("_id").is(family.get("category")));
            changes.add(new Change("Category", orNone(str(old, "name")), orNone(Objects.toString(category.name(), ""))));
            if (category.id() == null) {
                family.remove("category");
                update.unset("category");
            } else {
                family.put("category", category.id());
                update.set("category", category.id());
            }
        }
        JsonNode inCatalog = body.get("inCatalog");
        boolean shown = Boolean.TRUE.equals(family.get("inCatalog"));
        if (inCatalog != null && inCatalog.isBoolean() && inCatalog.booleanValue() != shown) {
            changes.add(new Change("In catalog", shown ? "Yes" : "No", inCatalog.booleanValue() ? "Yes" : "No"));
            family.put("inCatalog", inCatalog.booleanValue());
            update.set("inCatalog", inCatalog.booleanValue());
        }
        if (!changes.isEmpty()) {
            save(family, update);
        }
        return changes;
    }

    static String notes(JsonNode sent) {
        return ProductInput.text(com.ordernest.server.common.JsValue.string(sent), 300);
    }

    // as the Node server saves a record: an older one gets what it was missing
    private void save(Document family, Update update) {
        for (String field : List.of("notes", "images")) {
            if (!family.containsKey(field)) {
                Object value = field.equals("notes") ? "" : List.of();
                update.set(field, value);
                family.put(field, value);
                if (field.equals("images")) {
                    update.inc("__v", 1); // the Node server counts a version when it adds a list
                }
            }
        }
        update.set("updatedAt", new Date());
        mongo.updateFirst(Query.query(Criteria.where("_id").is(family.get("_id"))), update, Families.FAMILIES);
    }

    private static String orNone(String text) {
        return text.isEmpty() ? "(none)" : text;
    }
}
