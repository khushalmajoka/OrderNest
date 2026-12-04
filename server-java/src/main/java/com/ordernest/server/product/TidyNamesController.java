package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsOrder;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * "Check names": product names written the shopping-website way (see {@link ProductNames}) and products that look
 * like the same product. A name is only ever changed after the person has looked at the list and chosen it; orders
 * keep what they saved.
 */
@RestController
@RequestMapping("/api/products/tidy-names")
class TidyNamesController {

    private final MongoTemplate mongo;
    private final FamilyEdits edits;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    TidyNamesController(MongoTemplate mongo, FamilyEdits edits, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.edits = edits;
        this.activity = activity;
        this.usage = usage;
    }

    private List<Document> families(ObjectId shop) {
        return mongo.find(Query.query(Criteria.where("shop").is(shop)), Document.class, Families.FAMILIES);
    }

    /** How many live (not archived) sizes each product has. */
    private Map<Object, Long> liveSizes(ObjectId shop) {
        Map<Object, Long> counts = new LinkedHashMap<>();
        mongo.find(Query.query(Criteria.where("shop").is(shop).and("active").is(true)), Document.class, Families.PRODUCTS)
                .forEach(p -> counts.merge(p.get("family"), 1L, Long::sum));
        return counts;
    }

    /** "Photo Frame", "photo  frames" and "PHOTO-FRAME" are the same product to a person. */
    static String looseKey(String name) {
        String key = ProductNames.write(name).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
        return key.length() > 3 && key.endsWith("s") ? key.substring(0, key.length() - 1) : key;
    }

    private static Map<String, Object> shown(Document family, long sizes) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("_id", family.get("_id").toString());
        row.put("name", str(family, "name"));
        row.put("sizes", sizes);
        return row;
    }

    // what would change, and the products that look the same; changes nothing
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @GetMapping
    Map<String, Object> look(CurrentShop shop) {
        List<Document> all = families(shop.id());
        Map<Object, Long> live = liveSizes(shop.id());
        List<Document> active = all.stream().filter(f -> live.containsKey(f.get("_id"))).toList();
        Set<String> keys = new HashSet<>();
        all.forEach(f -> keys.add(str(f, "nameKey")));

        List<Map<String, Object>> fix = new ArrayList<>();
        for (Document family : active) {
            String to = ProductNames.write(str(family, "name"));
            if (to.equals(str(family, "name"))) {
                continue;
            }
            Map<String, Object> row = shown(family, live.get(family.get("_id")));
            row.put("to", to);
            boolean taken = !Families.key(to).equals(str(family, "nameKey")) && keys.contains(Families.key(to));
            if (taken) {
                row.put("conflict", "A product with this name already exists.");
            }
            fix.add(row);
        }
        fix.sort((a, b) -> JsOrder.LOCALE.compare((String) a.get("name"), (String) b.get("name")));

        Map<String, List<Document>> groups = new LinkedHashMap<>();
        active.forEach(f -> groups.computeIfAbsent(looseKey(str(f, "name")), k -> new ArrayList<>()).add(f));
        List<List<Map<String, Object>>> same = groups.values().stream().filter(g -> g.size() > 1)
                .map(g -> g.stream().map(f -> shown(f, live.get(f.get("_id")))).toList()).toList();

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("fix", fix);
        answer.put("same", same);
        return answer;
    }

    // {ids: [product ids]}  Worked out again here; a name that would clash with another product is left alone.
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping
    Map<String, Object> apply(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode ids = RequestBodies.of(request).get("ids");
        Set<String> chosen = new HashSet<>();
        if (ids != null && ids.isArray()) {
            ids.forEach(id -> {
                if (id.isString() && Ids.valid(id.stringValue())) {
                    chosen.add(id.stringValue());
                }
            });
        }
        int renamed = 0;
        int skipped = 0;
        List<String> done = new ArrayList<>();
        for (Document family : families(shop.id())) {
            if (!chosen.contains(family.get("_id").toString())) {
                continue;
            }
            String to = ProductNames.write(str(family, "name"));
            if (to.equals(str(family, "name"))) {
                continue;
            }
            try {
                FamilyEdits.Rename rename = edits.checkRename(shop.id(), family, to);
                String before = str(family, "name");
                edits.rename(shop.id(), family, rename);
                renamed++;
                done.add("\"" + before + "\" to \"" + rename.name() + "\"");
            } catch (ProductInput.Wrong clash) {
                skipped++;
            }
        }
        if (renamed > 0) {
            activity.add(account, shop.id(), "product", "product.tidy_names", renamed + " products",
                    "Wrote " + renamed + " product name" + (renamed == 1 ? "" : "s") + " the same way ("
                            + String.join(", ", done.stream().limit(8).toList()) + (done.size() > 8 ? ", ..." : "") + ")",
                    List.of());
        }
        usage.count(shop.id(), account, Feature.PRODUCT_EDIT);
        return Map.of("renamed", renamed, "skipped", skipped);
    }
}
