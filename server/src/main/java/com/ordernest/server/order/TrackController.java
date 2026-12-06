package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.ratelimit.Limit;
import com.ordernest.server.ratelimit.RateLimited;
import com.ordernest.server.security.Public;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * Public order tracking: needs BOTH the Order ID and the customer's phone, and
 * never gives amounts or the phone. A wrong phone and an unknown ID give the
 * same empty answer, so nobody can find out which IDs exist.
 */
@RestController
@RequestMapping("/api/orders")
class TrackController {

    private final MongoTemplate mongo;
    private final UsageRecorder usage;

    TrackController(MongoTemplate mongo, UsageRecorder usage) {
        this.mongo = mongo;
        this.usage = usage;
    }

    private static String lastTenDigits(String text) {
        String digits = text.replaceAll("[^0-9]", "");
        return digits.substring(Math.max(0, digits.length() - 10));
    }

    // IDs are unique only per shop; the phone picks out the customer's own order
    private List<Document> matching(String typed, String phone) {
        var ids = new LinkedHashSet<>(List.of(typed));
        ids.add(typed.toUpperCase(Locale.ROOT));
        return mongo.getCollection("orders")
                .find(new Document("orderId", new Document("$in", new ArrayList<>(ids))))
                .sort(new Document("createdAt", -1)).into(new ArrayList<>()).stream()
                .filter(o -> lastTenDigits(JsValue.string(o.get("phone"))).equals(phone))
                .toList();
    }

    /**
     * A customer who tracks an order that has no customer name can give it. Needs the Order ID and the phone like
     * tracking does, writes only the name, only when the order has none, and never replaces a name.
     */
    @Public
    @RateLimited(Limit.TRACK)
    @PostMapping("/track/name")
    Map<String, Object> giveName(HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        String typed = JsText.trim(JsValue.string(body.get("orderId")));
        String phone = lastTenDigits(JsValue.string(body.get("phone")));
        String shopName = JsText.collapse(JsValue.string(body.get("shopName")));
        String name = JsText.collapse(JsValue.string(body.get("name")));
        if (typed.isEmpty() || phone.length() != 10) {
            throw ApiException.message(400, "Enter your Order ID and 10-digit phone number");
        }
        if (name.isEmpty() || name.length() > 100) {
            throw ApiException.message(400, "Please type your name (100 letters at most).");
        }
        String problem = com.ordernest.server.common.CustomerName.problem(name);
        if (problem != null) {
            throw ApiException.message(400, problem);
        }
        List<Document> open = matching(typed, phone).stream()
                .filter(o -> JsText.trim(JsValue.string(o.get("customerName"))).isEmpty()).toList();
        if (!shopName.isEmpty()) {
            open = open.stream().filter(o -> shopName.equals(shopNameOf(o.get("shop")))).toList();
        }
        if (open.size() != 1) {
            // no order without a name (it may have been filled a moment ago), or more than one: nothing is changed
            throw ApiException.message(409, "This order already has a name, or could not be found. Please contact the shop.");
        }
        Document order = open.getFirst();
        // the name is written only if it is still empty (two people at once: the first wins)
        long changed = mongo.getCollection("orders").updateOne(
                new Document("_id", order.get("_id")).append("$or", List.of(
                        new Document("customerName", new Document("$exists", false)),
                        new Document("customerName", ""),
                        new Document("customerName", null))),
                new Document("$set", new Document("customerName", name).append("updatedAt", new java.util.Date()))).getModifiedCount();
        if (changed == 0) {
            throw ApiException.message(409, "This order already has a name, or could not be found. Please contact the shop.");
        }
        return Map.of("customerName", name);
    }

    private String shopNameOf(Object shop) {
        Document found = mongo.getCollection("shops").find(new Document("_id", shop)).projection(new Document("name", 1)).first();
        return found == null ? "" : JsText.collapse(JsValue.string(found.get("name")));
    }

    @Public
    @RateLimited(Limit.TRACK)
    @PostMapping("/track")
    Map<String, Object> track(HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        String typed = JsText.trim(JsValue.string(body.get("orderId")));
        String phone = lastTenDigits(JsValue.string(body.get("phone")));
        if (typed.isEmpty() || phone.length() != 10) {
            throw ApiException.message(400, "Enter your Order ID and 10-digit phone number");
        }

        List<Document> matched = matching(typed, phone);

        Map<Object, Document> shops = new LinkedHashMap<>();
        mongo.getCollection("shops")
                .find(new Document("_id", new Document("$in", matched.stream().map(o -> o.get("shop")).distinct().toList())))
                .projection(new Document("name", 1).append("phone", 1))
                .forEach(s -> shops.put(s.get("_id"), s));

        List<Map<String, Object>> orders = matched.stream().map(order -> {
            Map<String, Object> shown = new LinkedHashMap<>();
            for (String field : List.of("orderId", "customerName", "item", "status", "orderExecutive", "expectedDeliveryDate")) {
                if (order.containsKey(field)) {
                    shown.put(field, order.get(field));
                }
            }
            Document shop = shops.get(order.get("shop"));
            if (shop != null && shop.containsKey("name")) {
                shown.put("shopName", shop.get("name"));
            }
            if (shop != null && shop.containsKey("phone")) {
                shown.put("shopPhone", shop.get("phone")); // so the customer can call the shop
            }
            return shown;
        }).toList();

        // counted for the shop; a customer has no account, so no person is stored
        if (!matched.isEmpty() && matched.getFirst().get("shop") instanceof ObjectId shop && shops.containsKey(shop)) {
            usage.record(shop, null, Feature.TRACKING_VIEW);
        }
        return Map.of("orders", orders);
    }
}
