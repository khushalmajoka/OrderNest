package com.ordernest.server.product;

import static com.ordernest.server.product.Families.str;

import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.Binary;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.Ids;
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

/**
 * Product pictures. The screen sends two shrunk copies (full and thumb).
 * Seeing one: anyone who may see the product list. Adding, removing and
 * reordering: the admin and staff with "Manage products".
 */
@RestController
@RequestMapping("/api/products")
class PictureController {

    private static final int MAX_PER_SHOP = 1500;
    private static final int MAX_FULL = 250 * 1024;
    private static final int MAX_THUMB = 40 * 1024;
    private static final Pattern BASE64 = Pattern.compile(
            "[A-Za-z0-9+/=\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]+");
    private static final String TOO_MANY = "A product can have up to " + Families.MAX_PICTURES + " pictures.";

    private final MongoTemplate mongo;
    private final Families families;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    PictureController(MongoTemplate mongo, Families families, ActivityLog activity, UsageRecorder usage) {
        this.mongo = mongo;
        this.families = families;
        this.activity = activity;
        this.usage = usage;
    }

    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PostMapping("/{id}/images")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> add(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        Document product = family(shop, id);
        if (Families.list(product, "images").size() >= Families.MAX_PICTURES) {
            throw bad(TOO_MANY);
        }
        JsonNode body = RequestBodies.of(request);
        byte[] full = decode(body.get("full"));
        byte[] thumb = decode(body.get("thumb"));
        if (full == null || thumb == null) {
            throw bad("Please choose a picture.");
        }
        String kind = kindOf(full);
        if (kind == null || kindOf(thumb) == null) {
            throw bad("This kind of picture is not supported. Please use a JPG, PNG or WebP picture.");
        }
        if (full.length > MAX_FULL || thumb.length > MAX_THUMB) {
            throw bad("This picture is too big. Please choose a smaller one.");
        }
        if (mongo.count(Query.query(Criteria.where("shop").is(shop.id())), Families.IMAGES) >= MAX_PER_SHOP) {
            throw bad("A shop can keep up to " + MAX_PER_SHOP + " product pictures.");
        }

        Date now = new Date();
        ObjectId imageId = new ObjectId();
        mongo.insert(new Document("_id", imageId).append("shop", shop.id()).append("product", product.get("_id"))
                .append("contentType", kind).append("full", new Binary(full)).append("thumb", new Binary(thumb))
                .append("createdAt", now).append("updatedAt", now).append("__v", 0), Families.IMAGES);
        // added only if there is still room (two uploads at once cannot go over the limit)
        long matched = mongo.updateFirst(Query.query(Families.mine(product.getObjectId("_id"), shop.id())
                .and("images." + (Families.MAX_PICTURES - 1)).exists(false)),
                new Update().push("images", imageId), Families.FAMILIES).getMatchedCount();
        if (matched == 0) {
            mongo.remove(Query.query(Criteria.where("_id").is(imageId)), Families.IMAGES);
            throw bad(TOO_MANY);
        }
        record(account, shop, "product.image_add", product, "Added a picture to " + str(product, "name"));
        usage.count(shop.id(), account, Feature.PRODUCT_IMAGE);

        Document fresh = families.one(Families.FAMILIES, Criteria.where("_id").is(product.get("_id")));
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("image", Map.of("_id", imageId));
        answer.put("images", ProductViews.pictures(fresh));
        return answer;
    }

    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @DeleteMapping("/images/{imageId}")
    Map<String, Object> delete(Account account, CurrentShop shop, @PathVariable String imageId) {
        Document image = image(shop, imageId);
        if (image == null) {
            throw notFound("Picture not found");
        }
        Document product = pull(shop, image);
        if (product == null) {
            // a picture of an older product: group first, then try again
            families.ensureForShop(shop.id());
            image = image(shop, imageId);
            product = image == null ? null : pull(shop, image);
        }
        if (image == null) {
            throw notFound("Picture not found");
        }
        mongo.remove(Query.query(Criteria.where("_id").is(image.get("_id"))), Families.IMAGES);
        if (product != null) {
            record(account, shop, "product.image_remove", product, "Removed a picture from " + str(product, "name"));
        }
        usage.count(shop.id(), account, Feature.PRODUCT_IMAGE);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("deleted", true);
        answer.put("images", ProductViews.pictures(product));
        return answer;
    }

    // the same pictures in a new order; the first is the main one
    @NeedsShop
    @Needs(Permission.MANAGE_PRODUCTS)
    @PutMapping("/{id}/images/order")
    Map<String, Object> order(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        Document product = family(shop, id);
        JsonNode sent = RequestBodies.of(request).get("ids");
        List<String> ids = new ArrayList<>();
        if (sent != null && sent.isArray()) {
            sent.forEach(item -> ids.add(item.isNull() ? "null" : JsValue.string(item)));
        }
        List<String> current = ProductViews.pictures(product);
        if (ids.size() != current.size() || new HashSet<>(ids).size() != ids.size() || !current.containsAll(ids)) {
            throw bad("The pictures have changed. Please try again.");
        }
        if (!ids.equals(current)) {
            mongo.updateFirst(Query.query(Families.mine(product.getObjectId("_id"), shop.id())),
                    new Update().set("images", ids.stream().map(ObjectId::new).toList()), Families.FAMILIES);
            record(account, shop, "product.image_order", product, "Changed the main picture of " + str(product, "name"));
        }
        usage.count(shop.id(), account, Feature.PRODUCT_IMAGE);
        return Map.of("images", ids);
    }

    // ?size=thumb|full  (the picture itself)
    @NeedsShop
    @GetMapping("/images/{imageId}")
    ResponseEntity<byte[]> get(Account account, CurrentShop shop, @PathVariable String imageId, HttpServletRequest request) {
        if (!ProductController.maySee(account)) {
            throw ApiException.error(403, "You do not have permission to do this. Ask your admin.");
        }
        Document image = image(shop, imageId);
        if (image == null) {
            throw notFound("Picture not found");
        }
        // a picture never changes (a new one gets a new id)
        return picture(image, "thumb".equals(QueryText.of(request, "size")) ? "thumb" : "full", "private, max-age=86400");
    }

    static ResponseEntity<byte[]> picture(Document image, String field, String cache) {
        byte[] bytes = image.get(field) instanceof Binary data ? data.getData() : new byte[0];
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, image.getString("contentType"))
                .header(HttpHeaders.CACHE_CONTROL, cache)
                .body(bytes);
    }

    /** The product a picture belongs to. The id may be the product's own, or one of its sizes. */
    private Document family(CurrentShop shop, String id) {
        Document family = null;
        if (Ids.valid(id)) {
            ObjectId asked = new ObjectId(id);
            family = families.one(Families.FAMILIES, Families.mine(asked, shop.id()));
            if (family == null) {
                Document size = families.one(Families.PRODUCTS, Families.mine(asked, shop.id()));
                if (size != null && size.get("family") == null) {
                    families.ensureForShop(shop.id());
                    size = families.one(Families.PRODUCTS, Families.mine(asked, shop.id()));
                }
                if (size != null && size.get("family") instanceof ObjectId own) {
                    family = families.one(Families.FAMILIES, Families.mine(own, shop.id()));
                }
            }
        }
        if (family == null) {
            throw notFound("Product not found");
        }
        return family;
    }

    private Document image(CurrentShop shop, String id) {
        if (!Ids.valid(id)) {
            return null;
        }
        return families.one(Families.IMAGES, Families.mine(new ObjectId(id), shop.id()));
    }

    private Document pull(CurrentShop shop, Document image) {
        if (!(image.get("product") instanceof ObjectId product)) {
            return null;
        }
        return mongo.findAndModify(Query.query(Families.mine(product, shop.id())),
                new Update().pull("images", image.get("_id")), FindAndModifyOptions.options().returnNew(true),
                Document.class, Families.FAMILIES);
    }

    private void record(Account account, CurrentShop shop, String action, Document product, String summary) {
        activity.add(account, shop.id(), "product", action, str(product, "name"), summary, List.of());
    }

    // "data:image/jpeg;base64,...." or plain base64; read as leniently as the Node server reads it
    static byte[] decode(JsonNode sent) {
        String value = ProductInput.textOf(sent);
        if (value == null || value.isEmpty()) {
            return null;
        }
        String raw = value.substring(value.indexOf(',') + 1);
        if (!BASE64.matcher(raw).matches()) {
            return null;
        }
        int end = raw.indexOf('=');
        String letters = (end < 0 ? raw : raw.substring(0, end)).replaceAll("[^A-Za-z0-9+/]", "");
        if (letters.length() % 4 == 1) {
            letters = letters.substring(0, letters.length() - 1);
        }
        byte[] bytes = Base64.getDecoder().decode(letters);
        return bytes.length == 0 ? null : bytes;
    }

    // the kind of picture from its first bytes; a name or type sent by the screen is never trusted
    private static String kindOf(byte[] b) {
        if (b.length > 3 && (b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xd8 && (b[2] & 0xff) == 0xff) {
            return "image/jpeg";
        }
        if (b.length > 8 && (b[0] & 0xff) == 0x89 && b[1] == 0x50 && b[2] == 0x4e && b[3] == 0x47 && b[4] == 0x0d
                && b[5] == 0x0a && b[6] == 0x1a && b[7] == 0x0a) {
            return "image/png";
        }
        if (b.length > 12 && new String(b, 0, 4, java.nio.charset.StandardCharsets.ISO_8859_1).equals("RIFF")
                && new String(b, 8, 4, java.nio.charset.StandardCharsets.ISO_8859_1).equals("WEBP")) {
            return "image/webp";
        }
        return null;
    }

    private static ApiException bad(String text) {
        return ApiException.message(400, text);
    }

    private static ApiException notFound(String text) {
        return ApiException.message(404, text);
    }
}
