package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.JsOrder;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * "Make sizes the same way": a size written with the bigger number first is
 * renamed, or merged into the same product already written the right way round
 * (the other is archived). Orders keep what they saved.
 */
@RestController
@RequestMapping("/api/products/tidy-sizes")
class TidySizesController {

    private final MongoTemplate mongo;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    TidySizesController(MongoTemplate mongo, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.activity = activity;
        this.usage = usage;
    }

    private record Step(Document product, String to, Document into) {
    }

    private static boolean active(Document product) {
        return Boolean.TRUE.equals(product.get("active"));
    }

    private List<Step> plan(ObjectId shop) {
        List<Document> all = mongo.find(Query.query(Criteria.where("shop").is(shop)), Document.class, Families.PRODUCTS);
        List<Document> reversed = all.stream().filter(Suggestions::isReversed).toList();
        Set<Object> wrongIds = new HashSet<>();
        reversed.forEach(p -> wrongIds.add(p.get("_id")));
        Comparator<Document> activeFirst = Comparator.comparing(p -> !active(p));

        // where each correct product lives (active ones win)
        Map<String, Document> homes = new HashMap<>();
        all.stream().sorted(activeFirst).filter(p -> !wrongIds.contains(p.get("_id")))
                .forEach(p -> homes.putIfAbsent(Suggestions.keyOf(str(p, "name"), Suggestions.sizeLabelOf(p)), p));

        List<Step> steps = new ArrayList<>();
        // archived reversed ones are out of the way already: left alone
        reversed.stream().filter(TidySizesController::active)
                .sorted(Comparator.comparing(p -> str(p, "name"), JsOrder.LOCALE))
                .forEach(p -> {
                    String to = Suggestions.sizeLabelOf(p);
                    String key = Suggestions.keyOf(str(p, "name"), to);
                    Document home = homes.get(key);
                    if (home == null) {
                        homes.put(key, p); // the next one with the same name and size is merged into this one
                    }
                    steps.add(new Step(p, to, home));
                });
        return steps;
    }

    private static Map<String, Object> shown(Step step, boolean prices) {
        Document p = step.product();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("_id", p.get("_id").toString());
        put(out, p, "name", "name");
        put(out, p, "sizeLabel", "from");
        out.put("to", step.to());
        out.put("action", step.into() == null ? "rename" : "merge");
        if (prices) {
            put(out, p, "price", "price");
        }
        put(out, p, "active", "active");
        if (step.into() != null) {
            Map<String, Object> into = new LinkedHashMap<>();
            into.put("_id", step.into().get("_id").toString());
            if (prices) {
                put(into, step.into(), "price", "price");
            }
            put(into, step.into(), "active", "active");
            out.put("into", into);
        }
        return out;
    }

    private static void put(Map<String, Object> to, Document from, String field, String as) {
        if (from.containsKey(field)) {
            to.put(as, from.get(field));
        }
    }

    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @GetMapping
    Map<String, Object> look(Account account, CurrentShop shop) {
        boolean prices = account.can(Permission.VIEW_AMOUNTS);
        return Map.of("plan", plan(shop.id()).stream().map(step -> shown(step, prices)).toList());
    }

    // {ids: [...]}  The plan is worked out again here.
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping
    Map<String, Object> apply(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode ids = RequestBodies.of(request).get("ids");
        Set<String> chosen = new HashSet<>();
        if (ids != null && ids.isArray()) {
            ids.forEach(id -> chosen.add(id.isString() ? id.stringValue() : null));
        }
        if (chosen.isEmpty() || chosen.contains(null)) {
            throw new ProductInput.Wrong("Please choose the products first.");
        }

        int renamed = 0;
        int merged = 0;
        for (Step step : plan(shop.id())) {
            if (!chosen.contains(step.product().get("_id").toString())) {
                continue;
            }
            Document stored = find(step.product().get("_id"), shop.id());
            if (stored == null) {
                continue;
            }
            Document product = ProductViews.withDefaults(stored);
            if (step.into() == null) {
                ProductInput.Values values;
                try {
                    values = ProductInput.check(ProductInput.node(new Document("name", product.get("name"))), product);
                } catch (ProductInput.Wrong wrong) {
                    continue;
                }
                if (mongo.exists(Query.query(Criteria.where("shop").is(shop.id()).and("nameKey").is(values.nameKey())
                        .and("_id").ne(product.get("_id"))), Families.PRODUCTS)) {
                    continue; // taken in the meantime: left as it is
                }
                save(stored, new Update().set("size", values.size()).set("sizeLabel", values.sizeLabel()).set("nameKey", values.nameKey()));
                renamed++;
            } else {
                Document keeper = find(step.into().get("_id"), shop.id());
                if (keeper != null) {
                    // a keeper without a price takes this one's; an archived keeper comes back
                    Update update = new Update();
                    boolean changed = false;
                    if (account.can(Permission.VIEW_AMOUNTS) && keeper.get("price") == null && product.get("price") != null) {
                        update.set("price", product.get("price")).set("priceUnit", product.get("priceUnit"));
                        changed = true;
                    }
                    if (active(product) && Boolean.FALSE.equals(keeper.get("active"))) {
                        update.set("active", true);
                        changed = true;
                    }
                    if (changed) {
                        save(keeper, update);
                    }
                }
                if (active(product)) {
                    save(stored, new Update().set("active", false));
                }
                merged++;
            }
        }
        if (renamed + merged > 0) {
            activity.add(account, shop.id(), "product", "product.update", (renamed + merged) + " products",
                    "Made product sizes the same way (smaller number first): " + renamed + " renamed, " + merged
                            + " merged into the same product",
                    List.of());
        }
        usage.count(shop.id(), account, Feature.PRODUCTS_TIDY_SIZES);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("renamed", renamed);
        body.put("merged", merged);
        return body;
    }

    private Document find(Object id, ObjectId shop) {
        return mongo.findOne(Query.query(Criteria.where("_id").is(id).and("shop").is(shop)), Document.class, Families.PRODUCTS);
    }

    // as the Node server saves a record: an older one gets what it was missing
    private void save(Document stored, Update update) {
        Document full = ProductViews.withDefaults(stored);
        full.forEach((field, value) -> {
            boolean touched = update.getUpdateObject().get("$set") instanceof Document set && set.containsKey(field);
            if (!touched && !Objects.equals(stored.get(field), value)) {
                update.set(field, value);
            }
        });
        if (!stored.containsKey("images")) {
            update.inc("__v", 1); // the Node server counts a version when it adds a list
        }
        update.set("updatedAt", new Date());
        mongo.updateFirst(Query.query(Criteria.where("_id").is(stored.get("_id"))), update, Families.PRODUCTS);
    }
}
