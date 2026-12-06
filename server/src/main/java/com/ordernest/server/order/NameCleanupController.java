package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.BsonRegularExpression;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.CustomerName;
import com.ordernest.server.common.JsOrder;
import com.ordernest.server.common.JsText;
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
 * Cleaning old customer names such as "N" or "NA" (admin only). First a check
 * that changes nothing; then ONLY the name of the chosen orders is emptied.
 */
@RestController
@RequestMapping("/api/orders/shop/{shopId}")
class NameCleanupController {

    private static final int MAX_ORDERS_SHOWN = 5000;

    private final MongoTemplate mongo;
    private final OwnNames ownNames;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    NameCleanupController(MongoTemplate mongo, OwnNames ownNames, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.ownNames = ownNames;
        this.activity = activity;
        this.usage = usage;
    }

    // a search of at least 2 letters (shorter ones would match nearly every name); empty = the usual check
    private static String searchText(String typed) {
        String text = cleaned(typed);
        if (!text.isEmpty() && text.length() < 2) {
            throw ApiException.message(400, "Type at least 2 letters to look for a name.");
        }
        return text.length() > 100 ? text.substring(0, 100) : text;
    }

    private static String cleaned(Object name) {
        return JsText.collapse(JsValue.string(name));
    }

    // "  Asha   Verma " -> "asha verma": the group a name belongs to
    private static String key(Object name) {
        return cleaned(name).toLowerCase(Locale.ROOT);
    }

    /**
     * This shop's orders whose name is not a real name, or is the name of someone who works in the shop. With a search
     * text: the orders whose name contains that text instead (any name, the admin chooses what to clear).
     */
    private List<Document> unclear(CurrentShop current, String search) {
        ObjectId shop = current.id();
        if (!search.isEmpty()) {
            String wanted = key(search);
            return mongo.getCollection("orders")
                    .find(new Document("shop", shop).append("customerName",
                            new Document("$type", "string").append("$regex", new BsonRegularExpression(java.util.regex.Pattern.quote(wanted), "i"))))
                    .projection(new Document("orderId", 1).append("customerName", 1).append("item", 1).append("phone", 1)
                            .append("createdAt", 1))
                    .sort(new Document("createdAt", -1)).into(new ArrayList<>()).stream()
                    .filter(o -> key(o.get("customerName")).contains(wanted))
                    .toList();
        }
        java.util.Set<String> own = ownNames.of(current);
        return mongo.getCollection("orders")
                .find(new Document("shop", shop).append("customerName",
                        new Document("$type", "string").append("$regex", new BsonRegularExpression("\\S"))))
                .projection(new Document("orderId", 1).append("customerName", 1).append("item", 1).append("phone", 1)
                        .append("createdAt", 1))
                .sort(new Document("createdAt", -1)).into(new ArrayList<>()).stream()
                .filter(o -> CustomerName.problem(o.getString("customerName")) != null || own.contains(OwnNames.key(o.getString("customerName"))))
                .toList();
    }

    private static final class Group {
        private final String key;
        private final String name;
        private final List<Document> orders = new ArrayList<>();

        private Group(String key, String name) {
            this.key = key;
            this.name = name;
        }
    }

    @NeedsShop
    @AdminOnly
    @GetMapping("/name-check")
    Map<String, Object> check(CurrentShop shop, @PathVariable String shopId, HttpServletRequest request) {
        OrderListController.ownShop(shop, shopId);
        String search = searchText(com.ordernest.server.common.QueryText.of(request, "search"));
        List<Document> unclear = unclear(shop, search);
        List<Document> shown = unclear.subList(0, Math.min(MAX_ORDERS_SHOWN, unclear.size()));

        Map<String, Group> groups = new LinkedHashMap<>();
        for (Document order : shown) {
            Document row = new Document(order);
            row.remove("_id");
            groups.computeIfAbsent(key(order.get("customerName")), k -> new Group(k, cleaned(order.get("customerName"))))
                    .orders.add(row);
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("totalOrders", unclear.size());
        answer.put("truncated", unclear.size() > shown.size());
        answer.put("groups", groups.values().stream()
                .sorted(Comparator.<Group>comparingInt(g -> -g.orders.size()).thenComparing(g -> g.key, JsOrder.LOCALE))
                .map(g -> {
                    Map<String, Object> group = new LinkedHashMap<>();
                    group.put("key", g.key);
                    group.put("name", g.name);
                    group.put("count", g.orders.size());
                    group.put("orders", g.orders);
                    return group;
                }).toList());
        return answer;
    }

    @NeedsShop
    @AdminOnly
    @PostMapping("/clear-names")
    Map<String, Object> clear(Account account, CurrentShop shop, @PathVariable String shopId, HttpServletRequest request) {
        OrderListController.ownShop(shop, shopId);
        String search = searchText(JsValue.string(RequestBodies.of(request).get("search")));
        JsonNode keys = RequestBodies.of(request).get("keys");
        boolean ok = keys != null && keys.isArray() && !keys.isEmpty();
        if (ok) {
            for (JsonNode k : keys) {
                ok &= k.isString();
            }
        }
        if (!ok) {
            throw ApiException.message(400, "Please choose which names to clear.");
        }
        Set<String> wanted = new java.util.HashSet<>();
        keys.forEach(k -> wanted.add(key(k.stringValue())));

        // looked up again now: only the names the check shows (unclear ones, or those found by the search) are cleared
        List<Document> chosen = unclear(shop, search).stream().filter(o -> wanted.contains(key(o.get("customerName")))).toList();
        Map<String, Object> answer = new LinkedHashMap<>();
        if (chosen.isEmpty()) {
            usage.count(shop.id(), account, Feature.TOOL_CLEAN_NAMES);
            answer.put("cleared", 0);
            answer.put("names", List.of());
            return answer;
        }
        mongo.getCollection("orders").updateMany(
                new Document("_id", new Document("$in", chosen.stream().map(o -> o.get("_id")).toList()))
                        .append("shop", shop.id()),
                new Document("$set", new Document("customerName", "")));

        // one entry per kind of name ("NA" and "na" are the same kind)
        Map<String, String> kinds = new LinkedHashMap<>();
        chosen.forEach(o -> kinds.putIfAbsent(key(o.get("customerName")), cleaned(o.get("customerName"))));
        List<String> names = List.copyOf(kinds.values());
        activity.add(account, shop.id(), "order", "order.clear_names", chosen.size() + " orders",
                "Cleared " + chosen.size() + " unclear customer name" + (chosen.size() == 1 ? "" : "s") + " ("
                        + names.stream().limit(12).map(n -> "\"" + n + "\"").collect(Collectors.joining(", "))
                        + (names.size() > 12 ? ", ..." : "") + ")",
                List.of());
        usage.count(shop.id(), account, Feature.TOOL_CLEAN_NAMES);
        answer.put("cleared", chosen.size());
        answer.put("names", names);
        return answer;
    }
}
