package com.ordernest.server.catalog;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.CustomerName;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.ratelimit.Limit;
import com.ordernest.server.ratelimit.RateLimited;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Public;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * People who open the customer catalog. A browser gets a random id the first time; what the visitor types when the
 * catalog asks (name, phone, pincode), the products looked at and the favourites are kept for the shop's admin, who
 * also sees the orders of a visitor whose phone is the phone of an order. The admin can delete a visitor.
 */
@RestController
class CatalogVisitors {

    private static final String COLLECTION = "catalogvisitors";
    private static final int MAX_VISITORS = 5000; // so a flood of fake visits cannot fill the database
    private static final int MAX_LIST = 100;
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{24}");
    private static final Pattern VISITOR = Pattern.compile("[A-Za-z0-9-]{8,64}");

    private final MongoTemplate mongo;
    private final ActivityLog activity;

    CatalogVisitors(MongoTemplate mongo, ActivityLog activity) {
        this.mongo = mongo;
        this.activity = activity;
    }

    private static String lastTen(String text) {
        String digits = text.replaceAll("[^0-9]", "");
        return digits.substring(Math.max(0, digits.length() - 10));
    }

    // {visitorId, name?, phone?, pincode?, event?: "open" | "view" | "like" | "unlike", product?}
    @Public
    @RateLimited(Limit.CATALOG)
    @PostMapping("/api/catalog/{token}/visit")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void visit(@PathVariable String token, HttpServletRequest request) {
        Document shop = TOKEN.matcher(token).matches()
                ? mongo.findOne(Query.query(Criteria.where("catalog.token").is(token).and("catalog.enabled").is(true)), Document.class, "shops")
                : null;
        if (shop == null) {
            throw ApiException.message(404, "This catalog is not available. Please ask the shop for a new link.");
        }
        ObjectId shopId = shop.getObjectId("_id");
        JsonNode body = RequestBodies.of(request);
        String id = JsValue.string(body.get("visitorId"));
        if (!VISITOR.matcher(id).matches()) {
            throw ApiException.message(400, "Something is not right. Please reload the page.");
        }

        Update update = new Update().set("lastSeen", new Date());
        String name = JsText.collapse(JsValue.string(body.get("name")));
        if (!name.isEmpty()) {
            if (name.length() > 100 || CustomerName.problem(name) != null) {
                throw ApiException.message(400, "Please type your real name.");
            }
            update.set("name", name);
        }
        String phone = JsValue.string(body.get("phone"));
        if (!phone.isBlank()) {
            String ten = lastTen(phone);
            if (ten.length() != 10) {
                throw ApiException.message(400, "Please type a 10-digit phone number.");
            }
            update.set("phone", ten);
        }
        String pincode = JsText.trim(JsValue.string(body.get("pincode")));
        if (!pincode.isEmpty()) {
            if (!pincode.matches("[1-9][0-9]{5}")) {
                throw ApiException.message(400, "A pincode has 6 digits.");
            }
            update.set("pincode", pincode);
        }
        String event = JsValue.string(body.get("event"));
        ObjectId product = null;
        if (List.of("view", "like", "unlike").contains(event)) {
            String sent = JsValue.string(body.get("product"));
            if (Ids.valid(sent)) {
                ObjectId family = new ObjectId(sent);
                if (mongo.exists(Query.query(Criteria.where("_id").is(family).and("shop").is(shopId).and("inCatalog").is(true)), "productfamilies")) {
                    product = family;
                }
            }
            if (product == null) {
                return; // not a product of this catalog: nothing to note
            }
            if (event.equals("view")) {
                update.addToSet("viewed", product);
            } else if (event.equals("like")) {
                update.addToSet("liked", product);
            } else {
                update.pull("liked", product);
            }
        }
        if (event.equals("open")) {
            update.inc("visits", 1);
        }

        Query mine = Query.query(Criteria.where("shop").is(shopId).and("visitorId").is(id));
        if (!mongo.exists(mine, COLLECTION)) {
            if (mongo.count(Query.query(Criteria.where("shop").is(shopId)), COLLECTION) >= MAX_VISITORS) {
                return;
            }
            update.setOnInsert("firstSeen", new Date());
        }
        Document saved = mongo.findAndModify(mine, update,
                org.springframework.data.mongodb.core.FindAndModifyOptions.options().upsert(true).returnNew(true), Document.class, COLLECTION);
        // the lists keep the newest 100
        for (String list : List.of("viewed", "liked")) {
            if (saved != null && saved.get(list) instanceof List<?> items && items.size() > MAX_LIST) {
                mongo.updateFirst(Query.query(Criteria.where("_id").is(saved.get("_id"))),
                        Update.update(list, new ArrayList<>(items.subList(items.size() - MAX_LIST, items.size()))), COLLECTION);
            }
        }
    }

    // the shop's admin: who came, what they looked at and liked, and their orders
    @NeedsShop
    @AdminOnly
    @GetMapping("/api/catalog-visitors")
    Map<String, Object> list(CurrentShop shop, HttpServletRequest request) {
        int limit = (int) Math.clamp(QueryText.number(QueryText.of(request, "limit"), 100), 1, 200);
        Criteria mine = Criteria.where("shop").is(shop.id());
        List<Document> visitors = mongo.find(Query.query(mine).with(Sort.by(Sort.Direction.DESC, "lastSeen")).limit(limit),
                Document.class, COLLECTION);
        long total = mongo.count(Query.query(mine), COLLECTION);

        // names of the products they looked at
        Set<Object> families = new java.util.HashSet<>();
        visitors.forEach(v -> {
            families.addAll(listOf(v, "viewed"));
            families.addAll(listOf(v, "liked"));
        });
        Map<Object, String> names = new HashMap<>();
        if (!families.isEmpty()) {
            Query q = Query.query(Criteria.where("shop").is(shop.id()).and("_id").in(families));
            q.fields().include("name");
            mongo.find(q, Document.class, "productfamilies").forEach(f -> names.put(f.get("_id"), Objects.toString(f.get("name"), "")));
        }
        // orders with the visitor's phone
        Set<String> phones = visitors.stream().map(v -> Objects.toString(v.get("phone"), "")).filter(p -> !p.isEmpty()).collect(Collectors.toSet());
        Map<String, List<Map<String, Object>>> orders = new HashMap<>();
        if (!phones.isEmpty()) {
            Query q = Query.query(Criteria.where("shop").is(shop.id()).and("phone").exists(true).ne("")).with(Sort.by(Sort.Direction.DESC, "createdAt")).limit(50000);
            q.fields().include("orderId", "phone", "status", "item", "createdAt");
            mongo.find(q, Document.class, "orders").forEach(o -> {
                String ten = lastTen(Objects.toString(o.get("phone"), ""));
                if (phones.contains(ten)) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("_id", o.get("_id").toString());
                    row.put("orderId", Objects.toString(o.get("orderId"), ""));
                    row.put("status", Objects.toString(o.get("status"), ""));
                    row.put("item", Objects.toString(o.get("item"), ""));
                    row.put("createdAt", o.get("createdAt"));
                    orders.computeIfAbsent(ten, k -> new ArrayList<>()).add(row);
                }
            });
        }

        List<Map<String, Object>> shown = visitors.stream().map(v -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("_id", v.get("_id").toString());
            row.put("name", Objects.toString(v.get("name"), ""));
            row.put("phone", Objects.toString(v.get("phone"), ""));
            row.put("pincode", Objects.toString(v.get("pincode"), ""));
            row.put("visits", v.get("visits") instanceof Number n ? n.intValue() : 0);
            row.put("firstSeen", v.get("firstSeen"));
            row.put("lastSeen", v.get("lastSeen"));
            row.put("viewed", named(listOf(v, "viewed"), names));
            row.put("liked", named(listOf(v, "liked"), names));
            row.put("orders", orders.getOrDefault(Objects.toString(v.get("phone"), ""), List.of()));
            return row;
        }).toList();

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("visitors", shown);
        answer.put("total", total);
        answer.put("withName", mongo.count(Query.query(mine.and("name").exists(true).ne("")), COLLECTION));
        return answer;
    }

    @NeedsShop
    @AdminOnly
    @DeleteMapping("/api/catalog-visitors/{id}")
    Map<String, Object> remove(Account account, CurrentShop shop, @PathVariable String id) {
        long deleted = Ids.valid(id)
                ? mongo.remove(Query.query(Criteria.where("_id").is(new ObjectId(id)).and("shop").is(shop.id())), COLLECTION).getDeletedCount()
                : 0;
        if (deleted == 0) {
            throw ApiException.message(404, "Visitor not found");
        }
        activity.add(account, shop.id(), "product", "catalog.visitor_delete", "Visitor", "Deleted a catalog visitor", List.of());
        return Map.of("deleted", deleted);
    }

    private static List<Object> listOf(Document doc, String field) {
        return doc.get(field) instanceof List<?> items ? new ArrayList<>(items) : new ArrayList<>();
    }

    private static List<Map<String, Object>> named(List<Object> ids, Map<Object, String> names) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object id : ids) {
            if (names.containsKey(id)) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("_id", id.toString());
                row.put("name", names.get(id));
                out.add(row);
            }
        }
        return out;
    }
}
