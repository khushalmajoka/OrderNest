package com.ordernest.server.order;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.mongodb.client.MongoCollection;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.BusinessDay;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;

/**
 * The Reports page: orders and sales for a range of days (India time), by day, week or month,
 * with the products, statuses and people behind them. Orders are counted by the day they were made.
 */
@RestController
@RequestMapping("/api/reports")
class ReportsController {

    static final int MAX_DAYS = 366;
    private static final int TOP = 10;
    private static final List<String> BY = List.of("day", "week", "month");

    private final MongoTemplate mongo;
    private final BusinessDay day;

    ReportsController(MongoTemplate mongo, BusinessDay day) {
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

    private static LocalDate date(String text, LocalDate fallback, String what) {
        if (text == null || text.isBlank()) {
            return fallback;
        }
        LocalDate parsed = Days.loose(text.strip());
        if (parsed == null) {
            throw ApiException.error(400, "Please send " + what + " as YYYY-MM-DD.");
        }
        return parsed;
    }

    @NeedsShop
    @Needs(Permission.VIEW_REPORTS)
    @GetMapping
    Map<String, Object> report(Account account, CurrentShop shop, HttpServletRequest request) {
        boolean money = OrderViews.seesAmounts(account);
        LocalDate today = Days.ofStamp(day.today());
        LocalDate to = date(QueryText.of(request, "to"), today, "the end date");
        LocalDate from = date(QueryText.of(request, "from"), to.minusDays(29), "the start date");
        if (from.isAfter(to)) {
            throw ApiException.error(400, "The start date is after the end date.");
        }
        if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_DAYS) {
            throw ApiException.error(400, "Please choose at most " + MAX_DAYS + " days.");
        }
        String by = QueryText.of(request, "by");
        by = by != null && BY.contains(by) ? by : "day";

        Document match = new Document("shop", shop.id())
                .append("createdAt", new Document("$gte", Days.startIndia(from)).append("$lte", Days.endIndia(to)));
        Document counted = new Document("$not", List.of(op("$in", "$status", OrderStatuses.NO_BALANCE)));
        Document total = op("$ifNull", "$total", 0);
        Document advance = op("$ifNull", "$advance", 0);
        Document balance = op("$ifNull", "$balance", 0);

        // the period of an order: the day, the Monday of its week, or its month
        Object bucket = switch (by) {
            case "month" -> new Document("$dateToString", new Document("format", "%Y-%m").append("date", "$createdAt").append("timezone", "+05:30"));
            case "week" -> new Document("$dateToString", new Document("format", "%Y-%m-%d").append("timezone", "+05:30")
                    .append("date", new Document("$dateTrunc", new Document("date", "$createdAt").append("unit", "week")
                            .append("startOfWeek", "monday").append("timezone", "+05:30"))));
            default -> new Document("$dateToString", new Document("format", "%Y-%m-%d").append("date", "$createdAt").append("timezone", "+05:30"));
        };

        Document facets = new Document("totals", List.of(new Document("$group", new Document("_id", null)
                .append("orders", new Document("$sum", 1))
                .append("cancelled", sumIf(op("$in", "$status", OrderStatuses.NO_BALANCE), 1))
                .append("delivered", sumIf(op("$eq", "$status", "Delivered"), 1))
                .append("sales", sumIf(counted, total))
                .append("advance", sumIf(counted, advance))
                .append("balance", sumIf(counted, balance)))))
                .append("series", List.of(new Document("$group", new Document("_id", bucket)
                        .append("orders", new Document("$sum", 1))
                        .append("sales", sumIf(counted, total)))))
                .append("byStatus", List.of(new Document("$group", new Document("_id", op("$ifNull", "$status", OrderStatuses.RECEIVED))
                        .append("count", new Document("$sum", 1)))))
                .append("products", List.of(
                        new Document("$match", new Document("status", new Document("$nin", OrderStatuses.NO_BALANCE))),
                        new Document("$unwind", "$lines"),
                        new Document("$group", new Document("_id", "$lines.name")
                                .append("quantity", new Document("$sum", op("$ifNull", "$lines.quantity", 1)))
                                .append("sales", new Document("$sum", op("$multiply", op("$ifNull", "$lines.unitPrice", 0),
                                        op("$ifNull", "$lines.quantity", 1))))),
                        new Document("$match", new Document("_id", new Document("$type", "string"))),
                        new Document("$sort", new Document("quantity", -1).append("_id", 1)),
                        new Document("$limit", TOP)))
                .append("people", List.of(
                        new Document("$match", new Document("status", new Document("$nin", OrderStatuses.NO_BALANCE))
                                .append("orderExecutive", new Document("$type", "string"))),
                        new Document("$group", new Document("_id", new Document("$trim", new Document("input", "$orderExecutive")))
                                .append("orders", new Document("$sum", 1))
                                .append("sales", new Document("$sum", total))),
                        new Document("$match", new Document("_id", new Document("$ne", ""))),
                        new Document("$sort", new Document("orders", -1).append("_id", 1)),
                        new Document("$limit", TOP)));
        Document got = orders().aggregate(List.of(new Document("$match", match), new Document("$facet", facets))).first();

        Document totals = got == null || got.getList("totals", Document.class).isEmpty() ? new Document()
                : got.getList("totals", Document.class).getFirst();
        Map<String, Document> found = new LinkedHashMap<>();
        if (got != null) {
            for (Document d : got.getList("series", Document.class)) {
                found.put(d.getString("_id"), d);
            }
        }

        // every period in the range, also those without orders
        List<Map<String, Object>> series = new ArrayList<>();
        DateTimeFormatter monthText = DateTimeFormatter.ofPattern("yyyy-MM");
        LocalDate step = switch (by) {
            case "month" -> from.withDayOfMonth(1);
            case "week" -> from.with(TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));
            default -> from;
        };
        while (!step.isAfter(to)) {
            String key = "month".equals(by) ? monthText.format(step) : step.toString();
            Document d = found.get(key);
            Map<String, Object> point = new LinkedHashMap<>();
            point.put("date", key);
            point.put("orders", d == null ? 0L : (long) CustomersController.number(d.get("orders")));
            if (money) {
                point.put("sales", d == null ? 0 : CustomersController.number(d.get("sales")));
            }
            series.add(point);
            step = switch (by) {
                case "month" -> step.plusMonths(1);
                case "week" -> step.plusWeeks(1);
                default -> step.plusDays(1);
            };
        }

        long orders = (long) CustomersController.number(totals.get("orders"));
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("orders", orders);
        summary.put("cancelled", (long) CustomersController.number(totals.get("cancelled")));
        summary.put("delivered", (long) CustomersController.number(totals.get("delivered")));
        if (money) {
            double sales = CustomersController.number(totals.get("sales"));
            long counted2 = orders - (long) CustomersController.number(totals.get("cancelled"));
            summary.put("sales", sales);
            summary.put("advance", CustomersController.number(totals.get("advance")));
            summary.put("balance", CustomersController.number(totals.get("balance")));
            summary.put("average", counted2 > 0 ? sales / counted2 : 0);
        }

        List<Map<String, Object>> statuses = new ArrayList<>();
        List<Document> byStatus = got == null ? List.of() : got.getList("byStatus", Document.class);
        for (String status : OrderStatuses.ALL) {
            byStatus.stream().filter(d -> status.equals(d.getString("_id"))).findFirst()
                    .ifPresent(d -> statuses.add(Map.of("status", status, "count", (long) CustomersController.number(d.get("count")))));
        }
        List<Map<String, Object>> products = new ArrayList<>();
        for (Document d : got == null ? List.<Document>of() : got.getList("products", Document.class)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", d.getString("_id"));
            row.put("quantity", CustomersController.number(d.get("quantity")));
            if (money) {
                row.put("sales", CustomersController.number(d.get("sales")));
            }
            products.add(row);
        }
        List<Map<String, Object>> people = new ArrayList<>();
        for (Document d : got == null ? List.<Document>of() : got.getList("people", Document.class)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", d.getString("_id"));
            row.put("orders", (long) CustomersController.number(d.get("orders")));
            if (money) {
                row.put("sales", CustomersController.number(d.get("sales")));
            }
            people.add(row);
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("from", from.toString());
        answer.put("to", to.toString());
        answer.put("by", by);
        answer.put("summary", summary);
        answer.put("series", series);
        answer.put("byStatus", statuses);
        answer.put("topProducts", products);
        answer.put("byExecutive", people);
        return answer;
    }
}
