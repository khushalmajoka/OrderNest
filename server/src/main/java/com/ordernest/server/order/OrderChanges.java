package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.bson.Document;

import com.ordernest.server.activity.ActivityLog.Change;
import com.ordernest.server.common.JsJsonModule;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;

/** What changed between two versions of an order, as readable text for the history. */
final class OrderChanges {

    private OrderChanges() {
    }

    static String money(Object value) {
        double n = JsValue.number(value);
        return "₹" + JsJsonModule.number(Double.isNaN(n) ? 0 : n);
    }

    /** Text without stray spaces, "-" when empty. */
    static String shown(Object value) {
        String text = JsText.trim(JsValue.string(value));
        return text.isEmpty() ? "-" : text;
    }

    private record Field(String key, String label, Function<Object, String> read, Function<String, String> show) {
        Field(String key, String label, Function<Object, String> read) {
            this(key, label, read, Function.identity());
        }
    }

    private static final Function<Object, String> TEXT = v -> JsText.trim(JsValue.string(v));

    private static final List<Field> FIELDS = List.of(
            new Field("customerName", "Customer", TEXT),
            new Field("phone", "Phone", TEXT),
            new Field("address", "Address", TEXT),
            new Field("item", "Product", TEXT),
            new Field("lines", "Quantity", v -> lines(v).stream().map(l -> {
                String unit = l.get("unit") instanceof String text && !text.equals("piece") ? text : "";
                return JsText.trim(JsValue.string(l.get("quantity")) + " " + unit);
            }).collect(Collectors.joining(", "))),
            new Field("lines", "Product note", v -> lines(v).stream().map(l -> TEXT.apply(l.get("note")))
                    .filter(note -> !note.isEmpty()).collect(Collectors.joining(", "))),
            new Field("total", "Total", OrderChanges::amount, v -> "₹" + v),
            new Field("advance", "Advance", OrderChanges::amount, v -> "₹" + v),
            new Field("status", "Status", JsValue::string),
            new Field("orderExecutive", "Executive", TEXT),
            new Field("notes", "Notes", TEXT),
            new Field("expectedDeliveryDate", "Delivery date",
                    v -> v instanceof Date date ? Days.utcDay(date.toInstant()).toString() : "",
                    v -> v.isEmpty() ? "" : Days.shown(java.time.LocalDate.parse(v))));

    private static String amount(Object value) {
        double n = JsValue.number(value);
        return JsJsonModule.number(Double.isNaN(n) ? 0 : n);
    }

    private static List<Document> lines(Object value) {
        return value instanceof List<?> list
                ? list.stream().filter(Document.class::isInstance).map(Document.class::cast).toList()
                : List.of();
    }

    static List<Change> between(Document before, Document after) {
        List<Change> changes = new ArrayList<>();
        for (Field field : FIELDS) {
            String from = field.read().apply(before.get(field.key()));
            String to = field.read().apply(after.get(field.key()));
            if (!from.equals(to)) {
                changes.add(new Change(field.label(), orEmpty(field.show().apply(from)), orEmpty(field.show().apply(to))));
            }
        }
        return changes;
    }

    private static String orEmpty(String text) {
        return text.isEmpty() ? "(empty)" : text;
    }
}
