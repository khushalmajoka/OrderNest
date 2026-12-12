package com.ordernest.server.order;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.mongodb.client.MongoCollection;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.BusinessDay;
import com.ordernest.server.common.JsOrder;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.ratelimit.Limit;
import com.ordernest.server.ratelimit.RateLimited;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

/** Reading orders: the dashboard list and its numbers, the review list and the Excel export. */
@RestController
@RequestMapping("/api/orders")
class OrderListController {

    private static final int MAX_PAGE_SIZE = 200;
    private static final int MAX_EXPORT_ROWS = 10_000;
    private static final int REVIEW_LIST_MAX = 200;
    private static final Pattern DIGIT = Pattern.compile("\\p{Nd}");
    private static final List<String> EXPORT_FIELDS = List.of("orderId", "customerName", "phone", "address", "item",
            "total", "advance", "balance", "status", "expectedDeliveryDate", "orderExecutive", "createdAt", "updatedAt", "notes");

    private final MongoTemplate mongo;
    private final BusinessDay day;
    private final UsageRecorder usage;

    OrderListController(MongoTemplate mongo, BusinessDay day, UsageRecorder usage, com.ordernest.server.product.Skus skus) {
        this.skus = skus;
        this.mongo = mongo;
        this.day = day;
        this.usage = usage;
    }

    private final com.ordernest.server.product.Skus skus;

    private MongoCollection<Document> orders() {
        return mongo.getCollection("orders");
    }

    private LocalDate today() {
        return Days.ofStamp(day.today());
    }

    static void ownShop(CurrentShop shop, String shopId) {
        if (!shopId.equals(shop.id().toHexString())) {
            throw ApiException.message(403, "Forbidden");
        }
    }

    // a short text that changes whenever an order is created, edited or deleted
    private String changeToken(ObjectId shop) {
        Document mine = new Document("shop", shop);
        long count = orders().countDocuments(mine);
        Document latest = orders().find(mine).sort(new Document("updatedAt", -1))
                .projection(new Document("updatedAt", 1)).first();
        return count + "-" + (latest != null && latest.get("updatedAt") instanceof Date at ? at.getTime() : 0);
    }

    @NeedsShop
    @GetMapping("/shop/{shopId}/changes")
    Map<String, Object> changes(CurrentShop shop, @PathVariable String shopId) {
        ownShop(shop, shopId);
        return Map.of("token", changeToken(shop.id()));
    }

    // one page of the shop's orders
    @NeedsShop
    @GetMapping("/shop/{shopId}")
    Map<String, Object> list(Account account, CurrentShop shop, @PathVariable String shopId, HttpServletRequest request) {
        ownShop(shop, shopId);
        skus.ensureOrders(shop.id()); // old orders get the SKU codes of their products (once)
        long page = Math.max(1, QueryText.number(QueryText.of(request, "page"), 1));
        int limit = (int) Math.clamp(QueryText.number(QueryText.of(request, "limit"), 50), 1, MAX_PAGE_SIZE);
        OrderListQuery list = OrderListQuery.of(request, account, shop.id(), today());

        // taken BEFORE the orders, so a change in between is never missed
        String token = changeToken(shop.id());
        long skip = Math.min(page - 1, Integer.MAX_VALUE / MAX_PAGE_SIZE) * limit;
        List<Document> found = list.page(orders(), skip, limit, null);
        long total = orders().countDocuments(list.filter());

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("orders", found.stream().map(o -> OrderViews.forAccount(account, o)).toList());
        answer.put("changeToken", token);
        answer.put("totalOrders", total);
        answer.put("totalPages", (total + limit - 1) / limit);
        answer.put("currentPage", page);
        answer.put("limit", limit);
        return answer;
    }

    // the rows of an Excel file: same search, filters and sort, no paging
    @NeedsShop
    @AdminOnly
    @RateLimited(Limit.EXPORT)
    @GetMapping("/shop/{shopId}/export")
    Map<String, Object> export(Account account, CurrentShop shop, @PathVariable String shopId, HttpServletRequest request) {
        ownShop(shop, shopId);
        skus.ensureOrders(shop.id());
        OrderListQuery list = OrderListQuery.of(request, account, shop.id(), today());
        int limit = MAX_EXPORT_ROWS;
        String asked = QueryText.of(request, "limit");
        if (asked != null && !asked.isEmpty()) {
            double rows = JsValue.number((Object) asked);
            if (!Double.isFinite(rows) || rows != Math.rint(rows) || rows < 1) {
                throw ApiException.message(400, "Rows to export must be a whole number, 1 or more.");
            }
            limit = (int) Math.min(rows, MAX_EXPORT_ROWS);
        }
        Document fields = new Document();
        EXPORT_FIELDS.forEach(field -> fields.append(field, 1));
        // ?sku=1 (the shop shows SKU codes in the Excel file): each row also gets the codes of its products
        boolean withSku = "1".equals(QueryText.of(request, "sku"));
        if (withSku) {
            fields.append("lines", 1);
        }
        List<Document> found = list.page(orders(), 0, limit, fields);
        if (withSku) {
            found.forEach(order -> {
                Object lines = order.remove("lines");
                String codes = lines instanceof List<?> items ? items.stream()
                        .filter(Document.class::isInstance).map(Document.class::cast)
                        .map(line -> line.get("sku")).filter(code -> code instanceof String text && !text.isEmpty())
                        .map(Object::toString).distinct().collect(java.util.stream.Collectors.joining(", ")) : "";
                order.put("sku", codes);
            });
        }
        long total = orders().countDocuments(list.filter());
        usage.count(shop.id(), account, Feature.ORDERS_EXPORT);

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("orders", found);
        answer.put("totalMatching", total);
        answer.put("maxRows", MAX_EXPORT_ROWS);
        answer.put("cutOff", found.size() < total);
        return answer;
    }

    private Map<String, Object> reviewGroup(Account account, CurrentShop shop, NeedsReview.Settings review, Document status) {
        Document filter = NeedsReview.filter(shop.id(), review, today(), status);
        List<Document> found = orders().find(filter).sort(new Document("expectedDeliveryDate", 1).append("_id", 1))
                .limit(REVIEW_LIST_MAX).into(new ArrayList<>());
        Map<String, Object> group = new LinkedHashMap<>();
        group.put("count", orders().countDocuments(filter));
        group.put("orders", found.stream().map(o -> OrderViews.forAccount(account, o)).toList());
        return group;
    }

    // open orders well past their delivery date; only reads
    @NeedsShop
    @Needs(Permission.EDIT_ORDERS)
    @GetMapping("/review")
    Map<String, Object> review(Account account, CurrentShop shop) {
        NeedsReview.Settings review = NeedsReview.of(shop.document());
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("enabled", review.enabled());
        answer.put("days", review.days());
        if (!review.enabled()) {
            Map<String, Object> none = Map.of("count", 0, "orders", List.of());
            answer.put("probablyDelivered", none);
            answer.put("late", none);
            return answer;
        }
        answer.put("probablyDelivered", reviewGroup(account, shop, review, NeedsReview.probablyDelivered()));
        answer.put("late", reviewGroup(account, shop, review, NeedsReview.late()));
        return answer;
    }

    // "Not yet": leave these out of Needs review for a few days; the orders are not changed
    @NeedsShop
    @Needs(Permission.EDIT_ORDERS)
    @PostMapping("/review-snooze")
    Map<String, Object> snooze(Account account, CurrentShop shop, HttpServletRequest request) {
        List<ObjectId> ids = OrderController.chosen(RequestBodies.of(request).get("ids"),
                "You can do up to 200 orders at once.");
        Date until = new Date(System.currentTimeMillis() + NeedsReview.SNOOZE_DAYS * 24L * 60 * 60 * 1000);
        long changed = orders().updateMany(
                new Document("_id", new Document("$in", ids)).append("shop", shop.id()),
                new Document("$set", new Document("reviewSnoozedUntil", until))).getModifiedCount();
        usage.count(shop.id(), account, Feature.ORDERS_REVIEW_SNOOZE);

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("snoozed", changed);
        answer.put("days", NeedsReview.SNOOZE_DAYS);
        return answer;
    }

    private static Document op(String name, Object... values) {
        return new Document(name, Arrays.asList(values));
    }

    private static Document sumIf(Object condition, Object then) {
        return new Document("$sum", op("$cond", condition, then, 0));
    }

    // the numbers at the top of the dashboard, for the whole shop
    @NeedsShop
    @GetMapping("/shop/{shopId}/summary")
    Map<String, Object> summary(Account account, CurrentShop shop, @PathVariable String shopId) {
        ownShop(shop, shopId);
        LocalDate today = today();
        NeedsReview.Settings review = NeedsReview.of(shop.document());
        Document countsBalance = new Document("$not", List.of(op("$in", "$status", OrderStatuses.NO_BALANCE)));
        Document isOpen = new Document("$not", List.of(op("$in", "$status", OrderStatuses.FINISHED)));
        Document balance = op("$ifNull", "$balance", 0);

        Document group = new Document("_id", null)
                .append("total", new Document("$sum", 1))
                .append("open", sumIf(isOpen, 1))
                // an order without a date is never overdue
                .append("overdue", sumIf(op("$and", isOpen,
                        op("$eq", new Document("$type", "$expectedDeliveryDate"), "date"),
                        op("$lt", "$expectedDeliveryDate", Days.startUtc(today))), 1))
                .append("balance", sumIf(countsBalance, balance))
                .append("balanceOrders", sumIf(op("$and", countsBalance, op("$gt", balance, 0)), 1))
                .append("today", sumIf(op("$gte", "$createdAt", Days.startIndia(today)), 1));
        Document row = orders().aggregate(List.of(new Document("$match", new Document("shop", shop.id())),
                new Document("$group", group))).first();

        Map<String, Object> reviewCounts = new LinkedHashMap<>();
        reviewCounts.put("enabled", review.enabled());
        reviewCounts.put("days", review.days());
        reviewCounts.put("probablyDelivered", review.enabled()
                ? orders().countDocuments(NeedsReview.filter(shop.id(), review, today, NeedsReview.probablyDelivered())) : 0);
        reviewCounts.put("late", review.enabled()
                ? orders().countDocuments(NeedsReview.filter(shop.id(), review, today, NeedsReview.late())) : 0);

        Map<String, Object> numbers = new LinkedHashMap<>();
        for (String name : List.of("total", "open", "overdue", "balance", "balanceOrders", "today")) {
            Object value = row == null ? null : row.get(name);
            numbers.put(name, value instanceof Number n && !Double.isNaN(n.doubleValue()) ? value : 0);
        }
        numbers.put("review", reviewCounts);
        if (!OrderViews.seesAmounts(account)) {
            numbers.remove("balance");
            numbers.remove("balanceOrders");
        }
        return numbers;
    }

    private record Name(String name, long used) {
    }

    // names for the "Order executive" list: those used before, plus owner and staff
    @NeedsShop
    @GetMapping("/shop/{shopId}/executives")
    Map<String, Object> executives(CurrentShop shop, @PathVariable String shopId) {
        ownShop(shop, shopId);
        List<Document> used = orders().aggregate(List.of(
                new Document("$match", new Document("shop", shop.id())
                        .append("orderExecutive", new Document("$type", "string"))),
                new Document("$group", new Document("_id", new Document("$trim", new Document("input", "$orderExecutive")))
                        .append("count", new Document("$sum", 1))),
                new Document("$match", new Document("_id", new Document("$ne", "")))))
                .into(new ArrayList<>());
        List<Document> people = mongo.getCollection("users").find(new Document("$or", List.of(
                new Document("_id", shop.document().get("owner")),
                new Document("role", "staff").append("shopId", shop.id()))))
                .projection(new Document("name", 1)).into(new ArrayList<>());

        // one name per spelling that differs only in capitals: the most used one wins
        Map<String, Name> byKey = new LinkedHashMap<>();
        used.forEach(row -> add(byKey, row.get("_id"), ((Number) row.get("count")).longValue()));
        people.forEach(person -> add(byKey, person.get("name"), 0));

        // names with numbers in them (old entries, wrong Excel columns) are not offered
        return Map.of("names", byKey.values().stream().map(Name::name).filter(n -> !DIGIT.matcher(n).find())
                .sorted(JsOrder.LOCALE).toList());
    }

    private static void add(Map<String, Name> byKey, Object name, long count) {
        String clean = JsText.trim(JsValue.string(name));
        if (clean.isEmpty()) {
            return;
        }
        byKey.merge(clean.toLowerCase(Locale.ROOT), new Name(clean, count),
                (seen, again) -> again.used() > seen.used() ? again : seen);
    }
}
