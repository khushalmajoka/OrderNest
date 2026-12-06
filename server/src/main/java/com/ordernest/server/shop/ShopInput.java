package com.ordernest.server.shop;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsText;

import tools.jackson.databind.JsonNode;

/** A shop's own details: the same rules for the first set-up and for Settings. */
final class ShopInput {

    private static final int MAX_LOGO_CHARS = 300 * 1024;
    private static final Pattern LOGO = Pattern.compile("data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+");
    // spaces (as JavaScript counts them), dashes and brackets
    private static final Pattern PHONE_EXTRAS = Pattern.compile(
            "[\\t\\n\\x0B\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff\\-()]");
    private static final Pattern DIGITS = Pattern.compile("\\d{6,15}");

    private ShopInput() {
    }

    /** The checked, trimmed values. "logo" is only there when one was sent; "" means no logo. */
    static Map<String, Object> check(JsonNode body) {
        String name = text(body.get("name"));
        String phone = text(body.get("phone"));
        String category = text(body.get("category"));
        JsonNode sentAddress = body.get("address");
        String address = sentAddress == null || sentAddress.isNull() ? "" : text(sentAddress);

        if (name == null || name.isEmpty()) {
            throw bad("Please enter the shop name.");
        }
        if (name.length() > 100) {
            throw bad("Shop name is too long (100 letters at most).");
        }
        if (phone == null || phone.isEmpty()) {
            throw bad("Please enter the shop phone number.");
        }
        // a landline with an area code is fine: only a sensible length of number is asked for
        String digits = PHONE_EXTRAS.matcher(phone).replaceAll("");
        if (digits.startsWith("+")) {
            digits = digits.substring(1);
        }
        if (!DIGITS.matcher(digits).matches()) {
            throw bad("Phone number must have 6 to 15 digits.");
        }
        if (category == null || category.isEmpty() || category.length() > 60) {
            throw bad("Please choose the shop category.");
        }
        if (address == null || address.length() > 300) {
            throw bad("Address is too long (300 letters at most).");
        }

        Map<String, Object> values = new LinkedHashMap<>();
        values.put("name", name);
        values.put("phone", phone);
        values.put("category", category);
        values.put("address", address);

        JsonNode logo = body.get("logo");
        if (logo != null && !logo.isNull()) {
            if (!logo.isString()) {
                throw bad("The logo must be a picture.");
            }
            String picture = logo.stringValue();
            if (!picture.isEmpty()) {
                if (!LOGO.matcher(picture).matches()) {
                    throw bad("The logo must be a PNG, JPG, WEBP or GIF picture.");
                }
                if (picture.length() > MAX_LOGO_CHARS) {
                    throw bad("The logo picture is too big. Please choose a smaller one.");
                }
            }
            values.put("logo", picture);
        }
        return values;
    }

    private static String text(JsonNode value) {
        return value != null && value.isString() ? JsText.trim(value.stringValue()) : null;
    }

    private static ApiException bad(String message) {
        return ApiException.error(400, message);
    }
}
