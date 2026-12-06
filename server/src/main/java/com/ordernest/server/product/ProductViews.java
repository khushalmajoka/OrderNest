package com.ordernest.server.product;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.bson.Document;
import org.bson.types.ObjectId;

import com.ordernest.server.security.Account;
import com.ordernest.server.security.Permission;

/** What the screen gets for a size and for a product. */
final class ProductViews {

    private ProductViews() {
    }

    /** A stored size with the values it has when nothing was said. */
    static Document withDefaults(Document stored) {
        Document product = new Document(stored);
        Document size = product.get("size") instanceof Document saved ? new Document(saved) : new Document();
        size.putIfAbsent("kind", "none");
        product.put("size", size);
        product.putIfAbsent("sizeLabel", "");
        product.putIfAbsent("priceUnit", "piece");
        product.putIfAbsent("images", List.of());
        product.putIfAbsent("active", true);
        return product;
    }

    /**
     * No price for someone who may not see amounts. The product's categories,
     * pictures and notes are shown on each of its sizes too.
     */
    static Map<String, Object> size(Account account, Document stored, Document family) {
        Document p = new Document(stored);
        p.remove("nameKey");
        p.remove("__v");
        p.remove("category");
        if (p.get("family") instanceof ObjectId id) {
            p.put("family", id.toHexString());
        }
        List<String> categories = Families.categoryIds(family);
        if (!categories.isEmpty()) {
            p.put("category", categories.get(0));
        }
        p.put("categories", categories);
        p.put("images", pictures(family));
        p.put("notes", family != null ? Families.str(family, "notes") : Families.str(stored, "notes"));
        if (!account.can(Permission.VIEW_AMOUNTS)) {
            p.remove("price");
            p.remove("priceUnit");
        }
        return p;
    }

    static Map<String, Object> family(Document family) {
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("_id", family.get("_id").toString());
        if (family.containsKey("name")) {
            shown.put("name", family.get("name"));
        }
        shown.put("notes", Families.str(family, "notes"));
        List<String> categories = Families.categoryIds(family);
        if (!categories.isEmpty()) {
            shown.put("category", categories.get(0));
        }
        shown.put("categories", categories);
        shown.put("images", pictures(family));
        shown.put("inCatalog", Boolean.TRUE.equals(family.get("inCatalog")));
        if (Boolean.TRUE.equals(family.get("deliveryOnlyHere"))) {
            shown.put("deliveryOnlyHere", true);
        }
        if (Boolean.TRUE.equals(family.get("hidePrice"))) {
            shown.put("hidePrice", true);
        }
        return shown;
    }

    static List<String> pictures(Document family) {
        return Families.list(family, "images").stream().map(Object::toString).toList();
    }
}
