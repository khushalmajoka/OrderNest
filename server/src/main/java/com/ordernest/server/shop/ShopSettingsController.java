package com.ordernest.server.shop;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsText;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/** The shop's settings. Each one changes only its own fields. */
@RestController
@RequestMapping("/api/shop/settings")
class ShopSettingsController {

    private static final Pattern TAG = Pattern.compile("\\{([^{}]*)\\}");

    private final Shops shops;
    private final UsageRecorder usage;

    ShopSettingsController(Shops shops, UsageRecorder usage) {
        this.shops = shops;
        this.usage = usage;
    }

    @AdminOnly
    @PutMapping("/status-colors")
    Map<String, Object> statusColors(Account account, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode sent = body.get("statusColors");
        if (sent == null || !sent.isObject()) {
            throw bad("Status colours are missing.");
        }
        // only known statuses, and only the two things that are stored
        Document clean = new Document();
        sent.properties().forEach(entry -> {
            String status = entry.getKey();
            JsonNode choice = entry.getValue();
            if (!ShopLists.ORDER_STATUSES.contains(status)) {
                throw bad("Unknown status: " + status);
            }
            JsonNode enabled = choice.get("enabled");
            JsonNode color = choice.get("color");
            if (enabled == null || !enabled.isBoolean() || color == null || !color.isString()
                    || !ShopLists.COLOR_NAMES.contains(color.stringValue())) {
                throw bad("Pick a valid colour for " + status + ".");
            }
            clean.put(status, new Document("enabled", enabled.booleanValue()).append("color", color.stringValue()));
        });

        Map<String, Object> update = new LinkedHashMap<>();
        update.put("statusColors", clean);
        // the main switches are optional; when sent they must be on or off
        for (String[] switchAndField : new String[][] { { "master", "colorMaster" }, { "row", "colorRow" }, { "strip", "colorStrip" } }) {
            JsonNode value = body.get(switchAndField[0]);
            if (value == null) {
                continue;
            }
            if (!value.isBoolean()) {
                throw bad("The " + switchAndField[0] + " switch must be on or off.");
            }
            update.put(switchAndField[1], value.booleanValue());
        }

        Document shop = save(account, update, Feature.SETTINGS_COLORS);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("statusColors", shop.get("statusColors"));
        answer.put("master", !Boolean.FALSE.equals(shop.get("colorMaster")));
        answer.put("row", !Boolean.FALSE.equals(shop.get("colorRow")));
        answer.put("strip", !Boolean.FALSE.equals(shop.get("colorStrip")));
        return answer;
    }

    // Only decides what is OFFERED when someone changes a status
    @AdminOnly
    @PutMapping("/statuses")
    Map<String, Object> statuses(Account account, HttpServletRequest request) {
        List<String> sent = texts(RequestBodies.of(request).get("hiddenStatuses"), "The list of switched-off statuses is missing.");
        sent.stream().filter(status -> !ShopLists.HIDEABLE_STATUSES.contains(status)).findFirst().ifPresent(status -> {
            throw bad("\"" + status + "\" cannot be switched off.");
        });
        return saveOne(account, "hiddenStatuses", List.copyOf(new LinkedHashSet<>(sent)), Feature.SETTINGS_STATUSES);
    }

    // Only decides when the app SHOWS the question. Nothing is ever sent by itself.
    @AdminOnly
    @PutMapping("/whatsapp-prompt")
    Map<String, Object> whatsappPrompt(Account account, HttpServletRequest request) {
        List<String> sent = texts(RequestBodies.of(request).get("statuses"), "The list of statuses is missing.");
        sent.stream().filter(status -> !ShopLists.ORDER_STATUSES.contains(status) || status.equals("Closed (old)"))
                .findFirst().ifPresent(status -> {
                    throw bad("\"" + status + "\" is not a status you can choose.");
                });
        return saveOne(account, "whatsappPromptStatuses", List.copyOf(new LinkedHashSet<>(sent)),
                Feature.SETTINGS_WHATSAPP_PROMPT);
    }

    @AdminOnly
    @PutMapping("/table-columns")
    Map<String, Object> tableColumns(Account account, HttpServletRequest request) {
        List<String> wanted = texts(RequestBodies.of(request).get("columns"), "Please send the list of columns.");
        wanted.stream().filter(key -> !ShopLists.TABLE_COLUMNS.contains(key)).findFirst().ifPresent(key -> {
            throw bad("Unknown column: " + key);
        });
        // a fixed order, no repeats, and the Order ID is always there
        List<String> columns = ShopLists.TABLE_COLUMNS.stream()
                .filter(key -> key.equals("orderId") || wanted.contains(key))
                .toList();
        return saveOne(account, "tableColumns", columns, Feature.SETTINGS_COLUMNS);
    }

    @AdminOnly
    @PutMapping("/slip")
    Map<String, Object> slip(Account account, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode fields = body.get("fields");
        if (fields == null || !fields.isObject()) {
            throw bad("Please send the slip fields.");
        }
        Document clean = new Document();
        fields.properties().forEach(entry -> {
            if (!ShopLists.SLIP_FIELDS.contains(entry.getKey())) {
                throw bad("Unknown slip field: " + entry.getKey());
            }
            if (!entry.getValue().isBoolean()) {
                throw bad(entry.getKey() + " must be on or off.");
            }
            clean.put(entry.getKey(), entry.getValue().booleanValue());
        });
        JsonNode note = body.get("note");
        if (note != null && !note.isString()) {
            throw bad("The note must be text.");
        }
        String text = note == null ? "" : note.stringValue();
        if (text.length() > 200) {
            throw bad("The note is too long (200 letters at most).");
        }

        Map<String, Object> update = new LinkedHashMap<>();
        update.put("slipFields", clean);
        update.put("slipNote", JsText.trim(text));
        Document shop = save(account, update, Feature.SETTINGS_SLIP);
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("slipFields", shop.get("slipFields"));
        answer.put("slipNote", shop.get("slipNote"));
        return answer;
    }

    // Only texts that differ from the app's own are sent; the whole set is replaced
    @AdminOnly
    @PutMapping("/whatsapp-messages")
    Map<String, Object> whatsappMessages(Account account, HttpServletRequest request) {
        JsonNode sent = RequestBodies.of(request).get("messages");
        if (sent == null || !sent.isObject()) {
            throw bad("Please send the messages.");
        }
        Document clean = new Document();
        sent.properties().forEach(language -> {
            if (!ShopLists.LANGUAGES.contains(language.getKey())) {
                throw bad("Unknown language: " + language.getKey());
            }
            if (!language.getValue().isObject()) {
                throw bad("Messages are in the wrong format.");
            }
            language.getValue().properties().forEach(message -> {
                String status = message.getKey();
                if (!ShopLists.ORDER_STATUSES.contains(status)) {
                    throw bad("Unknown status: " + status);
                }
                if (!message.getValue().isString()) {
                    throw bad("The message for " + status + " must be text.");
                }
                String text = JsText.trim(message.getValue().stringValue());
                if (text.isEmpty()) {
                    return; // empty = use the app's own text
                }
                if (text.length() > ShopLists.MESSAGE_MAX_LENGTH) {
                    throw bad("The message for " + status + " is too long (" + ShopLists.MESSAGE_MAX_LENGTH + " letters at most).");
                }
                Matcher tags = TAG.matcher(text);
                while (tags.find()) {
                    if (!ShopLists.MESSAGE_TAGS.contains(tags.group(1))) {
                        throw bad("Unknown tag {" + tags.group(1) + "} in the message for " + status + ".");
                    }
                }
                ((Document) clean.computeIfAbsent(language.getKey(), key -> new Document())).put(status, text);
            });
        });
        return saveOne(account, "whatsappMessages", clean, Feature.SETTINGS_WHATSAPP);
    }

    // The shop's own details, shown in the top bar and printed on delivery slips
    @AdminOnly
    @PutMapping("/profile")
    Map<String, Object> profile(Account account, HttpServletRequest request) {
        Map<String, Object> values = ShopInput.check(RequestBodies.of(request));
        return Map.of("shop", ShopView.of(save(account, values, Feature.SETTINGS_PROFILE)));
    }

    // Only decides which open orders are LISTED for a check
    @AdminOnly
    @PutMapping("/needs-review")
    Map<String, Object> needsReview(Account account, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        JsonNode enabled = body.get("enabled");
        if (enabled == null || !enabled.isBoolean()) {
            throw bad("Please choose on or off.");
        }
        JsonNode days = body.get("days");
        if (days == null || !days.isNumber() || days.doubleValue() != Math.floor(days.doubleValue())
                || days.doubleValue() < ShopLists.REVIEW_MIN_DAYS || days.doubleValue() > ShopLists.REVIEW_MAX_DAYS) {
            throw bad("Days must be a whole number from " + ShopLists.REVIEW_MIN_DAYS + " to " + ShopLists.REVIEW_MAX_DAYS + ".");
        }
        Document settings = new Document("enabled", enabled.booleanValue()).append("days", (int) days.doubleValue());
        save(account, Map.of("needsReview", settings), Feature.SETTINGS_NEEDS_REVIEW);
        return Map.of("needsReview", settings);
    }

    // Whether the note of a product is printed on the share picture
    @AdminOnly
    @PutMapping("/share-picture")
    Map<String, Object> sharePicture(Account account, HttpServletRequest request) {
        JsonNode productNote = RequestBodies.of(request).get("productNote");
        if (productNote == null || !productNote.isBoolean()) {
            throw bad("Please choose on or off.");
        }
        Document shop = save(account, Map.of("pictureProductNote", productNote.booleanValue()), Feature.SETTINGS_SHARE_PICTURE);
        return Map.of("pictureProductNote", shop.get("pictureProductNote"));
    }

    // The pincodes (or the first 3 to 5 digits of them) the shop delivers to. Used for the products marked "only my delivery area".
    @AdminOnly
    @PutMapping("/delivery-area")
    Map<String, Object> deliveryArea(Account account, HttpServletRequest request) {
        List<String> sent = texts(RequestBodies.of(request).get("areas"), "Please send the list of pincodes.");
        LinkedHashSet<String> areas = new LinkedHashSet<>();
        for (String typed : sent) {
            String digits = typed.replaceAll("\\s+", "");
            if (digits.isEmpty()) {
                continue;
            }
            if (!digits.matches("[1-9][0-9]{2,5}")) {
                throw bad("\"" + typed.trim() + "\" is not a pincode. Write 6 digits (a pincode) or the first 3 to 5 digits (an area).");
            }
            areas.add(digits);
        }
        if (areas.size() > 200) {
            throw bad("Up to 200 areas can be added.");
        }
        Document shop = shops.change(account.id(), Map.of("deliveryAreas", List.copyOf(areas)));
        return Map.of("deliveryAreas", shop.get("deliveryAreas"));
    }

    // "Same style for product names": on = new product names are written like on a shopping website (the default)
    @AdminOnly
    @PutMapping("/consistent-names")
    Map<String, Object> consistentNames(Account account, HttpServletRequest request) {
        JsonNode on = RequestBodies.of(request).get("on");
        if (on == null || !on.isBoolean()) {
            throw bad("Please choose on or off.");
        }
        Document shop = shops.change(account.id(), Map.of("consistentNames", on.booleanValue()));
        return Map.of("consistentNames", shop.get("consistentNames"));
    }

    // Where the SKU code of a product is shown. Only decides what the screens show.
    @AdminOnly
    @PutMapping("/sku")
    Map<String, Object> sku(Account account, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        Document clean = new Document();
        for (String place : ShopLists.SKU_PLACES) {
            JsonNode value = body.get(place);
            if (value == null || !value.isBoolean()) {
                throw bad("Please choose on or off for " + place + ".");
            }
            clean.put(place, value.booleanValue());
        }
        return saveOne(account, "skuShow", clean, Feature.SETTINGS_SKU);
    }

    private Document save(Account account, Map<String, Object> values, Feature feature) {
        Document shop = shops.change(account.id(), values);
        usage.count(account.shopId() != null ? account.shopId() : shop.getObjectId("_id"), account, feature);
        return shop;
    }

    private Map<String, Object> saveOne(Account account, String field, Object value, Feature feature) {
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put(field, save(account, Map.of(field, value), feature).get(field));
        return answer;
    }

    private static List<String> texts(JsonNode sent, String missing) {
        if (sent == null || !sent.isArray()) {
            throw bad(missing);
        }
        List<String> texts = new ArrayList<>();
        for (JsonNode item : sent) {
            if (!item.isString()) {
                throw bad(missing);
            }
            texts.add(item.stringValue());
        }
        return texts;
    }

    private static ApiException bad(String message) {
        return ApiException.error(400, message);
    }
}
