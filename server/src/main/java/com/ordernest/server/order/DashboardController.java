package com.ordernest.server.order;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.mongodb.client.MongoCollection;
import com.ordernest.server.common.BusinessDay;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.NeedsShop;

/**
 * The numbers for the Dashboard page: what needs action, how today and this week compare,
 * and the last 30 days for the charts. Money is left out for people who may not see it.
 */
@RestController
@RequestMapping("/api/orders")
class DashboardController {

    static final int DAYS = 30;
    static final int UNTOUCHED_DAYS = 7;
    private static final int TOP_PRODUCTS = 5;

    private final MongoTemplate mongo;
    private final BusinessDay day;

    DashboardController(MongoTemplate mongo, BusinessDay day) {
        this.mongo = mongo;
        this.day = day;
    }

    private MongoCollection<Document> orders() {
        return mongo.getCollection("orders");
    }

    private static Document op(String name, Object... values) {
        return new Document(name, Arrays.asList(values));
    }

    private static Document sumIf(Object condition, Object then) {
        return new Document("$sum", op("$cond", condition, then, 0));
    }

    private static double number(Object value) {
        return value instanceof Number n && !Double.isNaN(n.doubleValue()) ? n.doubleValue() : 0;
    }

    @NeedsShop
    @GetMapping("/shop/{shopId}/dashboard")
    Map<String, Object> dashboard(Account account, CurrentShop shop, @PathVariable String shopId) {
        OrderListController.ownShop(shop, shopId);
        boolean money = OrderViews.seesAmounts(account);
        LocalDate today = Days.ofStamp(day.today());

        // ---- what needs action (all orders of the shop)
        Document isOpen = new Document("$not", List.of(op("$in", "$status", OrderStatuses.FINISHED)));
        Document countsBalance = new Document("$not", List.of(op("$in", "$status", OrderStatuses.NO_BALANCE)));
        Document balance = op("$ifNull", "$balance", 0);
        Date untouchedBefore = new Date(System.currentTimeMillis() - UNTOUCHED_DAYS * 86_400_000L);
        Document group = new Document("_id", null)
                .append("open", sumIf(isOpen, 1))
                .append("overdue", sumIf(op("$and", isOpen,
                        op("$eq", new Document("$type", "$expectedDeliveryDate"), "date"),
                        op("$lt", "$expectedDeliveryDate", Days.startUtc(today))), 1))
                .append("untouched", sumIf(op("$and", isOpen, op("$lt", "$updatedAt", untouchedBefore)), 1))
                .append("balance", sumIf(countsBalance, balance))
                .append("balanceOrders", sumIf(op("$and", countsBalance, op("$gt", balance, 0)), 1));
        Document row = orders().aggregate(List.of(new Document("$match", new Document("shop", shop.id())),
                new Document("$group", group))).first();

        NeedsReview.Settings review = NeedsReview.of(shop.document());
        Map<String, Object> actions = new LinkedHashMap<>();
        actions.put("open", (long) number(row == null ? null : row.get("open")));
        actions.put("overdue", (long) number(row == null ? null : row.get("overdue")));
        actions.put("untouched", (long) number(row == null ? null : row.get("untouched")));
        actions.put("untouchedDays", UNTOUCHED_DAYS);
        actions.put("probablyDelivered", review.enabled()
                ? orders().countDocuments(NeedsReview.filter(shop.id(), review, today, NeedsReview.probablyDelivered())) : 0);
        actions.put("late", review.enabled()
                ? orders().countDocuments(NeedsReview.filter(shop.id(), review, today, NeedsReview.late())) : 0);
        if (money) {
            actions.put("balance", number(row == null ? null : row.get("balance")));
            actions.put("balanceOrders", (long) number(row == null ? null : row.get("balanceOrders")));
        }

        // ---- the last 30 days (India time)
        Date from = Days.startIndia(today.minusDays(DAYS - 1L));
        Document inRange = new Document("shop", shop.id()).append("createdAt", new Document("$gte", from));
        Document counted = new Document("$not", List.of(op("$in", "$status", OrderStatuses.NO_BALANCE)));
        Document perDay = new Document("_id", new Document("$dateToString",
                new Document("format", "%Y-%m-%d").append("date", "$createdAt").append("timezone", "+05:30")))
                .append("orders", new Document("$sum", 1))
                .append("sales", sumIf(counted, op("$ifNull", "$total", 0)));
        List<Document> facets = List.of(
                new Document("$facet", new Document("perDay", List.of(new Document("$group", perDay)))
                        .append("byStatus", List.of(
                                new Document("$group", new Document("_id", op("$ifNull", "$status", OrderStatuses.RECEIVED))
                                        .append("count", new Document("$sum", 1)))))
                        .append("products", List.of(
                                new Document("$match", new Document("status", new Document("$nin", OrderStatuses.NO_BALANCE))),
                                new Document("$unwind", "$lines"),
                                new Document("$group", new Document("_id", "$lines.name")
                                        .append("quantity", new Document("$sum", op("$ifNull", "$lines.quantity", 1)))),
                                new Document("$match", new Document("_id", new Document("$type", "string"))),
                                new Document("$sort", new Document("quantity", -1).append("_id", 1)),
                                new Document("$limit", TOP_PRODUCTS)))));
        Document counts = orders().aggregate(List.of(new Document("$match", inRange), facets.getFirst())).first();

        Map<String, Document> byDay = new LinkedHashMap<>();
        if (counts != null) {
            for (Document d : counts.getList("perDay", Document.class)) {
                byDay.put(d.getString("_id"), d);
            }
        }
        List<Map<String, Object>> series = new ArrayList<>();
        for (int i = DAYS - 1; i >= 0; i--) {
            String date = today.minusDays(i).toString();
            Document found = byDay.get(date);
            Map<String, Object> point = new LinkedHashMap<>();
            point.put("date", date);
            point.put("orders", found == null ? 0 : (long) number(found.get("orders")));
            if (money) {
                point.put("sales", found == null ? 0 : number(found.get("sales")));
            }
            series.add(point);
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("actions", actions);
        answer.put("today", total(series, 29, 30, money));
        answer.put("yesterday", total(series, 28, 29, money));
        answer.put("last7", total(series, 23, 30, money));
        answer.put("previous7", total(series, 16, 23, money));
        answer.put("perDay", series);
        List<Map<String, Object>> statuses = new ArrayList<>();
        List<Document> found = counts == null ? List.of() : counts.getList("byStatus", Document.class);
        for (String status : OrderStatuses.ALL) {
            found.stream().filter(d -> status.equals(d.getString("_id"))).findFirst()
                    .ifPresent(d -> statuses.add(Map.of("status", status, "count", (long) number(d.get("count")))));
        }
        answer.put("byStatus", statuses);
        List<Map<String, Object>> products = new ArrayList<>();
        if (counts != null) {
            for (Document d : counts.getList("products", Document.class)) {
                products.add(Map.of("name", d.getString("_id"), "quantity", number(d.get("quantity"))));
            }
        }
        answer.put("topProducts", products);
        answer.put("days", DAYS);
        return answer;
    }

    // orders (and sales) of the days from..to-1 in the series
    private static Map<String, Object> total(List<Map<String, Object>> series, int from, int to, boolean money) {
        long orders = 0;
        double sales = 0;
        for (Map<String, Object> point : series.subList(from, to)) {
            orders += (long) point.get("orders");
            if (money) {
                sales += number(point.get("sales"));
            }
        }
        Map<String, Object> sum = new LinkedHashMap<>();
        sum.put("orders", orders);
        if (money) {
            sum.put("sales", sales);
        }
        return sum;
    }
}
