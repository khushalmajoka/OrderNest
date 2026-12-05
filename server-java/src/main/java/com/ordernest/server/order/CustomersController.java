package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.CustomerName;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;

/**
 * The Customers page: the shop's orders grouped by customer. A customer is one phone number (the last 10
 * digits); an order without a usable phone is grouped by name. Nothing is stored: it is worked out from the orders.
 */
@RestController
@RequestMapping("/api/customers")
class CustomersController {

    private static final int MAX_ORDERS_READ = 200_000;
    private static final int MAX_PAGE_SIZE = 100;
    private static final List<String> SORTS = List.of("recent", "orders", "spent", "name");

    private static final long DAY_MS = 86_400_000L;
    private static final int AWAY_DAYS = 60;
    private static final int NEW_DAYS = 30;
    private static final int REGULAR_ORDERS = 3;
    private static final int MAX_NAMED_ORDERS = 5000;
    private static final List<String> FILTERS = List.of("came_back", "away", "no_name");

    private final MongoTemplate mongo;
    private final ActivityLog activity;
    private final OwnNames ownNames;

    CustomersController(MongoTemplate mongo, ActivityLog activity, OwnNames ownNames) {
        this.mongo = mongo;
        this.activity = activity;
        this.ownNames = ownNames;
    }

    private static final class Customer {
        String key;
        String name = "";
        String phone = "";
        long orders;
        long open;
        double total;
        double balance;
        Date first;
        Date last;
        Date nameAt;
    }

    private static String lastTenDigits(String text) {
        String digits = text.replaceAll("[^0-9]", "");
        return digits.length() < 10 ? "" : digits.substring(digits.length() - 10);
    }

    private static boolean away(Customer c, long now) {
        return c.open == 0 && c.last != null && now - c.last.getTime() >= AWAY_DAYS * DAY_MS;
    }

    static double number(Object value) {
        return value instanceof Number n && !Double.isNaN(n.doubleValue()) ? n.doubleValue() : 0;
    }

    @NeedsShop
    @Needs(Permission.VIEW_CUSTOMERS)
    @GetMapping
    Map<String, Object> list(Account account, CurrentShop shop, HttpServletRequest request) {
        boolean money = OrderViews.seesAmounts(account);
        Map<String, Customer> byKey = new HashMap<>();
        var cursor = mongo.getCollection("orders").find(new Document("shop", shop.id()))
                .projection(new Document("phone", 1).append("customerName", 1).append("total", 1).append("balance", 1)
                        .append("status", 1).append("createdAt", 1))
                .limit(MAX_ORDERS_READ);
        for (Document order : cursor) {
            String phone = JsText.trim(JsValue.string(order.get("phone")));
            String name = JsText.collapse(JsValue.string(order.get("customerName")));
            String ten = lastTenDigits(phone);
            String key = !ten.isEmpty() ? "p" + ten : !name.isEmpty() ? "n" + name.toLowerCase(Locale.ROOT) : "unknown";
            Customer c = byKey.computeIfAbsent(key, k -> {
                Customer fresh = new Customer();
                fresh.key = k;
                return fresh;
            });
            String status = JsValue.string(order.get("status"));
            Date at = order.get("createdAt") instanceof Date d ? d : null;
            c.orders++;
            if (!OrderStatuses.FINISHED.contains(status)) {
                c.open++;
            }
            if (!OrderStatuses.NO_BALANCE.contains(status)) {
                c.total += number(order.get("total"));
                c.balance += number(order.get("balance"));
            }
            if (at != null) {
                if (c.first == null || at.before(c.first)) {
                    c.first = at;
                }
                if (c.last == null || at.after(c.last)) {
                    c.last = at;
                }
            }
            // the newest order that has a name and a phone gives them
            if (!name.isEmpty() && (c.nameAt == null || (at != null && at.after(c.nameAt)) || c.name.isEmpty())) {
                c.name = name;
                c.nameAt = at;
            }
            if (!phone.isEmpty() && (at == null || c.last == null || !at.before(c.last) || c.phone.isEmpty())) {
                c.phone = phone;
            }
        }

        String search = JsText.trim(QueryText.of(request, "search") == null ? "" : QueryText.of(request, "search"));
        search = search.substring(0, Math.min(100, search.length())).toLowerCase(Locale.ROOT);
        String digits = search.replaceAll("[^0-9]", "");
        List<Customer> all = new ArrayList<>(byKey.values());
        long now = System.currentTimeMillis();
        long repeat = all.stream().filter(c -> c.orders >= 2).count();
        long total = all.size();
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("all", total);
        counts.put("cameBack", repeat);
        counts.put("away", all.stream().filter(c -> away(c, now)).count());
        counts.put("noName", all.stream().filter(c -> c.name.isEmpty()).count());
        // a customer is "big" when the total is in the top tenth (needs at least 10 customers, and money)
        double bigFrom = Double.MAX_VALUE;
        if (money && all.size() >= 10) {
            double[] totals = all.stream().mapToDouble(c -> c.total).sorted().toArray();
            bigFrom = Math.max(1, totals[(int) Math.floor(totals.length * 0.9)]);
        }
        final double big = bigFrom;
        if (!search.isEmpty()) {
            final String text = search;
            all = all.stream().filter(c -> c.name.toLowerCase(Locale.ROOT).contains(text)
                    || (!digits.isEmpty() && c.phone.replaceAll("[^0-9]", "").contains(digits))).toList();
        }
        String filter = QueryText.of(request, "filter");
        if (filter != null && FILTERS.contains(filter)) {
            all = all.stream().filter(c -> switch (filter) {
                case "came_back" -> c.orders >= 2;
                case "away" -> away(c, now);
                default -> c.name.isEmpty();
            }).toList();
        }

        String sort = QueryText.of(request, "sort");
        sort = sort != null && SORTS.contains(sort) ? sort : "recent";
        Comparator<Customer> order = switch (sort) {
            case "orders" -> Comparator.comparingLong((Customer c) -> c.orders).reversed();
            case "spent" -> money ? Comparator.comparingDouble((Customer c) -> c.total).reversed()
                    : Comparator.comparingLong((Customer c) -> c.orders).reversed();
            case "name" -> Comparator.comparing((Customer c) -> c.name.isEmpty() ? "￿" : c.name.toLowerCase(Locale.ROOT));
            default -> Comparator.comparing((Customer c) -> c.last == null ? new Date(0) : c.last).reversed();
        };
        List<Customer> sorted = new ArrayList<>(all);
        sorted.sort(order.thenComparing(c -> c.key));

        int limit = (int) Math.clamp(QueryText.number(QueryText.of(request, "limit"), 50), 1, MAX_PAGE_SIZE);
        long page = Math.clamp(QueryText.number(QueryText.of(request, "page"), 1), 1, 1_000_000);
        int from = (int) Math.min((page - 1) * limit, sorted.size());
        List<Map<String, Object>> items = new ArrayList<>();
        for (Customer c : sorted.subList(from, Math.min(sorted.size(), from + limit))) {
            Map<String, Object> shown = new LinkedHashMap<>();
            shown.put("key", c.key);
            shown.put("name", c.name);
            shown.put("phone", c.phone);
            shown.put("orders", c.orders);
            shown.put("open", c.open);
            shown.put("firstOrderAt", c.first);
            shown.put("lastOrderAt", c.last);
            List<String> tags = new ArrayList<>();
            if (c.orders >= REGULAR_ORDERS) {
                tags.add("regular");
            }
            if (c.first != null && now - c.first.getTime() < NEW_DAYS * DAY_MS) {
                tags.add("new");
            }
            if (away(c, now)) {
                tags.add("away");
            }
            if (money && c.total >= big) {
                tags.add("big");
            }
            shown.put("tags", tags);
            shown.put("canAddName", c.name.isEmpty() && c.key.startsWith("p"));
            if (money) {
                shown.put("total", c.total);
                shown.put("balance", c.balance);
            }
            items.add(shown);
        }
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("items", items);
        answer.put("matching", sorted.size());
        answer.put("customers", total);
        answer.put("repeatCustomers", repeat);
        answer.put("counts", counts);
        answer.put("page", page);
        answer.put("hasMore", from + items.size() < sorted.size());
        return answer;
    }

    /**
     * Gives one name to the orders of a phone number that have no name yet. Never changes a name that is there.
     * Like editing an order: for the owner and staff who may edit orders (and may see this page).
     */
    @NeedsShop
    @Needs(Permission.EDIT_ORDERS)
    @PostMapping("/name")
    Map<String, Object> addName(Account account, CurrentShop shop, HttpServletRequest request) {
        if (!account.can(Permission.VIEW_CUSTOMERS)) {
            throw ApiException.error(403, "You do not have permission for this.");
        }
        var body = com.ordernest.server.web.RequestBodies.of(request);
        String ten = lastTenDigits(JsValue.string(body.get("phone")));
        String name = JsText.collapse(JsValue.string(body.get("name")));
        if (ten.isEmpty()) {
            throw ApiException.error(400, "This customer has no phone number, so the name cannot be added here.");
        }
        if (name.isEmpty() || name.length() > 100) {
            throw ApiException.error(400, "Please type the name (100 letters at most).");
        }
        String problem = CustomerName.problem(name);
        if (problem != null) {
            throw ApiException.error(400, problem);
        }
        boolean confirmed = body.has("confirmOwnName") && body.get("confirmOwnName").asBoolean(false);
        if (!confirmed && ownNames.of(shop).contains(OwnNames.key(name))) {
            throw new ApiException(400, Map.of("message", OwnNames.MESSAGE, "code", OwnNames.CODE));
        }
        var empty = new Document("shop", shop.id()).append("$or", List.of(
                new Document("customerName", new Document("$exists", false)),
                new Document("customerName", ""),
                new Document("customerName", null)));
        List<Object> ids = new ArrayList<>();
        for (Document order : mongo.getCollection("orders").find(empty).projection(new Document("phone", 1)).limit(MAX_NAMED_ORDERS)) {
            if (lastTenDigits(JsValue.string(order.get("phone"))).equals(ten)) {
                ids.add(order.get("_id"));
            }
        }
        long changed = ids.isEmpty() ? 0 : mongo.getCollection("orders").updateMany(
                new Document("_id", new Document("$in", ids)).append("$or", empty.get("$or")),
                new Document("$set", new Document("customerName", name).append("updatedAt", new Date()))).getModifiedCount();
        if (changed > 0) {
            activity.add(account, shop.id(), "order", "order.name", changed + " orders",
                    "Added the name " + name + " to " + changed + (changed == 1 ? " order" : " orders") + " of the phone ending " + ten.substring(6),
                    List.of(new ActivityLog.Change("Customer name", "", name)));
        }
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("changed", changed);
        return answer;
    }
}
