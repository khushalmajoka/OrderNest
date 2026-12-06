package com.ordernest.server.staff;

import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

import org.bson.Document;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.security.Permission;

import tools.jackson.databind.JsonNode;

/** The numbers, checks and shown shape of a staff account. */
final class StaffRules {

    static final Pattern USERNAME = Pattern.compile("[a-z0-9._-]{3,30}");
    static final int MAX_STAFF = 20;
    static final int APPROVAL_HOURS = 24;
    private static final int MIN_PASSWORD = 8;
    private static final int MAX_PASSWORD = 72;

    private StaffRules() {
    }

    static String requirePassword(JsonNode sent) {
        if (sent == null || !sent.isString() || sent.stringValue().length() < MIN_PASSWORD
                || sent.stringValue().length() > MAX_PASSWORD) {
            throw ApiException.error(400, "Password must be " + MIN_PASSWORD + " to " + MAX_PASSWORD + " characters.");
        }
        return sent.stringValue();
    }

    /** Only the known powers, each on or off. */
    static Map<String, Boolean> powers(Object saved) {
        Document group = saved instanceof Document d ? d : new Document();
        Map<String, Boolean> powers = new LinkedHashMap<>();
        for (Permission permission : Permission.values()) {
            powers.put(permission.key(), Permission.isOn(group.get(permission.key())));
        }
        return powers;
    }

    static Document passwordChange(Document user) {
        return user.get("passwordChange") instanceof Document change ? change : new Document();
    }

    static String status(Document change) {
        return change.get("status") instanceof String status && !status.isEmpty() ? status : "none";
    }

    /** Approved, and still inside the time given. */
    static boolean approvedNow(Document change) {
        return "approved".equals(status(change)) && change.get("approvedUntil") instanceof Date until
                && until.after(new Date());
    }

    static Map<String, Object> shownPasswordChange(Document user) {
        Document change = passwordChange(user);
        boolean expired = "approved".equals(status(change)) && change.get("approvedUntil") instanceof Date until
                && until.before(new Date());
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("status", expired ? "none" : status(change));
        if (change.containsKey("requestedAt")) {
            shown.put("requestedAt", change.get("requestedAt"));
        }
        if (change.containsKey("approvedUntil")) {
            shown.put("approvedUntil", change.get("approvedUntil"));
        }
        return shown;
    }

    /** What the admin screen needs to know (never the password fingerprint). */
    static Map<String, Object> view(Document user) {
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("_id", user.getObjectId("_id"));
        shown.put("name", user.get("name"));
        if (user.containsKey("username")) {
            shown.put("username", user.get("username"));
        }
        shown.put("active", !Boolean.FALSE.equals(user.get("active")));
        shown.put("permissions", powers(user.get("permissions")));
        shown.put("passwordChange", shownPasswordChange(user));
        if (user.containsKey("createdAt")) {
            shown.put("createdAt", user.get("createdAt"));
        }
        return shown;
    }
}
