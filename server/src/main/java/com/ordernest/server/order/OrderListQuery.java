package com.ordernest.server.order;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.BsonRegularExpression;
import org.bson.Document;
import org.bson.types.ObjectId;

import com.mongodb.client.FindIterable;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.Collation;
import com.mongodb.client.model.CollationStrength;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.security.Account;

/**
 * Search, filters and sort from the address, shared by the dashboard list and
 * the Excel export so both always agree.
 */
record OrderListQuery(Document filter, String sortBy, int sortDir, boolean workFirst) {

    private static final Set<String> SORTABLE = Set.of("orderId", "customerName", "item", "phone", "total", "advance",
            "balance", "status", "expectedDeliveryDate", "orderExecutive", "createdAt", "updatedAt");
    private static final Set<String> TEXT = Set.of("orderId", "customerName", "item", "phone", "status", "orderExecutive");
    private static final List<String> SEARCH = List.of("customerName", "orderId", "item", "phone", "notes");
    private static final Set<String> AMOUNTS = Set.of("total", "advance", "balance");
    private static final Set<String> AMOUNT_KEYS = Set.of("totalMin", "totalMax", "advanceMin", "advanceMax",
            "balanceMin", "balanceMax", "hasBalance");
    private static final String[][] TEXT_BOXES = { { "customer", "customerName" }, { "item", "item" },
            { "phone", "phone" }, { "executive", "orderExecutive" }, { "orderId", "orderId" } };

    private record Query(HttpServletRequest request, boolean seesAmounts) {

        // without the right to see amounts, the amount filters are ignored
        String raw(String name) {
            return !seesAmounts && AMOUNT_KEYS.contains(name) ? null : QueryText.of(request, name);
        }

        String text(String name) {
            String value = raw(name);
            String trimmed = value == null ? "" : JsText.trim(value);
            return trimmed.substring(0, Math.min(100, trimmed.length()));
        }

        boolean on(String name) {
            return "1".equals(raw(name));
        }

        // empty means "not used"
        Double number(String name, String problem) {
            String text = text(name);
            if (text.isEmpty()) {
                return null;
            }
            double value = JsValue.number((Object) text);
            if (!Double.isFinite(value)) {
                throw ApiException.message(400, problem);
            }
            return value;
        }

        LocalDate day(String name, String problem) {
            String text = text(name);
            if (text.isEmpty()) {
                return null;
            }
            LocalDate day = Days.loose(text);
            if (day == null) {
                throw ApiException.message(400, problem);
            }
            return day;
        }
    }

    static OrderListQuery of(HttpServletRequest request, Account account, ObjectId shop, LocalDate today) {
        Query query = new Query(request, OrderViews.seesAmounts(account));
        Document filter = new Document("shop", shop);

        // the search is plain text, so special characters are matched literally
        String search = query.text("search");
        if (!search.isEmpty()) {
            BsonRegularExpression pattern = contains(search);
            filter.append("$or", SEARCH.stream().map(field -> new Document(field, pattern)).toList());
        }
        List<Document> conditions = conditions(query, today);
        if (!conditions.isEmpty()) {
            filter.append("$and", conditions);
        }

        String sortBy = query.raw("sortBy");
        boolean workFirst = false;
        if (sortBy == null || !SORTABLE.contains(sortBy) || (!query.seesAmounts() && AMOUNTS.contains(sortBy))) {
            sortBy = "updatedAt"; // latest activity first
            workFirst = true; // ... but the orders still to be done come before the finished ones
        }
        return new OrderListQuery(filter, sortBy, workFirst ? -1 : "asc".equals(query.raw("sortDir")) ? 1 : -1, workFirst);
    }

    /**
     * A page of the orders in the chosen order. When no column was chosen, the open orders (not Delivered,
     * Cancelled or Closed) come first and the finished ones after them; inside each part the latest changed
     * order is first. A finished order never moves back up just because it was changed.
     */
    List<Document> page(MongoCollection<Document> orders, long skip, int limit, Document projection) {
        if (!workFirst) {
            return part(orders, filter, skip, limit, projection);
        }
        Document open = new Document("$and", List.of(filter, new Document("status", new Document("$nin", OrderStatuses.FINISHED))));
        Document done = new Document("$and", List.of(filter, new Document("status", new Document("$in", OrderStatuses.FINISHED))));
        long openCount = orders.countDocuments(open);
        List<Document> page = new ArrayList<>();
        if (skip < openCount) {
            page.addAll(part(orders, open, skip, limit, projection));
        }
        int missing = limit - page.size();
        if (missing > 0) {
            page.addAll(part(orders, done, Math.max(0, skip - openCount), missing, projection));
        }
        return page;
    }

    private List<Document> part(MongoCollection<Document> orders, Document where, long skip, int limit, Document projection) {
        FindIterable<Document> found = sorted(orders.find(where));
        if (projection != null) {
            found.projection(projection);
        }
        return found.skip((int) skip).limit(limit).into(new ArrayList<>());
    }

    // _id as a tie-breaker keeps the order stable when many rows share a value
    FindIterable<Document> sorted(FindIterable<Document> found) {
        found.sort(new Document(sortBy, sortDir).append("_id", sortDir));
        // text columns: ignore capitals and sort numbers inside text by value
        if (TEXT.contains(sortBy)) {
            found.collation(Collation.builder().locale("en").collationStrength(CollationStrength.SECONDARY)
                    .numericOrdering(true).build());
        }
        return found;
    }

    private static BsonRegularExpression contains(String text) {
        return new BsonRegularExpression(SPECIAL.matcher(text).replaceAll("\\\\$0"), "i");
    }

    private static final Pattern SPECIAL = Pattern.compile("[.*+?^${}()|\\[\\]\\\\]");

    private static Document range(Object from, Object to) {
        Document range = new Document();
        if (from != null) {
            range.append("$gte", from);
        }
        if (to != null) {
            range.append("$lte", to);
        }
        return range;
    }

    private static List<Document> conditions(Query query, LocalDate today) {
        List<Document> conditions = new ArrayList<>();

        String statusText = query.text("status");
        if (!statusText.isEmpty()) {
            List<String> wanted = Arrays.stream(statusText.split(",")).map(JsText::trim).filter(s -> !s.isEmpty()).toList();
            if (!OrderStatuses.ALL.containsAll(wanted)) {
                throw ApiException.message(400, "Unknown status in filter.");
            }
            conditions.add(new Document("status", new Document("$in", wanted)));
        }

        for (String name : List.of("total", "advance", "balance")) {
            String problem = name + " amount must be a number.";
            Document range = range(query.number(name + "Min", problem), query.number(name + "Max", problem));
            if (!range.isEmpty()) {
                conditions.add(new Document(name, range));
            }
        }

        // delivery dates are saved as midnight UTC of the chosen day
        LocalDate deliveryFrom = query.day("deliveryFrom", "Delivery date is not valid.");
        LocalDate deliveryTo = query.day("deliveryTo", "Delivery date is not valid.");
        Document delivery = range(deliveryFrom == null ? null : Days.startUtc(deliveryFrom),
                deliveryTo == null ? null : Days.endUtc(deliveryTo));
        if (!delivery.isEmpty()) {
            conditions.add(new Document("expectedDeliveryDate", delivery));
        }

        // created dates are whole days in Indian time
        LocalDate createdFrom = query.day("createdFrom", "Created date is not valid.");
        LocalDate createdTo = query.day("createdTo", "Created date is not valid.");
        Document created = range(createdFrom == null ? null : Days.startIndia(createdFrom),
                createdTo == null ? null : Days.endIndia(createdTo));
        if (!created.isEmpty()) {
            conditions.add(new Document("createdAt", created));
        }

        if (List.of("1", "true").contains(query.text("nameMissing"))) {
            conditions.add(new Document("$or", List.of(
                    new Document("customerName", new Document("$exists", false)),
                    new Document("customerName", null),
                    new Document("customerName", new BsonRegularExpression("^\\s*$")))));
        }

        for (String[] box : TEXT_BOXES) {
            String text = query.text(box[0]);
            if (!text.isEmpty()) {
                conditions.add(new Document(box[1], contains(text)));
            }
        }

        // the running number inside IDs like ORD-20261109-12-3 (the 12)
        Double from = query.number("orderNoFrom", "Order number must be a number.");
        Double to = query.number("orderNoTo", "Order number must be a number.");
        if (from != null || to != null) {
            conditions.add(orderNumber(from, to));
        }

        if (query.on("overdue")) {
            conditions.add(new Document("expectedDeliveryDate", new Document("$lt", Days.startUtc(today)))
                    .append("status", new Document("$nin", OrderStatuses.FINISHED)));
        }
        if (query.on("hasBalance")) {
            conditions.add(new Document("balance", new Document("$gt", 0)));
        }
        if (query.on("noPhone")) {
            conditions.add(new Document("$or", List.of(
                    new Document("phone", new Document("$exists", false)),
                    new Document("phone", ""),
                    new Document("phone", null))));
        }
        return conditions;
    }

    private static Document orderNumber(Double from, Double to) {
        List<Document> checks = new ArrayList<>();
        checks.add(op("$eq", new Document("$size", "$$parts"), 4));
        checks.add(op("$eq", op("$arrayElemAt", "$$parts", 0), "ORD"));
        checks.add(op("$ne", "$$num", null));
        if (from != null) {
            checks.add(op("$gte", "$$num", from));
        }
        if (to != null) {
            checks.add(op("$lte", "$$num", to));
        }
        Document number = new Document("$convert", new Document("input", op("$arrayElemAt", "$$parts", 2))
                .append("to", "int").append("onError", null).append("onNull", null));
        Document inner = new Document("$let", new Document("vars", new Document("num", number))
                .append("in", new Document("$and", checks)));
        return new Document("$expr", new Document("$let",
                new Document("vars", new Document("parts", op("$split", "$orderId", "-"))).append("in", inner)));
    }

    private static Document op(String name, Object first, Object second) {
        return new Document(name, Arrays.asList(first, second));
    }
}
