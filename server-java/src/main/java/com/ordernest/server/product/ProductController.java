package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.activity.ActivityLog.Change;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.Ids;
import com.ordernest.server.common.JsJsonModule;
import com.ordernest.server.common.JsText;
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

/**
 * The shop's products and their sizes. Seeing the list: the admin and staff who
 * create or edit orders or manage products. Adding and changing: the admin and
 * staff with "Manage products". Nothing here changes an old order.
 */
@RestController
@RequestMapping("/api/products")
class ProductController {

    static final int MAX_PRODUCTS = 2000;
    private static final int MAX_SIZES = 50;
    private static final String NAME_TAKEN = "A product with this name already exists. Open it and add a size instead.";

    private final MongoTemplate mongo;
    private final Families families;
    private final FamilyEdits edits;
    private final Skus skus;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    ProductController(MongoTemplate mongo, Families families, FamilyEdits edits, Skus skus, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.families = families;
        this.edits = edits;
        this.skus = skus;
        this.activity = activity;
        this.usage = usage;
    }

    static boolean maySee(Account account) {
        return account.can(Permission.MANAGE_PRODUCTS) || account.can(Permission.CREATE_ORDERS)
                || account.can(Permission.EDIT_ORDERS);
    }

    private record Loaded(List<Document> products, List<Document> categories, List<Document> families) {
    }

    // ?search=&archived=1&limit= -> sizes (products), the products they belong to and the categories
    @NeedsShop
    @GetMapping
    Map<String, Object> list(Account account, CurrentShop shop, HttpServletRequest request) {
        if (!maySee(account)) {
            throw ApiException.error(403, "You do not have permission to do this. Ask your admin.");
        }
        boolean manages = account.can(Permission.MANAGE_PRODUCTS);
        Criteria filter = Criteria.where("shop").is(shop.id());
        // archived sizes are only for people who manage products
        if (!("1".equals(QueryText.of(request, "archived")) && manages)) {
            filter.and("active").is(true);
        }
        String typed = QueryText.of(request, "search");
        String search = typed == null ? "" : JsText.trim(typed);
        search = search.substring(0, Math.min(100, search.length()));
        List<String> words = Arrays.stream(JsText.collapse(search).split(" ")).filter(w -> !w.isEmpty())
                .map(w -> w.toLowerCase(Locale.ROOT)).toList();
        int limit = (int) Math.clamp(QueryText.number(QueryText.of(request, "limit"), 200), 1, 500);

        Loaded loaded = load(shop.id(), filter);
        boolean fixed = false;
        if (families.needed(shop.id())) {
            families.ensureForShop(shop.id()); // older products join their product first (links only)
            fixed = true;
        }
        if (skus.needed(shop.id())) {
            skus.ensureForShop(shop.id()); // sizes made before SKU codes get their code once (only the code is added)
            fixed = true;
        }
        if (fixed) {
            loaded = load(shop.id(), filter);
        }
        skus.ensureOrders(shop.id()); // old orders get the codes of their products (once)
        Map<Object, Document> byId = loaded.families().stream()
                .collect(Collectors.toMap(f -> f.get("_id"), Function.identity()));

        // every word typed must be found in the name, the size or the notes
        List<Document> products = loaded.products().stream().filter(p -> {
            if (words.isEmpty()) {
                return true;
            }
            Document family = byId.get(p.get("family"));
            String notes = str(family, "notes").isEmpty() ? str(p, "notes") : str(family, "notes");
            String text = (str(p, "name") + " " + str(p, "sizeLabel") + " " + str(p, "sku") + " " + notes).toLowerCase(Locale.ROOT);
            return words.stream().allMatch(text::contains);
        }).limit(limit).toList();
        Set<Object> used = products.stream().map(p -> p.get("family")).filter(Objects::nonNull).collect(Collectors.toSet());

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("products", products.stream().map(p -> ProductViews.size(account, p, byId.get(p.get("family")))).toList());
        body.put("families", loaded.families().stream().filter(f -> used.contains(f.get("_id"))).map(ProductViews::family).toList());
        body.put("categories", loaded.categories());
        body.put("canManage", manages);
        body.put("canManageCategories", account.isAdmin());
        return body;
    }

    private Loaded load(ObjectId shop, Criteria filter) {
        List<Document> products = mongo.find(Query.query(filter)
                .with(Sort.by(Sort.Order.desc("active"), Sort.Order.asc("name"), Sort.Order.asc("sizeLabel"))),
                Document.class, Families.PRODUCTS);
        Query categories = Query.query(Criteria.where("shop").is(shop)).with(Sort.by("nameKey"));
        categories.fields().include("name", "parent");
        return new Loaded(products, mongo.find(categories, Document.class, Families.CATEGORIES),
                mongo.find(Query.query(Criteria.where("shop").is(shop)), Document.class, Families.FAMILIES));
    }

    // A new product with its sizes (no size = one size line without a size)
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping("/families")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> createFamily(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        String name = Families.displayName(JsValue.string(body.get("name")), ProductNames.on(shop));
        if (name.isEmpty()) {
            throw new ProductInput.Wrong("Please enter the product name.");
        }
        JsonNode sent = body.get("sizes");
        List<JsonNode> rows = new ArrayList<>();
        if (sent != null && sent.isArray() && !sent.isEmpty()) {
            sent.forEach(rows::add);
        } else {
            rows.add(JsonNodeFactory.instance.objectNode());
        }
        if (rows.size() > MAX_SIZES) {
            throw new ProductInput.Wrong("A product can have up to " + MAX_SIZES + " sizes.");
        }

        List<ProductInput.Values> sizes = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (JsonNode row : rows) {
            if (!row.isObject() && !row.isArray()) {
                throw new ProductInput.Wrong("Something in the sizes is not right.");
            }
            ObjectNode input = JsonNodeFactory.instance.objectNode().put("name", name);
            copy(row, input, "size");
            if (account.can(Permission.VIEW_AMOUNTS)) {
                copy(row, input, "price");
                copy(row, input, "priceUnit");
            }
            ProductInput.Values values = ProductInput.check(input);
            if (!seen.add(values.nameKey())) {
                throw new ProductInput.Wrong("Two sizes are the same. Each size can be added once.");
            }
            sizes.add(values);
        }
        if (count(shop.id()) + sizes.size() > MAX_PRODUCTS) {
            throw new ProductInput.Wrong("A shop can have up to " + MAX_PRODUCTS + " sizes of products.");
        }
        if (mongo.exists(Query.query(Criteria.where("shop").is(shop.id()).and("nameKey").is(Families.key(name))), Families.FAMILIES)) {
            throw new ProductInput.Wrong(NAME_TAKEN);
        }
        FamilyEdits.Category category = edits.category(account, shop.id(), body);

        Document family;
        try {
            JsonNode inCatalog = body.get("inCatalog");
            family = families.create(shop.id(), name, Families.key(name), FamilyEdits.notes(body.get("notes")), category.ids(),
                    inCatalog != null && inCatalog.isBoolean() && inCatalog.booleanValue());
        } catch (DuplicateKeyException e) {
            throw new ProductInput.Wrong(NAME_TAKEN);
        }
        List<Document> made = new ArrayList<>();
        try {
            for (ProductInput.Values values : sizes) {
                made.add(insert(shop.id(), family.getObjectId("_id"), values, null));
            }
        } catch (RuntimeException e) {
            // nothing half-made is left
            made.forEach(p -> mongo.remove(Query.query(Criteria.where("_id").is(p.get("_id"))), Families.PRODUCTS));
            mongo.remove(Query.query(Criteria.where("_id").is(family.get("_id"))), Families.FAMILIES);
            throw e;
        }
        record(account, shop, "product.create", name,
                "Added product " + name + " (" + made.size() + " " + (made.size() == 1 ? "size" : "sizes") + ")", List.of());
        usage.count(shop.id(), account, Feature.PRODUCT_CREATE);

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("family", ProductViews.family(family));
        answer.put("sizes", made.stream().map(p -> ProductViews.size(account, p, family)).toList());
        return answer;
    }

    // name, notes, category; "active" archives or restores every size
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PutMapping("/families/{id}")
    Map<String, Object> updateFamily(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Document family = Ids.valid(id) ? families.one(Families.FAMILIES, Families.mine(new ObjectId(id), shop.id())) : null;
        if (family == null) {
            throw ApiException.message(404, "Product not found");
        }
        // check everything first, then change
        FamilyEdits.Rename rename = body.has("name")
                ? edits.checkRename(shop.id(), family, JsValue.string(body.get("name")), ProductNames.on(shop)) : null;
        edits.category(account, shop.id(), body);
        List<Change> changes = new ArrayList<>();
        if (rename != null) {
            Change change = edits.rename(shop.id(), family, rename);
            if (change != null) {
                changes.add(change);
            }
        }
        changes.addAll(edits.apply(account, shop.id(), family, body));

        Boolean archived = null;
        JsonNode active = body.get("active");
        if (active != null && active.isBoolean()) {
            long modified = mongo.updateMulti(
                    Query.query(Criteria.where("shop").is(shop.id()).and("family").is(family.get("_id"))
                            .and("active").is(!active.booleanValue())),
                    new Update().set("active", active.booleanValue()).set("updatedAt", new Date()), Families.PRODUCTS)
                    .getModifiedCount();
            if (modified > 0) {
                archived = !active.booleanValue();
            }
        }
        String name = family.getString("name");
        if (!changes.isEmpty()) {
            record(account, shop, "product.update", name, "Edited product " + name, changes);
        }
        if (archived != null) {
            record(account, shop, archived ? "product.archive" : "product.restore", name,
                    (archived ? "Archived" : "Restored") + " product " + name + " (all sizes)", List.of());
        }
        usage.count(shop.id(), account, Feature.PRODUCT_EDIT);

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("family", ProductViews.family(family));
        answer.put("changed", !changes.isEmpty() || archived != null);
        return answer;
    }

    // Adds a size: {family: id, ...} to a product that exists, or {name, ...}
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> create(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        ObjectNode input = body.isObject() ? ((ObjectNode) body).deepCopy() : JsonNodeFactory.instance.objectNode();
        if (!account.can(Permission.VIEW_AMOUNTS)) {
            input.remove("price");
            input.remove("priceUnit");
        }
        Document family = null;
        JsonNode wanted = input.get("family");
        if (wanted != null && !wanted.isNull() && !"".equals(ProductInput.textOf(wanted))) {
            if (wanted.isNumber()) {
                throw ApiException.failure(400, "Invalid ID or value provided.");
            }
            String id = ProductInput.textOf(wanted);
            family = Ids.valid(id) ? families.one(Families.FAMILIES, Families.mine(new ObjectId(id), shop.id())) : null;
            if (family == null) {
                throw new ProductInput.Wrong("Product not found.");
            }
            input.put("name", family.getString("name"));
        } else if (input.has("name")) {
            input.put("name", Families.displayName(JsValue.string(input.get("name")), ProductNames.on(shop))); // written like every product name (when the shop wants it)
        }
        ProductInput.Values values = ProductInput.check(input);

        if (count(shop.id()) >= MAX_PRODUCTS) {
            throw new ProductInput.Wrong("A shop can have up to " + MAX_PRODUCTS + " sizes of products.");
        }
        Document existing = families.one(Families.PRODUCTS, Criteria.where("shop").is(shop.id()).and("nameKey").is(values.nameKey()));
        if (existing != null) {
            throw new ProductInput.Wrong(Boolean.FALSE.equals(existing.get("active"))
                    ? "This product exists but is archived. Restore it from the Products page."
                    : "This product (same name and size) already exists.");
        }
        edits.category(account, shop.id(), body);
        if (family == null) {
            family = families.ensure(shop.id(), values.name(), ProductNames.on(shop));
        }
        Document product;
        try {
            product = insert(shop.id(), family.getObjectId("_id"), values, null);
        } catch (DuplicateKeyException e) {
            throw new ProductInput.Wrong("This product (same name and size) already exists.");
        }
        // notes and category belong to the product
        ObjectNode shared = JsonNodeFactory.instance.objectNode();
        if (JsValue.truthy(body.get("notes"))) {
            shared.set("notes", body.get("notes"));
        }
        copy(body, shared, "category");
        copy(body, shared, "categories");
        edits.apply(account, shop.id(), family, shared);

        String label = label(product);
        String price = values.price() == null ? "no price"
                : money(values.price()) + " per " + values.priceUnit();
        record(account, shop, "product.create", label, "Added product " + label + " (" + price + ")", List.of());
        usage.count(shop.id(), account, Feature.PRODUCT_CREATE);
        return Map.of("product", ProductViews.size(account, product, family));
    }

    // ?code=&id= : may this SKU be used for this size? (asked while typing; nothing is changed)
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @GetMapping("/sku-check")
    Map<String, Object> skuCheck(CurrentShop shop, HttpServletRequest request) {
        String code = Skus.clean(QueryText.of(request, "code"));
        String asked = QueryText.of(request, "id");
        ObjectId except = asked != null && Ids.valid(asked) ? new ObjectId(asked) : null;
        String why = skus.refuse(shop.id(), code, except);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("code", code);
        answer.put("available", why == null);
        if (why != null) {
            answer.put("message", why);
        }
        return answer;
    }

    // One size: size, price, price unit, archived. Name, notes and category go to its product.
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PutMapping("/{id}")
    Map<String, Object> update(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Document stored = Ids.valid(id) ? families.one(Families.PRODUCTS, Families.mine(new ObjectId(id), shop.id())) : null;
        if (stored == null) {
            throw ApiException.message(404, "Product not found");
        }
        if (stored.get("family") == null) {
            families.ensureForShop(shop.id());
            stored = families.one(Families.PRODUCTS, Families.mine(new ObjectId(id), shop.id()));
        }
        Document family = families.one(Families.FAMILIES, Criteria.where("_id").is(stored.get("family")).and("shop").is(shop.id()));
        Document before = ProductViews.withDefaults(stored);

        // check everything first, then change anything
        FamilyEdits.Rename rename = body.has("name")
                ? edits.checkRename(shop.id(), family, JsValue.string(body.get("name")), ProductNames.on(shop))
                : new FamilyEdits.Rename(family.getString("name"), family.getString("nameKey"), true);
        edits.category(account, shop.id(), body);

        ObjectNode input = body.isObject() ? ((ObjectNode) body).deepCopy() : JsonNodeFactory.instance.objectNode();
        input.put("name", rename.name());
        if (!account.can(Permission.VIEW_AMOUNTS)) {
            input.remove("price");
            input.remove("priceUnit");
        }
        ProductInput.Values values = ProductInput.check(input, before);
        // a new SKU: checked now (and again when it is written, in case someone else took it a moment ago)
        String newSku = null;
        if (body.has("sku")) {
            String typed = Skus.clean(JsValue.string(body.get("sku")));
            if (!typed.equals(str(before, "sku"))) {
                String why = skus.refuse(shop.id(), typed, stored.getObjectId("_id"));
                if (why != null) {
                    throw new ProductInput.Wrong(why);
                }
                newSku = typed;
            }
        }
        if (mongo.exists(Query.query(Criteria.where("shop").is(shop.id()).and("family").is(family.get("_id"))
                .and("sizeLabel").is(values.sizeLabel()).and("_id").ne(stored.get("_id"))), Families.PRODUCTS)) {
            throw new ProductInput.Wrong(
                    "Another product has the same name and size (a size is always kept with the smaller number first, so 10 x 8 is 8 x 10).");
        }

        List<Change> changes = new ArrayList<>();
        Change renamed = edits.rename(shop.id(), family, rename);
        if (renamed != null) {
            changes.add(renamed);
        }
        changes.addAll(edits.apply(account, shop.id(), family, body));
        stored = families.one(Families.PRODUCTS, Families.mine(new ObjectId(id), shop.id()));

        Document after = ProductViews.withDefaults(stored);
        after.put("name", values.name());
        after.put("size", values.size());
        after.put("sizeLabel", values.sizeLabel());
        after.put("priceUnit", values.priceUnit());
        after.put("nameKey", values.nameKey());
        after.remove("notes");
        if (values.price() == null) {
            after.remove("price");
        } else {
            after.put("price", values.price());
        }
        Boolean archived = null;
        JsonNode active = body.get("active");
        if (active != null && active.isBoolean() && active.booleanValue() != !Boolean.FALSE.equals(before.get("active"))) {
            after.put("active", active.booleanValue());
            archived = !active.booleanValue();
        }
        if (newSku != null) {
            after.put("sku", newSku);
        }
        final Document before2 = stored;
        final String wantedSku = newSku;
        try {
            skus.alone(shop.id(), () -> {
                if (wantedSku != null) {
                    String why = skus.refuse(shop.id(), wantedSku, before2.getObjectId("_id"));
                    if (why != null) {
                        throw new ProductInput.Wrong(why);
                    }
                }
                save(before2, after);
                return null;
            });
        } catch (DuplicateKeyException e) {
            throw new ProductInput.Wrong("Another product has the same name and size.");
        }

        boolean nameListed = changes.stream().anyMatch(c -> c.field().equals("Name"));
        if (!nameListed) {
            add(changes, "Name", str(before, "name"), str(after, "name"));
        }
        add(changes, "Size", orNone(str(before, "sizeLabel")), orNone(str(after, "sizeLabel")));
        add(changes, "Price", priceShown(before), priceShown(after));
        add(changes, "Price for", str(before, "priceUnit"), str(after, "priceUnit"));
        add(changes, "SKU", orNone(str(before, "sku")), orNone(str(after, "sku")));

        String label = label(after);
        if (!changes.isEmpty()) {
            record(account, shop, "product.update", label, "Edited product " + label, changes);
        }
        if (archived != null) {
            record(account, shop, archived ? "product.archive" : "product.restore", label,
                    (archived ? "Archived" : "Restored") + " product " + label, List.of());
        }
        usage.count(shop.id(), account, Feature.PRODUCT_EDIT);
        if (wantedSku != null) {
            usage.count(shop.id(), account, Feature.PRODUCT_SKU);
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("product", ProductViews.size(account, after, family));
        answer.put("changed", !changes.isEmpty() || archived != null);
        return answer;
    }

    /** Writes what differs. "updatedAt" moves on every edit of a size, as with the Node server. */
    private void save(Document stored, Document after) {
        Update update = new Update();
        for (Map.Entry<String, Object> field : after.entrySet()) {
            if (!stored.containsKey(field.getKey()) || !Objects.equals(stored.get(field.getKey()), field.getValue())) {
                update.set(field.getKey(), field.getValue());
            }
        }
        for (String gone : stored.keySet()) {
            if (!after.containsKey(gone)) {
                update.unset(gone);
            }
        }
        if (!stored.containsKey("images")) {
            update.inc("__v", 1); // the Node server counts a version when it adds a list
        }
        Date now = new Date();
        update.set("updatedAt", now);
        after.put("updatedAt", now);
        mongo.updateFirst(Query.query(Criteria.where("_id").is(stored.get("_id"))), update, Families.PRODUCTS);
    }

    long count(ObjectId shop) {
        return mongo.count(Query.query(Criteria.where("shop").is(shop)), Families.PRODUCTS);
    }

    /** A new size with everything a size starts with. */
    private Document insert(ObjectId shop, ObjectId family, ProductInput.Values values, String notes) {
        return skus.insert(newSize(shop, family, values, notes));
    }

    static Document newSize(ObjectId shop, ObjectId family, ProductInput.Values values, String notes) {
        Date now = new Date();
        Document product = new Document("_id", new ObjectId()).append("shop", shop);
        if (family != null) {
            product.append("family", family);
        }
        product.append("name", values.name()).append("size", values.size()).append("sizeLabel", values.sizeLabel());
        if (values.price() != null) {
            product.append("price", values.price());
        }
        product.append("priceUnit", values.priceUnit());
        if (notes != null) {
            product.append("notes", notes);
        }
        return product.append("images", new ArrayList<>()).append("active", true).append("nameKey", values.nameKey())
                .append("createdAt", now).append("updatedAt", now).append("__v", 0);
    }

    private void record(Account account, CurrentShop shop, String action, String target, String summary, List<Change> changes) {
        activity.add(account, shop.id(), "product", action, target, summary, changes);
    }

    private static void add(List<Change> changes, String field, String from, String to) {
        if (!from.equals(to)) {
            changes.add(new Change(field, from, to));
        }
    }

    private static void copy(JsonNode from, ObjectNode to, String name) {
        if (from.has(name)) {
            to.set(name, from.get(name));
        }
    }

    private static String label(Document product) {
        String size = str(product, "sizeLabel");
        return size.isEmpty() ? str(product, "name") : str(product, "name") + " (" + size + ")";
    }

    private static String money(Object value) {
        double n = JsValue.number(value);
        return "₹" + JsJsonModule.number(Double.isNaN(n) ? 0 : n);
    }

    private static String priceShown(Document product) {
        return product.get("price") == null ? "(none)" : money(product.get("price"));
    }

    private static String orNone(String text) {
        return text.isEmpty() ? "(none)" : text;
    }
}
