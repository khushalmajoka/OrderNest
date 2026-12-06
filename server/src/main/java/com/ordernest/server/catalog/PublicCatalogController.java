package com.ordernest.server.catalog;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.bson.Document;
import org.bson.types.Binary;
import org.bson.types.ObjectId;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.product.Families;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.ratelimit.Limit;
import com.ordernest.server.ratelimit.RateLimited;
import com.ordernest.server.security.Public;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;

/**
 * The customer catalog: opened with a long secret link, no login. Only the
 * shop's name, logo, phone and the products ticked "Show in catalog": never
 * orders, customers or staff. Prices only when the shop switched them on.
 */
@RestController
@RequestMapping("/api/catalog")
class PublicCatalogController {

    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{24}");
    private static final String GONE = "This catalog is not available. Please ask the shop for a new link.";

    private final MongoTemplate mongo;
    private final UsageRecorder usage;

    PublicCatalogController(MongoTemplate mongo, UsageRecorder usage) {
        this.mongo = mongo;
        this.usage = usage;
    }

    @Public
    @RateLimited(Limit.CATALOG)
    @GetMapping("/{token}")
    Map<String, Object> catalog(@PathVariable String token, HttpServletRequest request, HttpServletResponse response) {
        Document shop = byToken(token);
        if (shop == null) {
            throw ApiException.message(404, GONE);
        }
        Document settings = shop.get("catalog", Document.class);
        // ?pin=132103: a visitor's pincode. Products marked "only my delivery area" are shown only when it is inside the area
        // (no area written in Settings = no limit). Without a valid pincode everything is shown, with a label on those products.
        String typedPin = QueryText.of(request, "pin");
        String pin = typedPin != null && typedPin.matches("[1-9][0-9]{5}") ? typedPin : null;
        List<String> areas = shop.get("deliveryAreas") instanceof List<?> listed
                ? listed.stream().map(Object::toString).toList() : List.of();
        boolean outside = pin != null && !areas.isEmpty() && areas.stream().noneMatch(pin::startsWith);
        boolean showPrices = Boolean.TRUE.equals(settings.get("showPrices"));
        ObjectId shopId = shop.getObjectId("_id");

        List<Document> families = mongo.find(Query.query(Criteria.where("shop").is(shopId).and("inCatalog").is(true))
                .with(Sort.by("nameKey")), Document.class, "productfamilies");
        List<Document> categories = mongo.find(Query.query(Criteria.where("shop").is(shopId)).with(Sort.by("nameKey")),
                Document.class, "categories");
        List<Document> sizes = mongo.find(Query.query(Criteria.where("shop").is(shopId).and("active").is(true)
                .and("family").in(families.stream().map(f -> f.get("_id")).toList())), Document.class, "products");

        // products whose price the shop hides (the customer is asked to enquire instead)
        Set<Object> priceHidden = families.stream().filter(f -> Boolean.TRUE.equals(f.get("hidePrice")))
                .map(f -> f.get("_id")).collect(Collectors.toSet());
        Map<Object, List<Map<String, Object>>> byFamily = new LinkedHashMap<>();
        for (Document size : sizes) {
            Map<String, Object> shown = new LinkedHashMap<>();
            shown.put("_id", size.get("_id").toString());
            if (size.containsKey("size")) {
                shown.put("size", size.get("size"));
            }
            shown.put("sizeLabel", Objects.toString(size.get("sizeLabel"), ""));
            if (showPrices && !priceHidden.contains(size.get("family")) && size.get("price") != null) {
                shown.put("price", size.get("price"));
                if (size.containsKey("priceUnit")) {
                    shown.put("priceUnit", size.get("priceUnit"));
                }
            }
            byFamily.computeIfAbsent(size.get("family"), key -> new ArrayList<>()).add(shown);
        }
        // a product with every size archived is not shown
        List<Document> live = families.stream().filter(f -> byFamily.containsKey(f.get("_id"))).toList();
        long hiddenByPincode = outside ? live.stream().filter(f -> Boolean.TRUE.equals(f.get("deliveryOnlyHere"))).count() : 0;
        List<Map<String, Object>> products = live.stream()
                .filter(f -> !(outside && Boolean.TRUE.equals(f.get("deliveryOnlyHere")))).map(f -> {
            Map<String, Object> shown = new LinkedHashMap<>();
            shown.put("_id", f.get("_id").toString());
            if (f.containsKey("name")) {
                shown.put("name", f.get("name"));
            }
            shown.put("notes", Objects.toString(f.get("notes"), ""));
            List<String> own = Families.categoryIds(f);
            if (!own.isEmpty()) {
                shown.put("category", own.get(0));
            }
            shown.put("categories", own);
            shown.put("images", f.get("images") instanceof List<?> images
                    ? images.stream().map(Object::toString).toList() : List.of());
            shown.put("sizes", byFamily.get(f.get("_id")));
            if (Boolean.TRUE.equals(f.get("deliveryOnlyHere"))) {
                shown.put("deliveryOnlyHere", true);
            }
            if (showPrices && Boolean.TRUE.equals(f.get("hidePrice"))) {
                shown.put("priceHidden", true);
            }
            return shown;
        }).toList();
        // the categories in use, and the top-level category of each sub-category in use
        Set<Object> used = products.stream().flatMap(p -> ((List<?>) p.get("categories")).stream()).collect(Collectors.toSet());
        categories.forEach(c -> {
            if (c.get("parent") != null && used.contains(c.get("_id").toString())) {
                used.add(c.get("parent").toString());
            }
        });

        usage.record(shopId, null, Feature.CATALOG_VIEW);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store"); // switching off or hiding works at once

        Map<String, Object> about = new LinkedHashMap<>();
        about.put("name", shop.get("name"));
        about.put("logo", Objects.toString(shop.get("logo"), ""));
        String ownPhone = Objects.toString(settings.get("phone"), "");
        about.put("phone", ownPhone.isEmpty() ? shop.get("phone") : ownPhone);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("shop", about);
        body.put("showPrices", showPrices);
        body.put("categories", categories.stream().filter(c -> used.contains(c.get("_id").toString())).map(c -> {
            Map<String, Object> shown = new LinkedHashMap<>();
            shown.put("_id", c.get("_id").toString());
            shown.put("name", c.get("name"));
            if (c.get("parent") != null) {
                shown.put("parent", c.get("parent").toString());
            }
            return shown;
        }).toList());
        body.put("products", products);
        Map<String, Object> ask = CatalogSettingsController.askOf(shop);
        if (!ask.values().stream().allMatch("off"::equals)) {
            body.put("catalogAsk", ask);
        }
        if (hiddenByPincode > 0) {
            body.put("hiddenByPincode", hiddenByPincode);
        }
        return body;
    }

    // only pictures of products that are in this catalog right now
    @Public
    @RateLimited(Limit.CATALOG_IMAGE)
    @GetMapping("/{token}/images/{imageId}")
    ResponseEntity<byte[]> picture(@PathVariable String token, @PathVariable String imageId, HttpServletRequest request) {
        Document shop = Ids.valid(imageId) ? byToken(token) : null;
        if (shop == null) {
            throw notFound();
        }
        ObjectId shopId = shop.getObjectId("_id");
        Document image = mongo.findOne(Query.query(Criteria.where("_id").is(new ObjectId(imageId)).and("shop").is(shopId)),
                Document.class, "productimages");
        if (image == null
                || !mongo.exists(Query.query(Criteria.where("_id").is(image.get("product")).and("shop").is(shopId)
                        .and("inCatalog").is(true)), "productfamilies")
                || !mongo.exists(Query.query(Criteria.where("shop").is(shopId).and("family").is(image.get("product"))
                        .and("active").is(true)), "products")) {
            throw notFound();
        }
        String field = "thumb".equals(QueryText.of(request, "size")) ? "thumb" : "full";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, image.getString("contentType"))
                .header(HttpHeaders.CACHE_CONTROL, "public, max-age=3600")
                .body(image.get(field) instanceof Binary data ? data.getData() : new byte[0]);
    }

    private Document byToken(String token) {
        if (!TOKEN.matcher(token).matches()) {
            return null;
        }
        Query query = Query.query(Criteria.where("catalog.token").is(token).and("catalog.enabled").is(true));
        query.fields().include("name", "logo", "phone", "catalog", "deliveryAreas");
        return mongo.findOne(query, Document.class, "shops");
    }

    private static ApiException notFound() {
        return ApiException.message(404, "Picture not found");
    }
}
