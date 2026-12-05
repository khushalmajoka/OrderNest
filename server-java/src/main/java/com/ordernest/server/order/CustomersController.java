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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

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

    private final MongoTemplate mongo;

    CustomersController(MongoTemplate mongo) {
        this.mongo = mongo;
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
        long repeat = all.stream().filter(c -> c.orders >= 2).count();
        long total = all.size();
        if (!search.isEmpty()) {
            final String text = search;
            all = all.stream().filter(c -> c.name.toLowerCase(Locale.ROOT).contains(text)
                    || (!digits.isEmpty() && c.phone.replaceAll("[^0-9]", "").contains(digits))).toList();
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
        answer.put("page", page);
        answer.put("hasMore", from + items.size() < sorted.size());
        return answer;
    }
}
