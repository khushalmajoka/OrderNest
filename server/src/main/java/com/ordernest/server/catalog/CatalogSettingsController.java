package com.ordernest.server.catalog;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsText;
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

/** The shop's side of the customer catalog: on or off, prices, number, link, what is shown. */
@RestController
@RequestMapping("/api/catalog-settings")
class CatalogSettingsController {

    private static final int MAX_AT_ONCE = 500;
    private static final Pattern EXTRAS = Pattern.compile(
            "[\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff\\-()]");
    private static final Pattern DIGITS = Pattern.compile("[0-9]{6,15}");

    private final MongoTemplate mongo;
    private final ActivityLog activity;
    private final UsageRecorder usage;
    private final SecureRandom random = new SecureRandom();

    CatalogSettingsController(MongoTemplate mongo, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.activity = activity;
        this.usage = usage;
    }

    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @GetMapping
    Map<String, Object> settings(Account account, CurrentShop shop) {
        return present(account, shop);
    }

    @NeedsShop
    @AdminOnly
    @PutMapping
    Map<String, Object> save(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Document before = catalog(load(shop.id()));
        Update update = new Update();
        List<String[]> lines = new ArrayList<>();

        if (body.has("phone")) {
            String phone = body.get("phone").isString() ? JsText.trim(body.get("phone").stringValue()) : null;
            String digits = phone == null ? "" : EXTRAS.matcher(phone).replaceAll("");
            if (digits.startsWith("+")) {
                digits = digits.substring(1);
            }
            if (phone == null || phone.length() > 25 || (!phone.isEmpty() && !DIGITS.matcher(digits).matches())) {
                throw bad("Phone number must have 6 to 15 digits (or leave it empty).");
            }
            if (!phone.equals(Objects.toString(before.get("phone"), ""))) {
                update.set("catalog.phone", phone);
                lines.add(new String[] { "catalog.phone", phone.isEmpty() ? "Catalog now shows the shop phone number"
                        : "Set the catalog contact number to " + phone });
            }
        }
        JsonNode showPrices = body.get("showPrices");
        if (showPrices != null && showPrices.isBoolean() && showPrices.booleanValue() != Boolean.TRUE.equals(before.get("showPrices"))) {
            update.set("catalog.showPrices", showPrices.booleanValue());
            lines.add(new String[] { "catalog.prices",
                    (showPrices.booleanValue() ? "Showing" : "Hid") + " prices on the customer catalog" });
        }
        JsonNode enabled = body.get("enabled");
        if (enabled != null && enabled.isBoolean() && enabled.booleanValue() != Boolean.TRUE.equals(before.get("enabled"))) {
            boolean on = enabled.booleanValue();
            update.set("catalog.enabled", on);
            if (on && Objects.toString(before.get("token"), "").isEmpty()) {
                update.set("catalog.token", newToken());
            }
            lines.add(new String[] { on ? "catalog.on" : "catalog.off", "Switched the customer catalog " + (on ? "on" : "off") });
        }

        if (!lines.isEmpty()) {
            mongo.updateFirst(Query.query(Criteria.where("_id").is(shop.id())), update, "shops");
        }
        lines.forEach(line -> record(account, shop, line[0], "Catalog", line[1]));
        usage.count(shop.id(), account, Feature.CATALOG_MANAGE);
        return present(account, shop);
    }

    // the old link stops working
    @NeedsShop
    @AdminOnly
    @PostMapping("/new-link")
    Map<String, Object> newLink(Account account, CurrentShop shop) {
        if (!Boolean.TRUE.equals(catalog(load(shop.id())).get("enabled"))) {
            throw bad("Switch the catalog on first.");
        }
        mongo.updateFirst(Query.query(Criteria.where("_id").is(shop.id())), Update.update("catalog.token", newToken()), "shops");
        record(account, shop, "catalog.new_link", "Catalog", "Made a new catalog link (the old one no longer works)");
        usage.count(shop.id(), account, Feature.CATALOG_MANAGE);
        return present(account, shop);
    }

    // {ids: [product ids], show: true|false}
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping("/products")
    Map<String, Object> showProducts(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode sent = body.get("ids");
        List<ObjectId> ids = new ArrayList<>();
        boolean good = sent != null && sent.isArray() && !sent.isEmpty() && sent.size() <= MAX_AT_ONCE;
        if (good) {
            for (JsonNode id : sent) {
                if (!id.isString() || !Ids.valid(id.stringValue())) {
                    good = false;
                    break;
                }
                ids.add(new ObjectId(id.stringValue()));
            }
        }
        if (!good) {
            throw bad("Please tick the products first.");
        }
        JsonNode show = body.get("show");
        if (show == null || !show.isBoolean()) {
            throw bad("Something is not right. Please try again.");
        }
        boolean on = show.booleanValue();
        Criteria filter = Criteria.where("_id").in(ids).and("shop").is(shop.id()).and("inCatalog");
        long changed = mongo.updateMulti(Query.query(on ? filter.ne(true) : filter.is(true)), Update.update("inCatalog", on),
                "productfamilies").getModifiedCount();
        if (changed > 0) {
            String products = changed + " " + (changed == 1 ? "product" : "products");
            record(account, shop, on ? "catalog.show" : "catalog.hide", products,
                    (on ? "Added " : "Removed ") + products + " " + (on ? "to" : "from") + " the customer catalog");
        }
        usage.count(shop.id(), account, Feature.CATALOG_MANAGE);
        return Map.of("changed", changed);
    }

    static final List<String> ASK_CHOICES = List.of("off", "optional", "required");
    static final List<String> ASK_FIELDS = List.of("name", "phone", "pincode");

    /** What the catalog asks a visitor: each of name, phone and pincode is off, optional or required. */
    static Map<String, Object> askOf(Document shop) {
        Document stored = catalog(shop).get("ask") instanceof Document ask ? ask : new Document();
        Map<String, Object> ask = new LinkedHashMap<>();
        for (String field : ASK_FIELDS) {
            String choice = Objects.toString(stored.get(field), "off");
            ask.put(field, ASK_CHOICES.contains(choice) ? choice : "off");
        }
        return ask;
    }

    @NeedsShop
    @AdminOnly
    @GetMapping("/ask")
    Map<String, Object> ask(CurrentShop shop) {
        return Map.of("ask", askOf(load(shop.id())));
    }

    // {name, phone, pincode}: each "off", "optional" or "required". Only decides what the catalog asks a visitor.
    @NeedsShop
    @AdminOnly
    @PutMapping("/ask")
    Map<String, Object> saveAsk(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Document clean = new Document();
        for (String field : ASK_FIELDS) {
            JsonNode value = body.get(field);
            if (value == null || !value.isString() || !ASK_CHOICES.contains(value.stringValue())) {
                throw bad("Please choose Don't ask, Ask or Required for " + field + ".");
            }
            clean.put(field, value.stringValue());
        }
        Map<String, Object> before = askOf(load(shop.id()));
        mongo.updateFirst(Query.query(Criteria.where("_id").is(shop.id())), Update.update("catalog.ask", clean), "shops");
        if (!before.equals(new LinkedHashMap<>(clean))) {
            record(account, shop, "catalog.ask", "Catalog", "Changed what the customer catalog asks visitors (name: " + clean.get("name")
                    + ", phone: " + clean.get("phone") + ", pincode: " + clean.get("pincode") + ")");
        }
        usage.count(shop.id(), account, Feature.CATALOG_MANAGE);
        return Map.of("ask", askOf(load(shop.id())));
    }

    // {ids: [product ids], onlyHere: true|false}: "only my delivery area" or everywhere
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping("/delivery")
    Map<String, Object> delivery(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode sent = body.get("ids");
        List<ObjectId> ids = new ArrayList<>();
        boolean good = sent != null && sent.isArray() && !sent.isEmpty() && sent.size() <= MAX_AT_ONCE;
        if (good) {
            for (JsonNode id : sent) {
                if (!id.isString() || !Ids.valid(id.stringValue())) {
                    good = false;
                    break;
                }
                ids.add(new ObjectId(id.stringValue()));
            }
        }
        JsonNode only = body.get("onlyHere");
        if (!good || only == null || !only.isBoolean()) {
            throw bad("Please tick the products first.");
        }
        boolean on = only.booleanValue();
        Criteria filter = Criteria.where("_id").in(ids).and("shop").is(shop.id()).and("deliveryOnlyHere");
        long changed = mongo.updateMulti(Query.query(on ? filter.ne(true) : filter.is(true)),
                on ? Update.update("deliveryOnlyHere", true) : new Update().unset("deliveryOnlyHere"), "productfamilies").getModifiedCount();
        if (changed > 0) {
            String products = changed + " " + (changed == 1 ? "product" : "products");
            record(account, shop, "catalog.delivery", products, "Set " + products + " to " + (on ? "deliver only to my delivery area" : "deliver everywhere"));
        }
        return Map.of("changed", changed);
    }

    // {ids: [product ids], hidden: true|false}: hide the price of these products in the catalog, or show it again
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping("/price")
    Map<String, Object> price(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode sent = body.get("ids");
        List<ObjectId> ids = new ArrayList<>();
        boolean good = sent != null && sent.isArray() && !sent.isEmpty() && sent.size() <= MAX_AT_ONCE;
        if (good) {
            for (JsonNode id : sent) {
                if (!id.isString() || !Ids.valid(id.stringValue())) {
                    good = false;
                    break;
                }
                ids.add(new ObjectId(id.stringValue()));
            }
        }
        JsonNode hide = body.get("hidden");
        if (!good || hide == null || !hide.isBoolean()) {
            throw bad("Please tick the products first.");
        }
        boolean on = hide.booleanValue();
        Criteria filter = Criteria.where("_id").in(ids).and("shop").is(shop.id()).and("hidePrice");
        long changed = mongo.updateMulti(Query.query(on ? filter.ne(true) : filter.is(true)),
                on ? Update.update("hidePrice", true) : new Update().unset("hidePrice"), "productfamilies").getModifiedCount();
        if (changed > 0) {
            String products = changed + " " + (changed == 1 ? "product" : "products");
            record(account, shop, "catalog.price", products, (on ? "Hid" : "Showed") + " the catalog price of " + products);
        }
        return Map.of("changed", changed);
    }

    // what the shop's own screen gets
    private Map<String, Object> present(Account account, CurrentShop shop) {
        Document stored = load(shop.id());
        Document c = catalog(stored);
        List<Object> inCatalog = mongo.find(Query.query(Criteria.where("shop").is(shop.id()).and("inCatalog").is(true)),
                Document.class, "productfamilies").stream().map(f -> f.get("_id")).toList();
        int shown = mongo.findDistinct(Query.query(Criteria.where("shop").is(shop.id()).and("active").is(true)
                .and("family").in(inCatalog)), "family", "products", ObjectId.class).size();
        String token = Objects.toString(c.get("token"), "");
        boolean enabled = Boolean.TRUE.equals(c.get("enabled")) && !token.isEmpty();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("enabled", enabled);
        body.put("token", enabled ? token : null);
        body.put("showPrices", Boolean.TRUE.equals(c.get("showPrices")));
        body.put("phone", Objects.toString(c.get("phone"), ""));
        if (stored.containsKey("phone")) {
            body.put("shopPhone", stored.get("phone"));
        }
        body.put("shownCount", shown);
        body.put("canChange", account.isAdmin());
        return body;
    }

    private Document load(ObjectId shop) {
        Query query = Query.query(Criteria.where("_id").is(shop));
        query.fields().include("phone", "catalog");
        return mongo.findOne(query, Document.class, "shops");
    }

    private static Document catalog(Document shop) {
        return shop.get("catalog") instanceof Document catalog ? catalog : new Document();
    }

    // 24 characters that cannot be guessed
    private String newToken() {
        byte[] bytes = new byte[18];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private void record(Account account, CurrentShop shop, String action, String target, String summary) {
        activity.add(account, shop.id(), "product", action, target, summary, List.of());
    }

    private static ApiException bad(String text) {
        return ApiException.message(400, text);
    }
}
