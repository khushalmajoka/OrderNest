package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import com.ordernest.server.common.JsJsonModule;

/**
 * The SKU code of a size of a product: one code for one item, unique in the shop (archived items keep
 * theirs). A code is made from the name and the size ("FRA-6X8") when the size is made, and can be changed
 * by people who manage products. Sizes made before codes existed get theirs once, oldest first.
 * One change at a time per shop, so two people can never take the same code.
 */
@Component
public class Skus {

    static final int MAX_LENGTH = 40;
    private static final Pattern VALID = Pattern.compile("^[A-Z0-9][A-Z0-9. -]*$");
    private static final Pattern NOT_ALNUM = Pattern.compile("[^A-Za-z0-9]+");

    private final MongoTemplate mongo;
    private final Map<ObjectId, Object> locks = new ConcurrentHashMap<>();
    private final Set<ObjectId> ordersDone = ConcurrentHashMap.newKeySet(); // shops whose old orders were looked at since the server started

    Skus(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    private Object lock(ObjectId shop) {
        return locks.computeIfAbsent(shop, key -> new Object());
    }

    // ---------- the code made for a new size ----------

    /** "Frame" and 6 x 8 inch: FRA-6X8. Only letters, numbers, "-" and ".". */
    static String suggest(Document product) {
        String name = Families.str(product, "name");
        List<String> parts = new ArrayList<>();
        parts.add(shorten(name, 2));
        String size = sizePart(product.get("size") instanceof Document saved ? saved : new Document());
        if (!size.isEmpty()) {
            parts.add(size);
        }
        String code = String.join("-", parts);
        return code.length() > MAX_LENGTH - 4 ? code.substring(0, MAX_LENGTH - 4) : code;
    }

    /** The first 3 letters of each of the first words: "Frame Floral" -> FRA-FLO. Nothing usable: ITEM. */
    private static String shorten(String text, int words) {
        List<String> parts = new ArrayList<>();
        for (String word : NOT_ALNUM.split(text.trim())) {
            if (!word.isEmpty() && parts.size() < words) {
                parts.add(word.substring(0, Math.min(3, word.length())).toUpperCase(Locale.ROOT));
            }
        }
        return parts.isEmpty() ? "ITEM" : String.join("-", parts);
    }

    private static String sizePart(Document size) {
        String kind = Families.str(size, "kind");
        if (kind.equals("weight")) {
            return number(size.get("weight")) + Families.str(size, "weightUnit").toUpperCase(Locale.ROOT);
        }
        if (kind.equals("dimensions")) {
            List<String> sides = new ArrayList<>(List.of(number(size.get("length")), number(size.get("breadth"))));
            if (size.get("height") != null) {
                sides.add(number(size.get("height")));
            }
            String unit = Families.str(size, "dimUnit");
            return String.join("X", sides) + (unit.equals("cm") || unit.equals("ft") ? unit.toUpperCase(Locale.ROOT) : "");
        }
        if (kind.equals("text")) {
            String text = Families.str(size, "text");
            return NOT_ALNUM.split(text.trim()).length == 0 ? "" : shorten(text, 2);
        }
        return "";
    }

    private static String number(Object value) {
        return value instanceof Number n ? JsJsonModule.number(n.doubleValue()) : "";
    }

    // ---------- checking a typed code ----------

    /** What was typed, as it is kept (capitals, one space at most between words, none round it). */
    static String clean(String typed) {
        return typed == null ? "" : typed.trim().replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
    }

    /** The message when this is not a possible code; null when it is fine. */
    static String problem(String code) {
        if (code.isEmpty()) {
            return "The SKU cannot be empty.";
        }
        if (code.length() > MAX_LENGTH) {
            return "The SKU can have up to " + MAX_LENGTH + " letters and numbers.";
        }
        if (!VALID.matcher(code).matches()) {
            return "The SKU can only have letters, numbers, dots, dashes and spaces, and it must start with a letter or a number.";
        }
        return null;
    }

    /** The size that already uses this code (not the one named in "except"), or null. */
    Document usedBy(ObjectId shop, String code, ObjectId except) {
        Criteria used = Criteria.where("shop").is(shop).and("sku").is(code);
        if (except != null) {
            used.and("_id").ne(except);
        }
        return mongo.findOne(Query.query(used), Document.class, Families.PRODUCTS);
    }

    /** Problem or "already used by ..." for the code typed for a size; null when it can be taken. */
    String refuse(ObjectId shop, String code, ObjectId except) {
        String wrong = problem(code);
        if (wrong != null) {
            return wrong;
        }
        Document other = usedBy(shop, code, except);
        if (other == null) {
            return null;
        }
        String size = Families.str(other, "sizeLabel");
        String label = size.isEmpty() ? Families.str(other, "name") : Families.str(other, "name") + " (" + size + ")";
        return "This SKU is already used by " + label + (Boolean.FALSE.equals(other.get("active")) ? " (archived)" : "")
                + ". Choose another one.";
    }

    /** Runs a change of codes for this shop on its own. */
    <T> T alone(ObjectId shop, java.util.function.Supplier<T> change) {
        synchronized (lock(shop)) {
            return change.get();
        }
    }

    // ---------- giving codes ----------

    /** Adds a new size to the shop with a code of its own. */
    Document insert(Document size) {
        ObjectId shop = size.getObjectId("shop");
        synchronized (lock(shop)) {
            size.put("sku", free(shop, suggest(size), used(shop)));
            return mongo.insert(size, Families.PRODUCTS);
        }
    }

    boolean needed(ObjectId shop) {
        return mongo.exists(Query.query(Criteria.where("shop").is(shop).and("sku").exists(false)), Families.PRODUCTS);
    }

    /** Gives a code to every size that has none, oldest first. Only the code is added to a size. */
    void ensureForShop(ObjectId shop) {
        synchronized (lock(shop)) {
            List<Document> without = mongo.find(Query.query(Criteria.where("shop").is(shop).and("sku").exists(false))
                    .with(Sort.by("createdAt", "_id")), Document.class, Families.PRODUCTS);
            if (without.isEmpty()) {
                return;
            }
            Set<String> taken = used(shop);
            for (Document size : without) {
                String code = free(shop, suggest(size), taken);
                taken.add(code);
                mongo.updateFirst(Query.query(Criteria.where("_id").is(size.get("_id"))), new Update().set("sku", code),
                        Families.PRODUCTS);
            }
        }
    }

    /**
     * Orders made before SKU codes existed get the code of each product on their lines, once: only "sku" is
     * added to a line (nothing else on the order changes, not even its updated time). Lines of a product that
     * is not in the list any more stay as they are. Asked for once per shop each time the server starts.
     */
    public void ensureOrders(ObjectId shop) {
        if (!ordersDone.add(shop)) {
            return;
        }
        try {
            synchronized (lock(shop)) {
                if (needed(shop)) {
                    ensureForShop(shop); // the products first
                }
                fillOrders(shop);
            }
        } catch (RuntimeException e) {
            ordersDone.remove(shop); // try again next time
            throw e;
        }
    }

    private void fillOrders(ObjectId shop) {
        ObjectId after = null;
        while (true) {
            Criteria open = Criteria.where("shop").is(shop).and("lines")
                    .elemMatch(Criteria.where("sku").exists(false).and("product").exists(true));
            if (after != null) {
                open.and("_id").gt(after);
            }
            List<Document> batch = mongo.find(Query.query(open).with(Sort.by("_id")).limit(300), Document.class, "orders");
            if (batch.isEmpty()) {
                return;
            }
            Set<Object> products = new HashSet<>();
            batch.forEach(order -> lines(order).forEach(line -> {
                if (line.get("product") != null) {
                    products.add(line.get("product"));
                }
            }));
            Query asked = Query.query(Criteria.where("shop").is(shop).and("_id").in(products));
            asked.fields().include("sku");
            Map<Object, String> codes = new HashMap<>();
            mongo.find(asked, Document.class, Families.PRODUCTS).forEach(p -> {
                if (!Families.str(p, "sku").isEmpty()) {
                    codes.put(p.get("_id"), Families.str(p, "sku"));
                }
            });
            for (Document order : batch) {
                Update update = new Update();
                boolean any = false;
                List<Document> lines = lines(order);
                for (int i = 0; i < lines.size(); i++) {
                    Document line = lines.get(i);
                    String code = codes.get(line.get("product"));
                    if (!line.containsKey("sku") && code != null) {
                        update.set("lines." + i + ".sku", code);
                        any = true;
                    }
                }
                if (any) {
                    mongo.updateFirst(Query.query(Criteria.where("_id").is(order.get("_id"))), update, "orders");
                }
                after = order.getObjectId("_id");
            }
        }
    }

    private static List<Document> lines(Document order) {
        return order.get("lines") instanceof List<?> items
                ? items.stream().map(item -> item instanceof Document line ? line : new Document()).toList()
                : List.of();
    }

    private Set<String> used(ObjectId shop) {
        Query query = Query.query(Criteria.where("shop").is(shop).and("sku").exists(true));
        query.fields().include("sku");
        Set<String> taken = new HashSet<>();
        mongo.find(query, Document.class, Families.PRODUCTS).forEach(p -> taken.add(Families.str(p, "sku")));
        return taken;
    }

    /** The code, or the code with -2, -3, ... when it is taken. */
    private static String free(ObjectId shop, String wanted, Set<String> taken) {
        if (!taken.contains(wanted)) {
            return wanted;
        }
        for (int n = 2;; n++) {
            String next = wanted + "-" + n;
            if (!taken.contains(next)) {
                return next;
            }
        }
    }
}
