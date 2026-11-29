package com.ordernest.server.common;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import tools.jackson.databind.JsonNode;

/** Judging and converting values the way the Node server (JavaScript) does. */
public final class JsValue {

    private JsValue() {
    }

    /** False for nothing sent, null, false, 0 and "". */
    public static boolean truthy(JsonNode value) {
        if (value == null || value.isNull() || value.isMissingNode()) {
            return false;
        }
        if (value.isBoolean()) {
            return value.booleanValue();
        }
        if (value.isNumber()) {
            return value.doubleValue() != 0;
        }
        return !value.isString() || !value.stringValue().isEmpty();
    }

    private static final Pattern DECIMAL = Pattern.compile("[+-]?(Infinity|(\\d+(\\.\\d*)?|\\.\\d+)([eE][+-]?\\d+)?)");
    private static final Pattern OTHER_BASE = Pattern.compile("0([xX][0-9a-fA-F]{1,13}|[oO][0-7]{1,17}|[bB][01]{1,52})");

    /** String(value ?? ""): nothing and null give "". */
    public static String string(JsonNode value) {
        if (value == null || value.isNull() || value.isMissingNode()) {
            return "";
        }
        if (value.isString()) {
            return value.stringValue();
        }
        if (value.isNumber()) {
            return JsJsonModule.number(value.doubleValue());
        }
        if (value.isBoolean()) {
            return String.valueOf(value.booleanValue());
        }
        if (value.isArray()) {
            List<String> parts = new ArrayList<>();
            value.forEach(item -> parts.add(string(item)));
            return String.join(",", parts);
        }
        return "[object Object]";
    }

    /** The same for a stored value. */
    public static String string(Object value) {
        return switch (value) {
            case null -> "";
            case Double number -> JsJsonModule.number(number);
            default -> value.toString();
        };
    }

    /** Number(value); NaN when it is not a number. Nothing sent is NaN, null is 0. */
    public static double number(JsonNode value) {
        if (value == null || value.isMissingNode()) {
            return Double.NaN;
        }
        if (value.isNull()) {
            return 0;
        }
        if (value.isNumber()) {
            return value.doubleValue();
        }
        if (value.isBoolean()) {
            return value.booleanValue() ? 1 : 0;
        }
        return value.isString() || value.isArray() ? fromText(string(value)) : Double.NaN;
    }

    /** The same for a stored value. */
    public static double number(Object value) {
        return switch (value) {
            case null -> Double.NaN;
            case Number number -> number.doubleValue();
            case Boolean yes -> yes ? 1 : 0;
            case String text -> fromText(text);
            default -> Double.NaN;
        };
    }

    private static double fromText(String typed) {
        String text = JsText.trim(typed);
        if (text.isEmpty()) {
            return 0;
        }
        if (OTHER_BASE.matcher(text).matches()) {
            int base = switch (Character.toLowerCase(text.charAt(1))) {
                case 'x' -> 16;
                case 'o' -> 8;
                default -> 2;
            };
            return Long.parseLong(text.substring(2), base);
        }
        return DECIMAL.matcher(text).matches() ? Double.parseDouble(text) : Double.NaN;
    }

    /** How the Node server stores a number: whole ones as whole, the rest with decimals. */
    public static Number stored(double value) {
        if (value == Math.rint(value) && value >= Integer.MIN_VALUE && value <= Integer.MAX_VALUE) {
            return (int) value;
        }
        return value;
    }
}
