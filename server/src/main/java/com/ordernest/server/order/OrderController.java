package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.mongodb.client.model.FindOneAndUpdateOptions;
import com.mongodb.client.model.ReturnDocument;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import com.ordernest.server.common.BusinessDay;
import org.springframework.web.bind.annotation.GetMapping;
import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.activity.ActivityLog.Change;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/** Creating, changing, uploading and deleting orders. */
@RestController
@RequestMapping("/api/orders")
class OrderController {

    private static final String COLLECTION = "orders";
    private static final int MAX_BULK = 200;
    private static final int MAX_BULK_ROWS = 2000;
    private static final String CLOSED_ONLY_ADMIN = "Only the admin can use the status Closed (old).";

    private final MongoTemplate mongo;
    private final OrderLines orderLines;
    private final OrderNumbers numbers;
    private final BusinessDay day;
    private final OwnNames ownNames;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    OrderController(MongoTemplate mongo, OrderLines orderLines, OrderNumbers numbers, BusinessDay day, OwnNames ownNames, ActivityLog activity,
            UsageRecorder usage) {
        this.mongo = mongo;
        this.ownNames = ownNames;
        this.orderLines = orderLines;
        this.numbers = numbers;
        this.day = day;
        this.activity = activity;
        this.usage = usage;
    }

    /** The names to refuse: none when the person has confirmed that the customer really has such a name. */
    private java.util.Set<String> ownNamesToCheck(JsonNode body, CurrentShop shop) {
        boolean confirmed = body != null && body.has("confirmOwnName") && body.get("confirmOwnName").asBoolean(false);
        return confirmed ? java.util.Set.of() : ownNames.of(shop);
    }

    /** A 400; for an own name it carries a code, so the web app can ask "save it anyway?". */
    private static ApiException refused(String text) {
        if (OwnNames.MESSAGE.equals(text)) {
            return new ApiException(400, Map.of("message", text, "code", OwnNames.CODE));
        }
        return ApiException.message(400, text);
    }

    @NeedsShop
    @Needs(Permission.CREATE_ORDERS)
    @PostMapping("/create")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> create(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        OrderInput.Checked checked = OrderInput.check(body, true, null, null, false, ownNamesToCheck(body, shop));
        if (checked.error() != null) {
            throw refused(checked.error());
        }
        refuseClosedOld(account, body);
        // products picked from the shop's list (optional)
        List<Document> lines = null;
        if (body.has("lines")) {
            OrderLines.Checked picked = orderLines.check(body.get("lines"), shop.id(), OrderViews.seesAmounts(account), null);
            if (picked.error() != null) {
                throw ApiException.message(400, picked.error());
            }
            if (!picked.lines().isEmpty()) {
                lines = picked.lines();
            }
        }

        requireAllowedStatus(body.get("status"));
        // a number from a paper slip, and for an older one the day it was taken
        Long typed = typedNumber(body.get("orderNumber"));
        LocalDate taken = typed == null ? null : takenOn(body.get("orderDate"));
        if (typed != null) {
            String holder = numbers.holder(shop.id(), List.of(typed));
            if (holder != null) {
                throw ApiException.message(409, "Order number " + typed + " is already used by " + holder + ".");
            }
        }

        if (typed != null) {
            long usual = numbers.next(shop.id());
            if (typed > usual) {
                numbers.watchFrom(shop.id(), usual); // the numbers jumped over are asked about later
            }
        }

        Document order = null;
        for (int attempt = 0; attempt < 5 && order == null; attempt++) {
            String orderId = typed == null ? numbers.reserve(shop.id(), 1).getFirst()
                    : numbers.claim(shop.id(), typed,
                            taken == null ? day.today() : taken.format(DateTimeFormatter.BASIC_ISO_DATE));
            // shop and user always come from the login, never from the screen
            Document made = new Document("_id", new ObjectId()).append("orderId", orderId)
                    .append("shop", shop.id()).append("userId", account.id());
            if (lines != null) {
                made.append("item", OrderLines.itemText(lines));
            } else {
                copyText(body, made, "item");
            }
            copyText(body, made, "customerName");
            copyText(body, made, "phone");
            copyText(body, made, "address");
            amounts(made, checked);
            made.append("status", body.has("status") ? body.get("status").stringValue() : OrderStatuses.RECEIVED);
            copyText(body, made, "orderExecutive");
            copyText(body, made, "notes");
            if (lines != null) {
                made.append("lines", lines);
            }
            Date now = new Date();
            stamp(made, now);
            if (taken != null) {
                // made to look entered on that day, so reports count it there
                made.put("createdAt", Date.from(taken.atTime(LocalTime.now(day.zone())).atZone(day.zone()).toInstant()));
            }
            try {
                order = mongo.insert(made, COLLECTION);
            } catch (DuplicateKeyException e) {
                if (!String.valueOf(e.getMessage()).contains("orderId")) {
                    throw e;
                }
                // lost a race for this exact number: take the next one
            }
        }
        if (order == null) {
            throw new IllegalStateException("Could not allocate a unique order ID");
        }

        String number = order.getString("orderId");
        record(account, shop, "order.create", number, "Created order " + number + " for "
                + OrderChanges.shown(order.get("customerName")) + " (" + OrderChanges.money(order.get("total")) + ")", List.of());
        usage.count(shop.id(), account, Feature.ORDER_CREATE);

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("message", "Order created");
        answer.put("order", OrderViews.forAccount(account, order));
        return answer;
    }

    @NeedsShop
    @Needs(Permission.CREATE_ORDERS)
    @GetMapping("/next-number")
    Map<String, Object> nextNumber(CurrentShop shop) {
        return Map.of("next", numbers.next(shop.id()));
    }

    @NeedsShop
    @AdminOnly
    @PutMapping("/next-number")
    Map<String, Object> setNextNumber(Account account, CurrentShop shop, HttpServletRequest request) {
        Long next = typedNumber(RequestBodies.of(request).get("next"));
        if (next == null) {
            throw ApiException.message(400, "Please enter the next order number.");
        }
        String holder = numbers.holder(shop.id(), List.of(next));
        if (holder != null) {
            throw ApiException.message(409, "Order number " + next + " is already used by " + holder + ".");
        }
        long before = numbers.next(shop.id());
        numbers.continueFrom(shop.id(), next);
        if (next > before) {
            numbers.watchFrom(shop.id(), before);
        }
        record(account, shop, "order.number", "", "Set the next order number to " + next + " (it was " + before + ")", List.of());
        return Map.of("next", next);
    }

    @NeedsShop
    @Needs(Permission.CREATE_ORDERS)
    @GetMapping("/missing-numbers")
    OrderNumbers.Missing missingNumbers(CurrentShop shop) {
        return numbers.missing(shop.id());
    }

    /** "from": look from this number. "unused": this one was never used. "all": stop asking about these. */
    @NeedsShop
    @AdminOnly
    @PutMapping("/missing-numbers")
    OrderNumbers.Missing setMissingNumbers(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Long from = typedNumber(body.get("from"));
        Long unused = typedNumber(body.get("unused"));
        if (from != null) {
            numbers.lookFrom(shop.id(), from);
            record(account, shop, "order.number", "", "Looks for missing order numbers from " + from, List.of());
        } else if (unused != null) {
            numbers.unused(shop.id(), unused);
            record(account, shop, "order.number", "", "Marked order number " + unused + " as not used", List.of());
        } else if (body.has("all") && body.get("all").asBoolean(false)) {
            long next = numbers.next(shop.id());
            numbers.lookFrom(shop.id(), next);
            record(account, shop, "order.number", "", "Stopped asking about the missing numbers before " + next, List.of());
        } else {
            throw ApiException.message(400, "Please send a number.");
        }
        return numbers.missing(shop.id());
    }

    /** null when none was sent; a whole number from 1 to 9999999 otherwise. */
    private static Long typedNumber(JsonNode sent) {
        if (sent == null || sent.isNull()) {
            return null;
        }
        String text = sent.isString() || sent.isNumber() ? JsText.trim(JsValue.string(sent)) : "";
        if (text.isEmpty()) {
            return null;
        }
        if (!text.matches("[1-9][0-9]{0,6}")) {
            throw ApiException.message(400, "The order number must be a whole number from 1 to 9999999.");
        }
        return Long.valueOf(text);
    }

    /** The day an older order was taken, "2026-12-05"; null means today. */
    private LocalDate takenOn(JsonNode sent) {
        if (sent == null || sent.isNull() || (sent.isString() && sent.stringValue().isEmpty())) {
            return null;
        }
        LocalDate date;
        try {
            date = LocalDate.parse(sent.isString() ? sent.stringValue() : "");
        } catch (DateTimeParseException e) {
            throw ApiException.message(400, "The order date is not a valid date.");
        }
        LocalDate today = LocalDate.now(day.zone());
        if (date.isAfter(today) || date.getYear() < 2000) {
            throw ApiException.message(400, "The order date cannot be in the future.");
        }
        return date.equals(today) ? null : date;
    }

    @NeedsShop
    @Needs(Permission.EDIT_ORDERS)
    @PutMapping("/{id}")
    Map<String, Object> update(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Document mine = new Document("_id", Ids.parse(id)).append("shop", shop.id());
        // the order as it was, to tell what this edit changed
        Document before = mongo.getCollection(COLLECTION).find(mine).first();

        // someone who may not see the amounts cannot change them either
        JsonNode input = body;
        if (!OrderViews.seesAmounts(account) && before != null) {
            ObjectNode kept = body.isObject() ? ((ObjectNode) body).deepCopy() : JsonNodeFactory.instance.objectNode();
            keepAmount(kept, before, "total");
            keepAmount(kept, before, "advance");
            input = kept;
        }
        OrderInput.Checked checked = OrderInput.check(input, true,
                before == null ? null : JsValue.string(before.get("orderExecutive")),
                before == null ? null : JsValue.string(before.get("customerName")), false, ownNamesToCheck(body, shop));
        if (checked.error() != null) {
            throw refused(checked.error());
        }
        // only the admin can SET Closed (old); an order that has it stays editable
        if (before == null || !OrderStatuses.CLOSED_OLD.equals(before.get("status"))) {
            refuseClosedOld(account, body);
        }
        // products: not sent = stay as they are; a list (even empty) replaces them
        List<Document> lines = null;
        if (body.has("lines")) {
            OrderLines.Checked picked = orderLines.check(body.get("lines"), shop.id(), OrderViews.seesAmounts(account),
                    before == null ? null : before.get("lines"));
            if (picked.error() != null) {
                throw ApiException.message(400, picked.error());
            }
            lines = picked.lines();
        }
        requireAllowedStatus(body.get("status"));

        Document set = new Document();
        copyText(body, set, "customerName");
        if (lines != null && !lines.isEmpty()) {
            set.append("item", OrderLines.itemText(lines));
        } else {
            copyText(body, set, "item");
        }
        copyText(body, set, "phone");
        copyText(body, set, "address");
        amounts(set, checked);
        copyText(body, set, "status");
        copyText(body, set, "orderExecutive");
        copyText(body, set, "notes");
        if (lines != null) {
            set.append("lines", lines);
        }
        set.append("updatedAt", new Date());
        Document change = new Document("$set", set);
        // an empty delivery date sent on purpose means "remove it"
        if (checked.clearDate()) {
            change.append("$unset", new Document("expectedDeliveryDate", 1));
        }

        Document stored = mongo.getCollection(COLLECTION).findOneAndUpdate(mine, change,
                new FindOneAndUpdateOptions().returnDocument(ReturnDocument.AFTER));
        if (stored == null) {
            throw ApiException.message(404, "Order not found");
        }
        Document order = OrderViews.withDefaults(stored);

        List<Change> changes = before == null ? List.of() : OrderChanges.between(before, order);
        // count what was used: a status change and/or other details
        if (changes.stream().anyMatch(c -> c.field().equals("Status"))) {
            usage.count(shop.id(), account, Feature.ORDER_STATUS);
        }
        if (changes.stream().anyMatch(c -> !c.field().equals("Status"))) {
            usage.count(shop.id(), account, Feature.ORDER_EDIT);
        }
        if (!changes.isEmpty()) {
            String number = JsValue.string(order.get("orderId"));
            record(account, shop, "order.update", number,
                    "Edited order " + number + " (" + OrderChanges.shown(order.get("customerName")) + ")", changes);
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("message", "Order updated");
        answer.put("order", OrderViews.forAccount(account, order));
        return answer;
    }

    // Changes only the status of the chosen orders (also "Next step" for one)
    @NeedsShop
    @Needs(Permission.EDIT_ORDERS)
    @PostMapping("/bulk-status")
    Map<String, Object> bulkStatus(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        List<ObjectId> ids = chosen(body.get("ids"), "You can change up to " + MAX_BULK + " orders at once.");
        JsonNode wanted = body.get("status");
        if (wanted == null || !wanted.isString() || !OrderStatuses.ALL.contains(wanted.stringValue())) {
            throw ApiException.message(400, "Please choose a valid status.");
        }
        String status = wanted.stringValue();
        refuseClosedOld(account, body);

        List<Document> found = mongo.getCollection(COLLECTION)
                .find(new Document("_id", new Document("$in", ids)).append("shop", shop.id())).into(new ArrayList<>());
        List<Document> toChange = found.stream().filter(o -> !status.equals(o.get("status"))).toList();
        Map<String, Object> answer = new LinkedHashMap<>();
        if (toChange.isEmpty()) {
            answer.put("changed", 0);
            answer.put("orders", List.of());
            return answer;
        }
        Date now = new Date();
        mongo.getCollection(COLLECTION).updateMany(
                new Document("_id", new Document("$in", toChange.stream().map(o -> o.get("_id")).toList()))
                        .append("shop", shop.id()),
                new Document("$set", new Document("status", status).append("updatedAt", new Date())));

        List<Document> orders = toChange.stream().map(o -> {
            Document order = new Document(OrderViews.forAccount(account, o));
            order.put("status", status);
            order.put("updatedAt", now);
            if (o.containsKey("status")) {
                order.put("previousStatus", o.get("status"));
            }
            return order;
        }).toList();

        if (orders.size() == 1) {
            Document order = orders.getFirst();
            String number = JsValue.string(order.get("orderId"));
            record(account, shop, "order.update", number,
                    "Edited order " + number + " (" + OrderChanges.shown(order.get("customerName")) + ")",
                    List.of(new Change("Status", JsValue.string(order.get("previousStatus")), status)));
        } else {
            String from = orders.stream().map(o -> o.get("previousStatus")).distinct().map(JsValue::string)
                    .collect(Collectors.joining(", "));
            record(account, shop, "order.bulk_status", orders.size() + " orders",
                    "Changed the status of " + orders.size() + " orders to " + status + " (from " + from + ")", List.of());
        }
        usage.count(shop.id(), account, orders.size() == 1 ? Feature.ORDER_STATUS : Feature.ORDERS_BULK_STATUS);

        answer.put("changed", orders.size());
        answer.put("orders", orders);
        return answer;
    }

    @NeedsShop
    @Needs(Permission.DELETE_ORDERS)
    @DeleteMapping("/{id}")
    Map<String, Object> delete(Account account, CurrentShop shop, @PathVariable String id) {
        Document deleted = mongo.getCollection(COLLECTION)
                .findOneAndDelete(new Document("_id", Ids.parse(id)).append("shop", shop.id()));
        if (deleted == null) {
            throw ApiException.message(404, "Order not found");
        }
        String number = JsValue.string(deleted.get("orderId"));
        record(account, shop, "order.delete", number, "Deleted order " + number + " ("
                + OrderChanges.shown(deleted.get("customerName")) + ", " + OrderChanges.shown(deleted.get("item")) + ", "
                + OrderChanges.money(deleted.get("total")) + ")", List.of());
        usage.count(shop.id(), account, Feature.ORDER_DELETE);
        return Map.of("message", "Order deleted successfully");
    }

    private record Row(JsonNode sent, ObjectNode input, String orderId, OrderInput.Checked checked) {
    }

    // Excel upload: admin only. Everything is checked first; one bad row stops it all.
    @NeedsShop
    @AdminOnly
    @PostMapping("/bulk-upload")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> upload(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode sent = RequestBodies.of(request).get("orders");
        if (sent == null || !sent.isArray() || sent.isEmpty()) {
            throw ApiException.message(400, "No orders to upload.");
        }
        if (sent.size() > MAX_BULK_ROWS) {
            throw ApiException.message(400, "Please upload at most " + MAX_BULK_ROWS + " orders at a time.");
        }

        // typed IDs are tidied (no spaces, capitals) so tracking and duplicate checks work
        List<ObjectNode> inputs = new ArrayList<>();
        List<String> typedIds = new ArrayList<>();
        for (JsonNode row : sent) {
            ObjectNode input = row.isObject() ? ((ObjectNode) row).deepCopy() : JsonNodeFactory.instance.objectNode();
            String typed = JsText.trim(JsValue.string(input.get("orderId"))).toUpperCase(java.util.Locale.ROOT);
            JsonNode address = input.get("address");
            if (address != null && !address.isNull()) {
                input.put("address", JsValue.string(address)); // Excel can hand over numbers
            } else {
                input.remove("address");
            }
            inputs.add(input);
            typedIds.add(typed.isEmpty() ? null : typed);
        }

        java.util.Set<Object> existing = mongo.getCollection(COLLECTION)
                .find(new Document("shop", shop.id())
                        .append("orderId", new Document("$in", typedIds.stream().filter(java.util.Objects::nonNull).toList())))
                .projection(new Document("orderId", 1)).into(new ArrayList<>()).stream()
                .map(o -> o.get("orderId")).collect(Collectors.toSet());

        java.util.Set<String> ownNamesOfShop = ownNames.of(shop);
        List<String> errors = new ArrayList<>();
        java.util.Set<String> seen = new LinkedHashSet<>();
        List<Row> rows = new ArrayList<>();
        int namesCleared = 0;
        for (int i = 0; i < inputs.size(); i++) {
            int number = i + 2; // the header row is row 1
            ObjectNode input = inputs.get(i);
            if (!JsValue.truthy(input.get("item"))) {
                errors.add("Row " + number + ": item is missing.");
            }
            // an empty total is saved as 0; a name that is not a real name is saved empty
            OrderInput.Checked checked = OrderInput.check(input, false, null, null, true, ownNamesOfShop);
            if (checked.error() != null) {
                errors.add("Row " + number + ": " + checked.error());
            }
            if (checked.nameCleared()) {
                namesCleared++;
            }
            String orderId = typedIds.get(i);
            if (orderId != null) {
                if (existing.contains(orderId)) {
                    errors.add("Row " + number + ": orderId \"" + orderId + "\" already exists in DB.");
                }
                if (!seen.add(orderId)) {
                    errors.add("Row " + number + ": Duplicate orderId \"" + orderId + "\" found in Excel.");
                }
            }
            rows.add(new Row(sent.get(i), input, orderId, checked));
        }
        if (!errors.isEmpty()) {
            Map<String, Object> answer = new LinkedHashMap<>();
            answer.put("message", "Validation failed");
            answer.put("errors", errors.subList(0, Math.min(20, errors.size())));
            answer.put("totalErrors", errors.size());
            throw new ApiException(400, answer);
        }

        // one block of numbers for every row without its own ID
        int missing = (int) rows.stream().filter(r -> r.orderId() == null).count();
        List<String> generated = missing > 0 ? numbers.reserve(shop.id(), missing) : List.of();
        int next = 0;

        Date now = new Date();
        List<Document> made = new ArrayList<>();
        for (Row row : rows) {
            ObjectNode input = row.input();
            Document order = new Document("_id", new ObjectId())
                    .append("orderId", row.orderId() != null ? row.orderId() : generated.get(next++))
                    .append("shop", shop.id())
                    .append("userId", account.id());
            copyText(input, order, "item");
            copyText(input, order, "customerName");
            copyText(input, order, "phone");
            copyText(input, order, "address");
            amounts(order, row.checked());
            order.append("status", JsValue.truthy(input.get("status")) ? input.get("status").stringValue() : OrderStatuses.RECEIVED);
            copyText(input, order, "orderExecutive");
            stamp(order, now);
            made.add(order);
        }
        mongo.insert(made, COLLECTION);

        record(account, shop, "order.bulk_upload", made.size() + " orders",
                "Uploaded " + made.size() + " orders from Excel", List.of());
        usage.count(shop.id(), account, Feature.ORDERS_BULK_UPLOAD);

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("message", made.size() + " orders uploaded successfully.");
        answer.put("insertedOrders", made);
        answer.put("namesCleared", namesCleared);
        return answer;
    }

    /** The list of order ids a person ticked. */
    static List<ObjectId> chosen(JsonNode ids, String tooMany) {
        boolean ok = ids != null && ids.isArray() && !ids.isEmpty();
        if (ok) {
            for (JsonNode id : ids) {
                ok &= id.isString() && Ids.valid(id.stringValue());
            }
        }
        if (!ok) {
            throw ApiException.message(400, "Please choose the orders first.");
        }
        if (ids.size() > MAX_BULK) {
            throw ApiException.message(400, tooMany);
        }
        LinkedHashSet<ObjectId> different = new LinkedHashSet<>();
        ids.forEach(id -> different.add(new ObjectId(id.stringValue())));
        return List.copyOf(different);
    }

    private static void refuseClosedOld(Account account, JsonNode body) {
        JsonNode status = body.get("status");
        if (status != null && status.isString() && OrderStatuses.CLOSED_OLD.equals(status.stringValue()) && !account.isAdmin()) {
            throw ApiException.message(403, CLOSED_ONLY_ADMIN);
        }
    }

    // an empty status passes the field checks, but an order cannot be saved with one
    private static void requireAllowedStatus(JsonNode status) {
        if (status != null && status.isString() && status.stringValue().isEmpty()) {
            throw ApiException.failure(400, "`` is not a valid enum value for path `status`.");
        }
    }

    // Saved as text; "null" stays empty and a field that was not sent is left alone
    private static void copyText(JsonNode from, Document to, String name) {
        JsonNode value = from.get(name);
        if (value != null) {
            to.append(name, value.isNull() ? null : JsValue.string(value));
        }
    }

    private static void keepAmount(ObjectNode input, Document before, String name) {
        if (before.get(name) instanceof Number number) {
            input.put(name, number.doubleValue());
        } else {
            input.remove(name);
        }
    }

    private static void amounts(Document order, OrderInput.Checked checked) {
        if (checked.customerName() != null) {
            order.put("customerName", checked.customerName());
        }
        order.append("total", JsValue.stored(checked.total()))
                .append("advance", JsValue.stored(checked.advance()))
                .append("balance", JsValue.stored(checked.balance()));
        if (checked.date() != null) {
            order.append("expectedDeliveryDate", checked.date());
        }
    }

    private static void stamp(Document order, Date now) {
        order.append("createdAt", now).append("updatedAt", now).append("__v", 0);
    }

    private void record(Account account, CurrentShop shop, String action, String target, String summary, List<Change> changes) {
        activity.add(account, shop.id(), "order", action, target, summary, changes);
    }
}
