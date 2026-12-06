package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.common.JsOrder;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.Needs;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Permission;
/**
 * "Find duplicate products": products whose names look like the same product ("Photo Frame", "photo  frames").
 * It only reads; the person decides what to do.
 */
@RestController
@RequestMapping("/api/products/similar")
class SimilarProductsController {

    private final MongoTemplate mongo;

    SimilarProductsController(MongoTemplate mongo) {
        this.mongo = mongo;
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

    // the products that look like the same product; changes nothing
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @GetMapping
    Map<String, Object> look(CurrentShop shop) {
        List<Document> all = families(shop.id());
        Map<Object, Long> live = liveSizes(shop.id());
        List<Document> active = all.stream().filter(f -> live.containsKey(f.get("_id"))).toList();
        Set<String> keys = new HashSet<>();
        all.forEach(f -> keys.add(str(f, "nameKey")));

        Map<String, List<Document>> groups = new LinkedHashMap<>();
        active.forEach(f -> groups.computeIfAbsent(looseKey(str(f, "name")), k -> new ArrayList<>()).add(f));
        List<List<Map<String, Object>>> same = groups.values().stream().filter(g -> g.size() > 1)
                .map(g -> g.stream().map(f -> shown(f, live.get(f.get("_id")))).toList()).toList();

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("same", same);
        return answer;
    }
}
