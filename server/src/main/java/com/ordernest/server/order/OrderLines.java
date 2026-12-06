package com.ordernest.server.order;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;

import tools.jackson.databind.JsonNode;

/**
 * The products on an order. The name and size are copied from the product when
 * the order is saved, so changing a product later never changes an old order.
 */
@Component
class OrderLines {

    private static final int MAX_LINES = 20;
    private static final int MAX_QUANTITY = 1_000_000;
    private static final int MAX_NOTE = 40;

    record Checked(String error, List<Document> lines) {
        static Checked wrong(String error) {
            return new Checked(error, null);
        }
    }

    private final MongoTemplate mongo;

    OrderLines(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    /**
     * @param seesAmounts false: the price comes from the product or the old line, never from the screen
     * @param existing    the lines the order has now (editing)
     */
    Checked check(JsonNode raw, ObjectId shop, boolean seesAmounts, Object existing) {
        if (!raw.isArray()) {
            return Checked.wrong("The products must be a list.");
        }
        if (raw.size() > MAX_LINES) {
            return Checked.wrong("An order can have up to " + MAX_LINES + " products.");
        }
        if (raw.isEmpty()) {
            return new Checked(null, new ArrayList<>());
        }
        List<ObjectId> ids = new ArrayList<>();
        for (JsonNode line : raw) {
            JsonNode product = line.get("product");
            if (product == null || !product.isString() || !Ids.valid(product.stringValue())) {
                return Checked.wrong("Please choose a product from the list.");
            }
            ids.add(new ObjectId(product.stringValue()));
        }
        Map<String, Document> byId = new HashMap<>();
        mongo.getCollection("products").find(new Document("_id", new Document("$in", ids)).append("shop", shop))
                .forEach(p -> byId.put(p.getObjectId("_id").toHexString(), p));
        Map<String, Document> had = new HashMap<>();
        if (existing instanceof List<?> list) {
            list.stream().filter(Document.class::isInstance).map(Document.class::cast)
                    .forEach(l -> had.put(String.valueOf(l.get("product")), l));
        }

        List<Document> lines = new ArrayList<>();
        for (JsonNode line : raw) {
            String id = line.get("product").stringValue();
            Document product = byId.get(id);
            if (product == null) {
                return Checked.wrong("That product was not found in your shop.");
            }
            // an archived product cannot be newly added (an order that already has it keeps it)
            if (Boolean.FALSE.equals(product.get("active")) && !had.containsKey(id)) {
                return Checked.wrong("\"" + JsValue.string(product.get("name")) + "\" is archived. Choose another product.");
            }
            double quantity = JsValue.number(line.get("quantity"));
            if (!Double.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) {
                return Checked.wrong("Quantity must be more than 0.");
            }
            if (Math.round(quantity * 1000) / 1000.0 != quantity) {
                return Checked.wrong("Quantity can have up to 3 decimal places.");
            }

            boolean priced = false;
            Object unitPrice = null;
            if (seesAmounts) {
                JsonNode sent = line.get("unitPrice");
                if (sent != null && !sent.isNull() && !(sent.isString() && sent.stringValue().isEmpty())) {
                    double price = JsValue.number(sent);
                    if (!Double.isFinite(price) || price < 0) {
                        return Checked.wrong("Price must be a number, not below 0.");
                    }
                    priced = true;
                    unitPrice = JsValue.stored(price);
                }
            } else {
                Document old = had.get(id);
                if (old != null && old.get("unitPrice") != null) {
                    priced = true;
                    unitPrice = old.get("unitPrice");
                } else if (product.containsKey("price")) {
                    priced = true;
                    unitPrice = product.get("price");
                }
            }

            JsonNode sentNote = line.get("note");
            String note = JsText.collapse(JsValue.string(sentNote));
            if (note.length() > MAX_NOTE) {
                return Checked.wrong("The note is too long (" + MAX_NOTE + " letters at most).");
            }
            if (sentNote != null && (sentNote.isObject() || sentNote.isArray())) {
                return Checked.wrong("The note must be text.");
            }

            Document saved = new Document("product", product.getObjectId("_id"))
                    .append("name", product.get("name"))
                    .append("sizeLabel", text(product.get("sizeLabel"), ""))
                    .append("unit", text(product.get("priceUnit"), "piece"))
                    .append("quantity", JsValue.stored(quantity));
            // the code is copied too: changing it later never changes an old order
            Document old = had.get(id);
            Object code = old != null && old.get("sku") instanceof String kept && !kept.isEmpty() ? kept : product.get("sku");
            if (code instanceof String text && !text.isEmpty()) {
                saved.append("sku", text);
            }
            if (priced) {
                saved.append("unitPrice", unitPrice);
            }
            if (!note.isEmpty()) {
                saved.append("note", note);
            }
            lines.add(saved);
        }
        return new Checked(null, lines);
    }

    private static String text(Object value, String fallback) {
        return value instanceof String text && !text.isEmpty() ? text : fallback;
    }

    /** The Product text of an order with products: "Chocolate Cake (1 kg), Greeting Card". */
    static String itemText(List<Document> lines) {
        String text = lines.stream().map(l -> {
            String size = JsValue.string(l.get("sizeLabel"));
            String name = JsValue.string(l.get("name"));
            return size.isEmpty() ? name : name + " (" + size + ")";
        }).collect(Collectors.joining(", "));
        return text.length() > 200 ? text.substring(0, 197) + "..." : text;
    }
}
