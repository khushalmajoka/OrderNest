package com.ordernest.server.product;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.common.QueryText;
import com.ordernest.server.security.Account;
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

/** Building the product list from old orders. No order is ever changed. */
@RestController
@RequestMapping("/api/products/from-orders")
class FromOrdersController {

    private static final int MAX_ORDERS = 50_000;

    private final MongoTemplate mongo;
    private final Families families;
    private final Skus skus;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    FromOrdersController(MongoTemplate mongo, Families families, Skus skus, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.families = families;
        this.skus = skus;
        this.activity = activity;
        this.usage = usage;
    }

    // ?min=1  Only reads. Products already in the list are left out.
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @GetMapping
    Map<String, Object> suggest(Account account, CurrentShop shop, HttpServletRequest request) {
        int min = "1".equals(QueryText.of(request, "min")) ? 1 : 2;
        Query query = Query.query(Criteria.where("shop").is(shop.id()).and("item").exists(true).ne("")).limit(MAX_ORDERS);
        query.fields().include("item", "total", "lines");
        List<Document> orders = mongo.find(query, Document.class, "orders");
        // products already in the list (even archived) are never suggested again
        Set<String> existing = mongo.find(Query.query(Criteria.where("shop").is(shop.id())), Document.class, Families.PRODUCTS)
                .stream()
                .map(p -> Suggestions.keyOf(Families.str(p, "name"), Suggestions.sizeLabelOf(p)))
                .collect(Collectors.toSet());
        boolean prices = account.can(Permission.VIEW_AMOUNTS);

        Map<String, Object> body = new LinkedHashMap<>(Suggestions.suggest(orders, existing, min, prices));
        body.put("ordersRead", orders.size());
        body.put("canSeePrices", prices);
        return body;
    }

    // {items: [{name, size?, price?}]}  The price only goes on the product.
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> create(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode items = RequestBodies.of(request).get("items");
        if (items == null || !items.isArray() || items.isEmpty()) {
            throw new ProductInput.Wrong("Please choose at least one product.");
        }
        if (items.size() > Suggestions.MAX) {
            throw new ProductInput.Wrong("You can add up to " + Suggestions.MAX + " products at once.");
        }
        Criteria ofShop = Criteria.where("shop").is(shop.id());
        if (mongo.count(Query.query(ofShop), Families.PRODUCTS) + items.size() > ProductController.MAX_PRODUCTS) {
            throw new ProductInput.Wrong("A shop can have up to " + ProductController.MAX_PRODUCTS + " products.");
        }

        List<ProductInput.Values> wanted = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int skipped = 0;
        for (JsonNode item : items) {
            if (!item.isObject() && !item.isArray()) {
                throw new ProductInput.Wrong("Something in the list is not right.");
            }
            ObjectNode input = JsonNodeFactory.instance.objectNode();
            if (item.has("name")) {
                input.put("name", Families.displayName(com.ordernest.server.common.JsValue.string(item.get("name")), ProductNames.on(shop))); // written like every product name (when the shop wants it)
            }
            JsonNode size = item.get("size");
            if (size != null && (size.isObject() || size.isArray())) {
                input.set("size", size);
            }
            JsonNode price = item.get("price");
            if (account.can(Permission.VIEW_AMOUNTS) && price != null && !price.isNull() && !"".equals(ProductInput.textOf(price))) {
                input.set("price", price);
            }
            ProductInput.Values values;
            try {
                values = ProductInput.check(input);
            } catch (ProductInput.Wrong wrong) {
                String name = JsValue.string(item.get("name"));
                throw new ProductInput.Wrong("\"" + name.substring(0, Math.min(40, name.length())) + "\": " + wrong.text());
            }
            if (seen.add(values.nameKey())) {
                wanted.add(values);
            } else {
                skipped++; // the same one twice in one request is added once
            }
        }

        // already in the list (even archived): skipped
        Set<Object> existing = mongo.find(Query.query(Criteria.where("shop").is(shop.id())
                .and("nameKey").in(wanted.stream().map(ProductInput.Values::nameKey).toList())), Document.class, Families.PRODUCTS)
                .stream().map(p -> p.get("nameKey")).collect(Collectors.toSet());
        List<ProductInput.Values> fresh = wanted.stream().filter(v -> !existing.contains(v.nameKey())).toList();
        skipped += wanted.size() - fresh.size();

        int created = 0;
        for (ProductInput.Values values : fresh) {
            try {
                skus.insert(ProductController.newSize(shop.id(), null, values, values.notes()));
                created++;
            } catch (DuplicateKeyException e) {
                skipped++; // added by someone else a moment ago
            }
        }
        if (created > 0) {
            families.ensureForShop(shop.id()); // the new sizes join their product
            activity.add(account, shop.id(), "product", "product.create", created + " products",
                    "Added " + created + " " + (created == 1 ? "product" : "products") + " from old orders", List.of());
        }
        usage.count(shop.id(), account, Feature.PRODUCT_FROM_ORDERS);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("created", created);
        body.put("skipped", skipped);
        return body;
    }
}
