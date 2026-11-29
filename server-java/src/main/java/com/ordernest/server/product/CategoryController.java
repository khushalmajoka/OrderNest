package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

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
 * Categories: made, renamed, deleted and filled by the admin only. Deleting one
 * never deletes a product, and none of this changes an order.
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
        String name = cleanName(RequestBodies.of(request).get("name"));
        if (name.isEmpty()) {
            throw bad("Please enter the category name.");
        }
        if (mongo.count(Query.query(Criteria.where("shop").is(shop.id())), Families.CATEGORIES) >= MAX_CATEGORIES) {
            throw bad("A shop can have up to " + MAX_CATEGORIES + " categories.");
        }
        Date now = new Date();
        Document category = new Document("_id", new ObjectId()).append("shop", shop.id()).append("name", name)
                .append("nameKey", name.toLowerCase(Locale.ROOT)).append("createdAt", now).append("updatedAt", now)
                .append("__v", 0);
        try {
            mongo.insert(category, Families.CATEGORIES);
        } catch (DuplicateKeyException e) {
            throw bad(TAKEN);
        }
        record(account, shop, "category.create", name, "Added category " + name, List.of());
        usage.count(shop.id(), account, Feature.CATEGORY_MANAGE);
        return Map.of("category", shown(category.get("_id"), name));
    }

    @NeedsShop
    @AdminOnly
    @PutMapping("/categories/{id}")
    Map<String, Object> rename(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        Document category = find(id, shop);
        String name = cleanName(RequestBodies.of(request).get("name"));
        if (name.isEmpty()) {
            throw bad("Please enter the category name.");
        }
        String old = category.getString("name");
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("category", shown(category.get("_id"), name));
        if (name.equals(old)) {
            answer.put("changed", false);
        } else {
            if (mongo.exists(Query.query(Criteria.where("shop").is(shop.id()).and("nameKey").is(name.toLowerCase(Locale.ROOT))
                    .and("_id").ne(category.get("_id"))), Families.CATEGORIES)) {
                throw bad(TAKEN);
            }
            mongo.updateFirst(Query.query(Criteria.where("_id").is(category.get("_id"))), new Update().set("name", name)
                    .set("nameKey", name.toLowerCase(Locale.ROOT)).set("updatedAt", new Date()), Families.CATEGORIES);
            record(account, shop, "category.rename", name, "Renamed category " + old + " to " + name,
                    List.of(new Change("Name", old, name)));
            answer.put("changed", true);
        }
        usage.count(shop.id(), account, Feature.CATEGORY_MANAGE);
        return answer;
    }

    // its products become Uncategorized
    @NeedsShop
    @AdminOnly
    @DeleteMapping("/categories/{id}")
    Map<String, Object> delete(Account account, CurrentShop shop, @PathVariable String id) {
        Document category = find(id, shop);
        families.ensureForShop(shop.id()); // older products join their product first
        Criteria inIt = Criteria.where("shop").is(shop.id()).and("category").is(category.get("_id"));
        long moved = mongo.updateMulti(Query.query(inIt), new Update().unset("category"), Families.FAMILIES).getModifiedCount();
        // the older place of the category
        mongo.updateMulti(Query.query(Criteria.where("shop").is(shop.id()).and("category").is(category.get("_id"))),
                new Update().unset("category"), Families.PRODUCTS);
        mongo.remove(Query.query(Criteria.where("_id").is(category.get("_id"))), Families.CATEGORIES);
        String name = category.getString("name");
        record(account, shop, "category.delete", name, "Deleted category " + name + " (" + moved + " product"
                + (moved == 1 ? "" : "s") + " now Uncategorized)", List.of());
        usage.count(shop.id(), account, Feature.CATEGORY_MANAGE);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("deleted", true);
        answer.put("productsMoved", moved);
        return answer;
    }

    // {ids: [product ids], category: id or null}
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
        Update update = target == null ? new Update().unset("category") : new Update().set("category", target.get("_id"));
        long moved = mongo.updateMulti(Query.query(Criteria.where("shop").is(shop.id()).and("_id").in(new ArrayList<>(familyIds))),
                update, Families.FAMILIES).getMatchedCount();
        if (moved > 0) {
            String name = target == null ? "Uncategorized" : target.getString("name");
            record(account, shop, "category.move", name,
                    "Moved " + moved + " product" + (moved == 1 ? "" : "s") + " to " + name, List.of());
        }
        usage.count(shop.id(), account, Feature.CATEGORY_MOVE);
        return Map.of("moved", moved);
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

    private static Map<String, Object> shown(Object id, String name) {
        Map<String, Object> category = new LinkedHashMap<>();
        category.put("_id", id);
        category.put("name", name);
        return category;
    }

    private static ApiException bad(String text) {
        return ApiException.message(400, text);
    }
}
