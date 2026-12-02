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
import java.util.stream.Stream;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.activity.ActivityLog.Change;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * Categories: made, renamed, put inside another one (one level), deleted and filled
 * by the admin only. A product can be in several. Deleting one never deletes a
 * product, and none of this changes an order.
 */
@RestController
@RequestMapping("/api/products")
class CategoryController {

    private static final int MAX_CATEGORIES = 100;
    private static final int MAX_MOVE = 1000;
    private static final String TAKEN = "A category with this name already exists.";

    private final MongoTemplate mongo;
    private final Families families;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    CategoryController(MongoTemplate mongo, Families families, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.families = families;
        this.activity = activity;
        this.usage = usage;
    }

    @NeedsShop
    @AdminOnly
    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> create(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        String name = cleanName(body.get("name"));
        if (name.isEmpty()) {
            throw bad("Please enter the category name.");
        }
        if (mongo.count(Query.query(Criteria.where("shop").is(shop.id())), Families.CATEGORIES) >= MAX_CATEGORIES) {
            throw bad("A shop can have up to " + MAX_CATEGORIES + " categories.");
        }
        Document parent = parentOf(shop, null, body.get("parent"));
        Date now = new Date();
        Document category = new Document("_id", new ObjectId()).append("shop", shop.id()).append("name", name)
                .append("nameKey", name.toLowerCase(Locale.ROOT));
        if (parent != null) {
            category.append("parent", parent.get("_id"));
        }
        category.append("createdAt", now).append("updatedAt", now).append("__v", 0);
        try {
            mongo.insert(category, Families.CATEGORIES);
        } catch (DuplicateKeyException e) {
            throw bad(TAKEN);
        }
        record(account, shop, "category.create", name,
                parent != null ? "Added category " + name + " inside " + parent.getString("name") : "Added category " + name,
                List.of());
        usage.count(shop.id(), account, Feature.CATEGORY_MANAGE);
        return Map.of("category", shown(category.get("_id"), name, category.get("parent")));
    }

    // {name?, parent?}: parent is an id, or null for the top level
    @NeedsShop
    @AdminOnly
    @PutMapping("/categories/{id}")
    Map<String, Object> rename(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        Document category = find(id, shop);
        JsonNode body = RequestBodies.of(request);
        String old = category.getString("name");
        String name = body.has("name") ? cleanName(body.get("name")) : old;
        if (name.isEmpty() || !(body.has("name") || body.has("parent"))) {
            throw bad("Please enter the category name.");
        }
        Object oldParentId = category.get("parent");
        Document parent = body.has("parent") ? parentOf(shop, category, body.get("parent"))
                : oldParentId == null ? null : families.one(Families.CATEGORIES, Criteria.where("_id").is(oldParentId));
        Object newParentId = parent == null ? null : parent.get("_id");
        boolean nameChanged = !name.equals(old);
        boolean parentChanged = !Objects.equals(newParentId, oldParentId);
        Map<String, Object> answer = new LinkedHashMap<>();
        if (!nameChanged && !parentChanged) {
            answer.put("category", shown(category.get("_id"), name, oldParentId));
            answer.put("changed", false);
        } else {
            if (nameChanged && mongo.exists(Query.query(Criteria.where("shop").is(shop.id()).and("nameKey").is(name.toLowerCase(Locale.ROOT))
                    .and("_id").ne(category.get("_id"))), Families.CATEGORIES)) {
                throw bad(TAKEN);
            }
            Document oldParent = oldParentId == null ? null : families.one(Families.CATEGORIES, Criteria.where("_id").is(oldParentId));
            Update update = new Update().set("name", name).set("nameKey", name.toLowerCase(Locale.ROOT)).set("updatedAt", new Date());
            if (newParentId == null) {
                update.unset("parent");
            } else {
                update.set("parent", newParentId);
            }
            mongo.updateFirst(Query.query(Criteria.where("_id").is(category.get("_id"))), update, Families.CATEGORIES);
            if (nameChanged) {
                record(account, shop, "category.rename", name, "Renamed category " + old + " to " + name,
                        List.of(new Change("Name", old, name)));
            }
            if (parentChanged) {
                record(account, shop, "category.parent", name,
                        parent != null ? "Put category " + name + " inside " + parent.getString("name")
                                : "Made category " + name + " a top-level category",
                        List.of(new Change("Inside", oldParent != null ? oldParent.getString("name") : "(top level)",
                                parent != null ? parent.getString("name") : "(top level)")));
            }
            answer.put("category", shown(category.get("_id"), name, newParentId));
            answer.put("changed", true);
        }
        usage.count(shop.id(), account, Feature.CATEGORY_MANAGE);
        return answer;
    }

    // its products stay (taken out of it); its sub-categories become top-level categories
    @NeedsShop
    @AdminOnly
    @DeleteMapping("/categories/{id}")
    Map<String, Object> delete(Account account, CurrentShop shop, @PathVariable String id) {
        Document category = find(id, shop);
        families.ensureForShop(shop.id()); // older products join their product first
        String gone = category.get("_id").toString();
        List<Document> inIt = mongo.find(Query.query(Criteria.where("shop").is(shop.id()).orOperator(
                Criteria.where("category").is(category.get("_id")), Criteria.where("categories").is(category.get("_id")))),
                Document.class, Families.FAMILIES);
        for (Document family : inIt) {
            saveList(family.get("_id"), Families.categoryIds(family).stream().filter(c -> !c.equals(gone)).toList());
        }
        // the older place of the category
        mongo.updateMulti(Query.query(Criteria.where("shop").is(shop.id()).and("category").is(category.get("_id"))),
                new Update().unset("category"), Families.PRODUCTS);
        mongo.updateMulti(Query.query(Criteria.where("shop").is(shop.id()).and("parent").is(category.get("_id"))),
                new Update().unset("parent"), Families.CATEGORIES);
        mongo.remove(Query.query(Criteria.where("_id").is(category.get("_id"))), Families.CATEGORIES);
        String name = category.getString("name");
        long taken = inIt.size();
        record(account, shop, "category.delete", name, "Deleted category " + name + " (" + taken + " product"
                + (taken == 1 ? "" : "s") + " taken out of it)", List.of());
        usage.count(shop.id(), account, Feature.CATEGORY_MANAGE);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("deleted", true);
        answer.put("productsMoved", taken);
        return answer;
    }

    // {ids: [product ids], category: id or null, mode: "replace" (default) or "add"}
    @NeedsShop
    @AdminOnly
    @PostMapping("/move")
    Map<String, Object> move(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode sent = body.get("ids");
        Set<String> ids = new LinkedHashSet<>();
        if (sent != null && sent.isArray()) {
            sent.forEach(id -> ids.add(id.isNull() ? "null" : JsValue.string(id)));
        }
        if (ids.isEmpty()) {
            throw bad("Please choose at least one product.");
        }
        if (ids.size() > MAX_MOVE || !ids.stream().allMatch(Ids::valid)) {
            throw bad("These products cannot be moved.");
        }
        boolean add = "add".equals(ProductInput.textOf(body.get("mode")));

        Document target = null;
        JsonNode wanted = body.get("category");
        if (wanted != null && !wanted.isNull() && !"".equals(ProductInput.textOf(wanted))) {
            String id = ProductInput.textOf(wanted);
            if (!Ids.valid(id)) {
                throw bad("Please choose a category.");
            }
            target = families.one(Families.CATEGORIES, Families.mine(new ObjectId(id), shop.id()));
            if (target == null) {
                throw bad("Please choose a category.");
            }
        }
        if (add && target == null) {
            throw bad("Please choose a category.");
        }
        // the ids are products; the id of a size also works (its product is moved)
        List<ObjectId> chosen = ids.stream().map(ObjectId::new).toList();
        List<Document> sizes = sizes(shop.id(), chosen);
        if (sizes.stream().anyMatch(p -> p.get("family") == null)) {
            families.ensureForShop(shop.id());
            sizes = sizes(shop.id(), chosen);
        }
        Set<ObjectId> familyIds = new LinkedHashSet<>(chosen);
        sizes.forEach(p -> {
            if (p.get("family") instanceof ObjectId family) {
                familyIds.add(family);
            }
        });
        List<Document> found = mongo.find(Query.query(Criteria.where("shop").is(shop.id()).and("_id").in(new ArrayList<>(familyIds))),
                Document.class, Families.FAMILIES);
        String targetId = target == null ? null : target.get("_id").toString();
        Map<Object, List<String>> lists = new LinkedHashMap<>();
        for (Document family : found) {
            List<String> have = Families.categoryIds(family);
            List<String> list;
            if (!add) {
                list = targetId == null ? List.of() : List.of(targetId);
            } else {
                list = have.contains(targetId) ? have : Stream.concat(have.stream(), Stream.of(targetId)).toList();
            }
            if (list.size() > FamilyEdits.MAX_CATEGORIES_PER_PRODUCT) {
                throw bad("A product can be in up to " + FamilyEdits.MAX_CATEGORIES_PER_PRODUCT + " categories.");
            }
            lists.put(family.get("_id"), list);
        }
        lists.forEach(this::saveList);
        long moved = found.size();
        if (moved > 0) {
            String name = target == null ? "Uncategorized" : target.getString("name");
            record(account, shop, "category.move", name,
                    (add ? "Added " : "Moved ") + moved + " product" + (moved == 1 ? "" : "s") + (add ? " to " : " to ") + name,
                    List.of());
        }
        usage.count(shop.id(), account, Feature.CATEGORY_MOVE);
        return Map.of("moved", moved);
    }

    // the categories of a product: the list, and the first of them in "category" (an older server reads that)
    private void saveList(Object familyId, List<String> list) {
        Update update = new Update().set("categories", list.stream().map(ObjectId::new).toList());
        if (list.isEmpty()) {
            update.unset("category");
        } else {
            update.set("category", new ObjectId(list.get(0)));
        }
        mongo.updateFirst(Query.query(Criteria.where("_id").is(familyId)), update, Families.FAMILIES);
    }

    /**
     * The category this one sits inside, or null for the top level. One level only.
     * @param category the category being moved, null when it is new
     */
    private Document parentOf(CurrentShop shop, Document category, JsonNode sent) {
        if (sent == null || sent.isNull() || "".equals(ProductInput.textOf(sent))) {
            return null;
        }
        String id = ProductInput.textOf(sent);
        Document parent = id != null && Ids.valid(id) ? families.one(Families.CATEGORIES, Families.mine(new ObjectId(id), shop.id())) : null;
        if (parent == null) {
            throw bad("Please choose a valid category to put it inside.");
        }
        if (category != null && parent.get("_id").equals(category.get("_id"))) {
            throw bad("A category cannot be inside itself.");
        }
        if (parent.get("parent") != null) {
            throw bad("A sub-category cannot have its own sub-categories.");
        }
        if (category != null && mongo.exists(Query.query(Criteria.where("shop").is(shop.id()).and("parent").is(category.get("_id"))),
                Families.CATEGORIES)) {
            throw bad("This category has sub-categories, so it cannot go inside another one.");
        }
        return parent;
    }

    private List<Document> sizes(ObjectId shop, List<ObjectId> ids) {
        return mongo.find(Query.query(Criteria.where("shop").is(shop).and("_id").in(ids)), Document.class, Families.PRODUCTS);
    }

    private Document find(String id, CurrentShop shop) {
        Document category = Ids.valid(id) ? families.one(Families.CATEGORIES, Families.mine(new ObjectId(id), shop.id())) : null;
        if (category == null) {
            throw ApiException.message(404, "Category not found");
        }
        return category;
    }

    private void record(Account account, CurrentShop shop, String action, String target, String summary, List<Change> changes) {
        activity.add(account, shop.id(), "product", action, target, summary, changes);
    }

    private static String cleanName(JsonNode value) {
        return ProductInput.text(JsValue.string(value), 60);
    }

    private static Map<String, Object> shown(Object id, String name, Object parent) {
        Map<String, Object> category = new LinkedHashMap<>();
        category.put("_id", id);
        category.put("name", name);
        if (parent != null) {
            category.put("parent", parent);
        }
        return category;
    }

    private static ApiException bad(String text) {
        return ApiException.message(400, text);
    }
}
