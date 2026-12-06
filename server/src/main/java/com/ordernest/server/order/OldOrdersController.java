package com.ordernest.server.order;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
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
import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * Closing OLD orders that never got a status update (admin only). First a check
 * that changes nothing, then the change itself: only the status (and the
 * balance when asked); the "last changed" time is not touched.
 */
@RestController
@RequestMapping("/api/orders/shop/{shopId}")
class OldOrdersController {

    private static final int MAX_ORDERS = 5000;
    private static final List<String> OPEN = OrderStatuses.ALL.stream()
            .filter(s -> !OrderStatuses.FINISHED.contains(s)).toList();
    private static final Map<String, String> BASIS_NAMES = Map.of(
            "delivery", "delivery date", "created", "created date", "updated", "last changed date");
    private static final Pattern DAY = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final List<String> FIELDS = List.of("orderId", "customerName", "item", "phone", "status", "total",
            "advance", "balance", "createdAt", "expectedDeliveryDate");

    private record Choice(String basis, LocalDate before, List<String> statuses) {
    }

    private final MongoTemplate mongo;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    OldOrdersController(MongoTemplate mongo, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.activity = activity;
        this.usage = usage;
    }

    private MongoCollection<Document> orders() {
        return mongo.getCollection("orders");
    }

    private static Choice choice(String basis, String before, List<String> statuses) {
        if (basis == null || !BASIS_NAMES.containsKey(basis)) {
            throw ApiException.message(400, "Please choose which date to use.");
        }
        LocalDate day = null;
        if (before != null && DAY.matcher(before).matches()) {
            try {
                day = LocalDate.parse(before); // a real day only: no 30 February
            } catch (DateTimeException e) {
                // answered below
            }
        }
        if (day == null) {
            throw ApiException.message(400, "Please choose a date.");
        }
        if (statuses == null || statuses.isEmpty()) {
            throw ApiException.message(400, "Please choose at least one status.");
        }
        if (!OPEN.containsAll(statuses.stream().map(s -> s == null ? "" : s).toList())) {
            throw ApiException.message(400, "Only orders that are still open can be closed.");
        }
        return new Choice(basis, day, List.copyOf(new LinkedHashSet<>(statuses)));
    }

    private static List<String> split(String text) {
        return Arrays.stream(text.split(",")).filter(s -> !s.isEmpty()).toList();
    }

    private static Document op(String name, Object... values) {
        return new Document(name, Arrays.asList(values));
    }

    // "older than" the date: the day before it and earlier
    private static Document filter(ObjectId shop, Choice choice) {
        Date istStart = Days.startIndia(choice.before()); // created and changed: Indian time
        Date dayStart = Days.startUtc(choice.before()); // delivery dates are saved as plain days
        Document date = switch (choice.basis()) {
            case "created" -> op("$lt", "$createdAt", istStart);
            case "updated" -> op("$lt", "$updatedAt", istStart);
            // an order without a delivery date is judged by its created date
            default -> op("$cond",
                    op("$eq", new Document("$type", "$expectedDeliveryDate"), "date"),
                    op("$lt", "$expectedDeliveryDate", dayStart),
                    op("$lt", "$createdAt", istStart));
        };
        return new Document("shop", shop).append("status", new Document("$in", choice.statuses())).append("$expr", date);
    }

    @NeedsShop
    @AdminOnly
    @GetMapping("/close-check")
    Map<String, Object> check(CurrentShop shop, @PathVariable String shopId, HttpServletRequest request) {
        OrderListController.ownShop(shop, shopId);
        String[] basis = request.getParameterValues("basis");
        String[] before = request.getParameterValues("before");
        String[] statuses = request.getParameterValues("statuses");
        Choice choice = choice(
                basis != null && basis.length == 1 ? basis[0] : null,
                before != null && before.length == 1 ? before[0] : null,
                statuses == null ? null : statuses.length == 1 ? split(QueryText.of(request, "statuses")) : List.of(statuses));

        Document fields = new Document();
        FIELDS.forEach(field -> fields.append(field, 1));
        List<Document> found = orders().find(filter(shop.id(), choice)).projection(fields)
                .sort(new Document("createdAt", 1)).limit(MAX_ORDERS + 1).into(new ArrayList<>());
        boolean tooMany = found.size() > MAX_ORDERS;
        List<Document> matching = tooMany ? found.subList(0, MAX_ORDERS) : found;

        Map<String, Integer> byStatus = new LinkedHashMap<>();
        double balance = 0;
        int withBalance = 0;
        int dueLater = 0; // delivery date today or later: probably still a live order
        Date oldest = null;
        Date newest = null;
        Date today = Days.startUtc(LocalDate.now(ZoneOffset.UTC));
        for (Document order : matching) {
            byStatus.merge(JsValue.string(order.get("status")), 1, Integer::sum);
            double due = JsValue.number(order.get("balance"));
            due = Double.isNaN(due) ? 0 : due;
            balance += due;
            if (due > 0) {
                withBalance++;
            }
            if (order.get("expectedDeliveryDate") instanceof Date date && !date.before(today)) {
                dueLater++;
            }
            if (order.get("createdAt") instanceof Date made) {
                oldest = oldest == null || made.before(oldest) ? made : oldest;
                newest = newest == null || made.after(newest) ? made : newest;
            }
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("count", matching.size());
        answer.put("tooMany", tooMany);
        answer.put("limit", MAX_ORDERS);
        answer.put("byStatus", byStatus);
        answer.put("balance", balance);
        answer.put("withBalance", withBalance);
        answer.put("dueLater", dueLater);
        answer.put("oldest", oldest);
        answer.put("newest", newest);
        // for the Excel backup and the short list on the screen
        answer.put("orders", matching.stream().map(order -> {
            Document shown = new Document(order);
            shown.remove("_id");
            return shown;
        }).toList());
        return answer;
    }

    @NeedsShop
    @AdminOnly
    @PostMapping("/close-orders")
    Map<String, Object> close(Account account, CurrentShop shop, @PathVariable String shopId, HttpServletRequest request) {
        OrderListController.ownShop(shop, shopId);
        JsonNode body = RequestBodies.of(request);
        JsonNode sent = body.get("statuses");
        List<String> statuses = null;
        if (sent != null && sent.isString()) {
            statuses = split(sent.stringValue());
        } else if (sent != null && sent.isArray()) {
            statuses = new ArrayList<>();
            for (JsonNode status : sent) {
                statuses.add(status.isString() ? status.stringValue() : null);
            }
        }
        Choice choice = choice(text(body.get("basis")), text(body.get("before")), statuses);

        String newStatus = text(body.get("newStatus"));
        if (newStatus == null || !OrderStatuses.FINISHED.contains(newStatus)) {
            throw ApiException.message(400, "The new status must be Closed (old), Delivered or Cancelled.");
        }
        JsonNode markPaid = body.get("markPaid");
        if (markPaid != null && !markPaid.isBoolean()) {
            throw ApiException.message(400, "Invalid choice for the balance.");
        }
        JsonNode expected = body.get("expectedCount");
        if (expected == null || !expected.isNumber() || expected.doubleValue() != Math.rint(expected.doubleValue())
                || expected.doubleValue() < 0) {
            throw ApiException.message(400, "Please check the orders first.");
        }
        // "paid" only makes sense for delivered orders
        boolean pay = markPaid != null && markPaid.booleanValue() && "Delivered".equals(newStatus);

        // looked up again now, from the database (the screen is not trusted)
        List<Object> found = orders().find(filter(shop.id(), choice)).projection(new Document("_id", 1))
                .limit(MAX_ORDERS + 1).into(new ArrayList<>()).stream().map(o -> o.get("_id")).toList();
        if (found.size() > MAX_ORDERS) {
            throw ApiException.message(400, "That is more than " + MAX_ORDERS + " orders. Please choose an earlier date.");
        }
        if (found.size() != expected.doubleValue()) {
            throw ApiException.message(409, "The orders changed since you checked. Please check again.");
        }
        long closed = 0;
        if (!found.isEmpty()) {
            Document set = new Document("status", newStatus);
            if (pay) {
                set.append("advance", "$total").append("balance", 0);
            }
            closed = orders().updateMany(
                    new Document("_id", new Document("$in", found)).append("shop", shop.id())
                            .append("status", new Document("$in", choice.statuses())),
                    List.of(new Document("$set", set))).getModifiedCount();
            activity.add(account, shop.id(), "order", "order.close_old", closed + " orders",
                    "Closed " + closed + " old order" + (closed == 1 ? "" : "s") + " as " + newStatus + " ("
                            + BASIS_NAMES.get(choice.basis()) + " before " + Days.shown(choice.before()) + "; from "
                            + String.join(", ", choice.statuses()) + (pay ? "; balance marked as paid" : "") + ")",
                    List.of());
        }
        usage.count(shop.id(), account, Feature.TOOL_CLOSE_OLD);
        return Map.of("closed", closed);
    }

    private static String text(JsonNode value) {
        return value != null && value.isString() ? value.stringValue() : null;
    }
}
