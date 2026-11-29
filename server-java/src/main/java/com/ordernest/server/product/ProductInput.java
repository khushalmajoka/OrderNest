package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.bson.Document;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsJsonModule;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/** Checks and cleans what is sent for a product; the same rules as the Node server. */
final class ProductInput {

    static final List<String> PRICE_UNITS = List.of("piece", "kg", "g", "sq ft", "sq inch", "sq m", "metre", "foot",
            "dozen", "set", "box");
    private static final List<String> WEIGHT_UNITS = List.of("kg", "g");
    private static final List<String> DIM_UNITS = List.of("cm", "inch", "ft");
    private static final double MAX_NUMBER = 1_000_000;

    private ProductInput() {
    }

    /** @param price null when there is none */
    record Values(String name, Document size, String sizeLabel, Number price, String priceUnit, String notes,
            String nameKey) {
    }

    /** What is wrong, as the message the screen shows. */
    static class Wrong extends ApiException {
        private final String text;

        Wrong(String text) {
            super(400, java.util.Map.of("message", text));
            this.text = text;
        }

        String text() {
            return text;
        }
    }

    static String text(String value, int max) {
        String clean = JsText.collapse(value);
        return clean.substring(0, Math.min(max, clean.length()));
    }

    static Values check(JsonNode input) {
        return check(input, null);
    }

    /** @param existing the size being edited: what is not sent stays as it is */
    static Values check(JsonNode input, Document existing) {
        String name = text(has(input, "name") ? JsValue.string(input.get("name"))
                : existing == null ? "" : JsValue.string(existing.get("name")), 100);
        if (name.isEmpty()) {
            throw new Wrong("Please enter the product name.");
        }

        // ---- size ----
        JsonNode sizeIn = has(input, "size") ? input.get("size")
                : existing != null && existing.get("size") instanceof Document saved ? node(saved)
                : JsonNodeFactory.instance.objectNode();
        String sentKind = textOf(sizeIn.get("kind"));
        String kind = sentKind != null && List.of("none", "weight", "dimensions", "text").contains(sentKind) ? sentKind : "none";
        Document size = new Document("kind", "none");
        String sizeLabel = "";
        if (kind.equals("weight")) {
            Double weight = positive(sizeIn.get("weight"));
            if (weight == null) {
                throw new Wrong("Please enter the weight as a number above 0.");
            }
            String sent = textOf(sizeIn.get("weightUnit"));
            String unit = sent != null && WEIGHT_UNITS.contains(sent) ? sent : "kg";
            size = new Document("kind", kind).append("weight", JsValue.stored(weight)).append("weightUnit", unit);
            sizeLabel = JsJsonModule.number(weight) + " " + unit;
        } else if (kind.equals("dimensions")) {
            Double typedLength = positive(sizeIn.get("length"));
            Double typedBreadth = positive(sizeIn.get("breadth"));
            boolean both = typedLength != null && typedBreadth != null;
            // 8 x 10 and 10 x 8 are the same size: always kept with the smaller number first
            Double length = both ? Double.valueOf(Math.min(typedLength, typedBreadth)) : typedLength;
            Double breadth = both ? Double.valueOf(Math.max(typedLength, typedBreadth)) : typedBreadth;
            JsonNode sentHeight = sizeIn.get("height");
            Double height = positive(sentHeight);
            if (length == null || breadth == null) {
                throw new Wrong("Please enter the length and the breadth as numbers above 0.");
            }
            if (sentHeight != null && !sentHeight.isNull() && !"".equals(textOf(sentHeight)) && height == null) {
                throw new Wrong("The height must be a number above 0 (or leave it empty).");
            }
            String sent = textOf(sizeIn.get("dimUnit"));
            String unit = sent != null && DIM_UNITS.contains(sent) ? sent : "inch";
            size = new Document("kind", kind).append("length", JsValue.stored(length)).append("breadth", JsValue.stored(breadth));
            List<String> sides = new ArrayList<>(List.of(JsJsonModule.number(length), JsJsonModule.number(breadth)));
            if (height != null) {
                size.append("height", JsValue.stored(height));
                sides.add(JsJsonModule.number(height));
            }
            size.append("dimUnit", unit);
            sizeLabel = String.join(" x ", sides) + " " + unit;
        } else if (kind.equals("text")) {
            String label = text(JsValue.string(sizeIn.get("text")), 60);
            if (label.isEmpty()) {
                throw new Wrong("Please write the size, or choose No size.");
            }
            size = new Document("kind", kind).append("text", label);
            sizeLabel = label;
        }

        // ---- price ----
        Number price = null;
        double typed = Double.NaN;
        boolean given = false;
        if (input.has("price")) {
            JsonNode sent = input.get("price");
            if (!sent.isNull() && !"".equals(textOf(sent))) {
                given = true;
                typed = JsValue.number(sent);
            }
        } else if (existing != null && existing.containsKey("price")) {
            Object saved = existing.get("price");
            if (saved != null && !"".equals(saved)) {
                given = true;
                typed = JsValue.number(saved);
            }
        }
        if (given) {
            if (!Double.isFinite(typed) || typed < 0 || typed > MAX_NUMBER) {
                throw new Wrong("The price must be a number, 0 or more.");
            }
            price = JsValue.stored(Math.round(typed * 100) / 100.0);
        }
        String priceUnit = input.has("priceUnit") ? textOf(input.get("priceUnit"))
                : existing != null && existing.get("priceUnit") instanceof String saved && !saved.isEmpty() ? saved : "piece";
        if (priceUnit == null || !PRICE_UNITS.contains(priceUnit)) {
            throw new Wrong("Please choose what the price is for (per piece, per kg, ...).");
        }

        String notes = text(input.has("notes") ? JsValue.string(input.get("notes"))
                : existing == null ? "" : JsValue.string(existing.get("notes")), 300);

        return new Values(name, size, sizeLabel, price, priceUnit, notes,
                name.toLowerCase(Locale.ROOT) + "|" + sizeLabel.toLowerCase(Locale.ROOT));
    }

    // a positive number with at most 3 decimals, or null
    private static Double positive(JsonNode value) {
        if (value == null || value.isNull() || "".equals(textOf(value))) {
            return null;
        }
        double n = JsValue.number(value);
        if (!Double.isFinite(n) || n <= 0 || n > MAX_NUMBER) {
            return null;
        }
        double rounded = Math.round(n * 1000) / 1000.0;
        return rounded == 0 ? null : rounded;
    }

    static boolean has(JsonNode input, String name) {
        JsonNode value = input.get(name);
        return value != null && !value.isNull();
    }

    static String textOf(JsonNode value) {
        return value != null && value.isString() ? value.stringValue() : null;
    }

    /** A stored size, as if it had been sent. */
    static ObjectNode node(Document saved) {
        ObjectNode node = JsonNodeFactory.instance.objectNode();
        saved.forEach((key, value) -> {
            switch (value) {
                case Integer number -> node.put(key, number);
                case Long number -> node.put(key, number);
                case Number number -> node.put(key, number.doubleValue());
                case String text -> node.put(key, text);
                case Boolean yes -> node.put(key, yes);
                case null -> node.putNull(key);
                default -> node.put(key, value.toString());
            }
        });
        return node;
    }
}
