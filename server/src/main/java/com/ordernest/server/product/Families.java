package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

/**
 * A product ("Frame") is a family; each size of it is a product record. Records
 * made before families existed are grouped by name the first time they are
 * needed: only links are added, nothing is deleted from a size, and no order is
 * touched.
 */
@Component
public class Families {

    static final String FAMILIES = "productfamilies";
    static final String PRODUCTS = "products";
    static final String CATEGORIES = "categories";
    static final String IMAGES = "productimages";
    static final int MAX_PICTURES = 5;

    private final MongoTemplate mongo;
    private final Map<ObjectId, Object> locks = new ConcurrentHashMap<>();

    Families(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    static String cleanName(String value) {
        return ProductNames.tidy(ProductInput.text(value, 100));
    }

    /** The name as it is saved: written the usual way when the shop has "Same style for product names" on, else as typed. */
    static String displayName(String value, boolean consistent) {
        return consistent ? cleanName(value) : ProductInput.text(value, 100);
    }

    static String key(String name) {
        return cleanName(name).toLowerCase(Locale.ROOT);
    }

    static Query query(Criteria criteria) {
        return Query.query(criteria);
    }

    static Criteria mine(ObjectId id, ObjectId shop) {
        return Criteria.where("_id").is(id).and("shop").is(shop);
    }

    Document one(String collection, Criteria criteria) {
        return mongo.findOne(Query.query(criteria), Document.class, collection);
    }

    /** A new family with everything a family starts with. May throw DuplicateKeyException. */
    Document create(ObjectId shop, String name, String nameKey, String notes, List<ObjectId> categories, boolean inCatalog) {
        Date now = new Date();
        Document family = new Document("_id", new ObjectId())
                .append("shop", shop)
                .append("name", name)
                .append("nameKey", nameKey)
                .append("notes", notes)
                .append("images", new ArrayList<>())
                .append("categories", new ArrayList<>(categories));
        if (!categories.isEmpty()) {
            family.append("category", categories.get(0));
        }
        if (inCatalog) {
            family.append("inCatalog", true);
        }
        family.append("createdAt", now).append("updatedAt", now).append("__v", 0);
        return mongo.insert(family, FAMILIES);
    }

    /** The family with this name, made if it does not exist yet. */
    Document ensure(ObjectId shop, String name, boolean consistent) {
        String clean = displayName(name, consistent);
        Criteria named = Criteria.where("shop").is(shop).and("nameKey").is(key(clean));
        Document found = one(FAMILIES, named);
        if (found != null) {
            return found;
        }
        try {
            return create(shop, clean, key(clean), "", List.of(), false);
        } catch (DuplicateKeyException e) {
            return one(FAMILIES, Criteria.where("shop").is(shop).and("nameKey").is(key(clean))); // made a moment ago
        }
    }

    boolean needed(ObjectId shop) {
        return mongo.exists(query(Criteria.where("shop").is(shop).and("family").is(null)), PRODUCTS);
    }

    /** Groups the shop's products that have no family yet. One run at a time per shop. */
    void ensureForShop(ObjectId shop) {
        synchronized (locks.computeIfAbsent(shop, key -> new Object())) {
            migrate(shop);
        }
    }

    private void migrate(ObjectId shop) {
        List<Document> orphans = mongo.find(query(Criteria.where("shop").is(shop).and("family").is(null))
                .with(Sort.by("createdAt")), Document.class, PRODUCTS);
        if (orphans.isEmpty()) {
            return;
        }
        Set<Object> categories = new LinkedHashSet<>();
        mongo.find(query(Criteria.where("shop").is(shop)), Document.class, CATEGORIES)
                .forEach(c -> categories.add(c.get("_id")));

        Map<String, List<Document>> groups = new LinkedHashMap<>();
        orphans.forEach(p -> groups.computeIfAbsent(key(str(p, "name")), k -> new ArrayList<>()).add(p));

        groups.forEach((nameKey, members) -> {
            Criteria named = Criteria.where("shop").is(shop).and("nameKey").is(nameKey);
            Document family = one(FAMILIES, named);
            boolean isNew = family == null;
            if (family == null) {
                ObjectId category = members.stream().map(m -> m.get("category"))
                        .filter(c -> c != null && categories.contains(c)).map(c -> (ObjectId) c).findFirst().orElse(null);
                try {
                    family = create(shop, cleanName(str(members.get(0), "name")), nameKey, joinNotes(members),
                            category == null ? List.of() : List.of(category), false);
                } catch (DuplicateKeyException e) {
                    family = one(FAMILIES, Criteria.where("shop").is(shop).and("nameKey").is(nameKey));
                }
            }
            ObjectId familyId = family.getObjectId("_id");
            Criteria thisFamily = Criteria.where("_id").is(familyId);
            List<Object> memberIds = members.stream().map(m -> m.get("_id")).toList();

            // pictures follow the product (the first 5 are kept)
            Set<Object> pictures = new LinkedHashSet<>();
            members.forEach(m -> pictures.addAll(list(m, "images")));
            if (!pictures.isEmpty()) {
                mongo.updateFirst(query(thisFamily),
                        new Update().addToSet("images").each(pictures.toArray()).set("updatedAt", new Date()), FAMILIES);
                List<Object> all = list(one(FAMILIES, Criteria.where("_id").is(familyId)), "images");
                if (all.size() > MAX_PICTURES) {
                    List<Object> keep = new ArrayList<>(all.subList(0, MAX_PICTURES));
                    List<Object> drop = new ArrayList<>(all.subList(MAX_PICTURES, all.size()));
                    mongo.updateFirst(query(Criteria.where("_id").is(familyId)),
                            new Update().set("images", keep).set("updatedAt", new Date()), FAMILIES);
                    mongo.remove(query(Criteria.where("shop").is(shop).and("_id").in(drop)), IMAGES);
                }
            }
            mongo.updateMulti(query(Criteria.where("shop").is(shop).and("product").in(memberIds)),
                    new Update().set("product", familyId).set("updatedAt", new Date()), IMAGES);
            mongo.updateMulti(query(Criteria.where("_id").in(memberIds).and("shop").is(shop)),
                    new Update().set("family", familyId), PRODUCTS);
            if (!isNew && str(family, "notes").isEmpty()) {
                String notes = joinNotes(members);
                if (!notes.isEmpty()) {
                    mongo.updateFirst(query(Criteria.where("_id").is(familyId).and("notes").is("")),
                            new Update().set("notes", notes).set("updatedAt", new Date()), FAMILIES);
                }
            }
        });
    }

    private static String joinNotes(List<Document> members) {
        String joined = String.join(" / ", members.stream()
                .map(m -> com.ordernest.server.common.JsText.trim(str(m, "notes")))
                .filter(n -> !n.isEmpty()).distinct().toList());
        return joined.substring(0, Math.min(300, joined.length()));
    }

    /**
     * The categories of a product, as ids in text form; the first is the main one. A product made before
     * the list existed has only "category".
     */
    public static List<String> categoryIds(Document family) {
        List<Object> listed = list(family, "categories");
        if (listed.isEmpty() && family != null && family.get("category") != null) {
            listed.add(family.get("category"));
        }
        return listed.stream().map(Object::toString).toList();
    }

    /** The stored text; "" when there is none. */
    static String str(Document document, String field) {
        return Objects.toString(document == null ? null : document.get(field), "");
    }

    static List<Object> list(Document document, String field) {
        return document != null && document.get(field) instanceof List<?> items ? new ArrayList<>(items) : new ArrayList<>();
    }
}
