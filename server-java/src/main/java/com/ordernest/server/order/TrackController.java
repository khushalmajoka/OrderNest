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

        // IDs are unique only per shop; the phone picks out the customer's own order
        var ids = new LinkedHashSet<>(List.of(typed));
        ids.add(typed.toUpperCase(Locale.ROOT));
        List<Document> matched = mongo.getCollection("orders")
                .find(new Document("orderId", new Document("$in", new ArrayList<>(ids))))
                .sort(new Document("createdAt", -1)).into(new ArrayList<>()).stream()
                .filter(o -> lastTenDigits(JsValue.string(o.get("phone"))).equals(phone))
                .toList();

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
