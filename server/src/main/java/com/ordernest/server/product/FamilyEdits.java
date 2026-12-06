package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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

/** Changing a product's name, notes, categories and catalog tick. */
@Component
class FamilyEdits {

    private final MongoTemplate mongo;
    private final Families families;

    FamilyEdits(MongoTemplate mongo, Families families) {
        this.mongo = mongo;
        this.families = families;
    }

    static final int MAX_CATEGORIES_PER_PRODUCT = 10;

    /**
     * @param skip  not sent, or not the admin: the categories stay as they are
     * @param ids   the chosen categories, the first one is the main one
     * @param names their names, in the same order
     */
    record Category(boolean skip, List<ObjectId> ids, List<String> names) {
    }

    /**
     * Only the admin sets the categories: "categories" (a list), or the older "category" (one id, or null for none).
     */
    Category category(Account account, ObjectId shop, JsonNode body) {
        boolean list = body.has("categories");
        if (!account.isAdmin() || !(list || body.has("category"))) {
            return new Category(true, List.of(), List.of());
        }
        List<String> sent = new ArrayList<>();
        if (list) {
            JsonNode items = body.get("categories");
            if (items.isArray()) {
                for (JsonNode item : items) {
                    String id = ProductInput.textOf(item);
                    if (id == null || !Ids.valid(id)) {
                        throw new ProductInput.Wrong("Please choose a category.");
                    }
                    sent.add(id);
                }
            } else if (!items.isNull()) {
                throw new ProductInput.Wrong("Please choose a category.");
            }
        } else {
            JsonNode one = body.get("category");
            if (!(one.isNull() || "".equals(ProductInput.textOf(one)))) {
                String id = ProductInput.textOf(one);
                if (id == null || !Ids.valid(id)) {
                    throw new ProductInput.Wrong("Please choose a category.");
                }
                sent.add(id);
            }
        }
        List<String> ids = sent.stream().distinct().toList();
        if (ids.size() > MAX_CATEGORIES_PER_PRODUCT) {
            throw new ProductInput.Wrong("A product can be in up to " + MAX_CATEGORIES_PER_PRODUCT + " categories.");
        }
        if (ids.isEmpty()) {
            return new Category(false, List.of(), List.of());
        }
        List<Document> found = mongo.find(Query.query(Criteria.where("shop").is(shop)
                .and("_id").in(ids.stream().map(ObjectId::new).toList())), Document.class, Families.CATEGORIES);
        if (found.size() != ids.size()) {
            throw new ProductInput.Wrong("Please choose a category.");
        }
        List<ObjectId> chosen = new ArrayList<>();
        List<String> names = new ArrayList<>();
        for (String id : ids) {
            Document one = found.stream().filter(c -> c.get("_id").toString().equals(id)).findFirst().orElseThrow();
            chosen.add(one.getObjectId("_id"));
            names.add(one.getString("name"));
        }
        return new Category(false, chosen, names);
    }

    record Rename(String name, String nameKey, boolean same) {
    }

    /** Is this a good new name for the product? Nothing is changed. */
    Rename checkRename(ObjectId shop, Document family, String typed, boolean consistent) {
        String name = Families.displayName(typed, consistent);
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

    /** Notes, categories (admin only) and the catalog tick. @return what changed; the family is saved */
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
        List<String> before = Families.categoryIds(family);
        List<String> after = category.ids().stream().map(ObjectId::toString).toList();
        if (!category.skip() && !before.equals(after)) {
            Map<String, String> oldNames = new HashMap<>();
            if (!before.isEmpty()) {
                mongo.find(Query.query(Criteria.where("shop").is(shop).and("_id").in(before.stream().map(ObjectId::new).toList())),
                        Document.class, Families.CATEGORIES).forEach(c -> oldNames.put(c.get("_id").toString(), c.getString("name")));
            }
            String from = String.join(", ", before.stream().map(oldNames::get).filter(Objects::nonNull).toList());
            changes.add(new Change("Category", orNone(from), orNone(String.join(", ", category.names()))));
            family.put("categories", new ArrayList<>(category.ids()));
            update.set("categories", new ArrayList<>(category.ids()));
            update.inc("__v", 1); // the Node server counts a version when a list is replaced
            if (category.ids().isEmpty()) {
                family.remove("category");
                update.unset("category");
            } else {
                family.put("category", category.ids().get(0));
                update.set("category", category.ids().get(0));
            }
        }
        // delivery: "only my delivery area" (true) or everywhere (false: the field is removed)
        JsonNode onlyHere = body.get("deliveryOnlyHere");
        boolean nowOnlyHere = Boolean.TRUE.equals(family.get("deliveryOnlyHere"));
        if (onlyHere != null && onlyHere.isBoolean() && onlyHere.booleanValue() != nowOnlyHere) {
            changes.add(new Change("Delivery", nowOnlyHere ? "Only my delivery area" : "Everywhere",
                    onlyHere.booleanValue() ? "Only my delivery area" : "Everywhere"));
            if (onlyHere.booleanValue()) {
                family.put("deliveryOnlyHere", true);
                update.set("deliveryOnlyHere", true);
            } else {
                family.remove("deliveryOnlyHere");
                update.unset("deliveryOnlyHere");
            }
        }
        // price in the customer catalog: hidden for this product (true) or shown as usual (false: the field is removed)
        JsonNode hidePrice = body.get("hidePrice");
        boolean nowHidden = Boolean.TRUE.equals(family.get("hidePrice"));
        if (hidePrice != null && hidePrice.isBoolean() && hidePrice.booleanValue() != nowHidden) {
            changes.add(new Change("Catalog price", nowHidden ? "Hidden" : "Shown", hidePrice.booleanValue() ? "Hidden" : "Shown"));
            if (hidePrice.booleanValue()) {
                family.put("hidePrice", true);
                update.set("hidePrice", true);
            } else {
                family.remove("hidePrice");
                update.unset("hidePrice");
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
        for (String field : List.of("notes", "images", "categories")) {
            if (!family.containsKey(field)) {
                Object value = field.equals("notes") ? "" : List.of();
                update.set(field, value);
                family.put(field, value);
                if (!field.equals("notes")) {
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
