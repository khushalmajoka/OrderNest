package com.ordernest.server.common;

import tools.jackson.databind.JsonNode;

/** Judging sent values the way the Node server (JavaScript) does. */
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
}
