package com.ordernest.server.staff;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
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
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.security.CurrentShop;
import com.ordernest.server.security.NeedsShop;
import com.ordernest.server.security.Passwords;
import com.ordernest.server.security.Permission;
import com.ordernest.server.usage.Feature;
import com.ordernest.server.usage.UsageRecorder;
import com.ordernest.server.user.UserEdit;
import com.ordernest.server.user.Users;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/** The admin's staff accounts: make them, give powers, decide about their password. */
@RestController
@RequestMapping("/api/staff")
class StaffController {

    private static final Map<Permission, String> POWER_LABELS = Map.of(
            Permission.CREATE_ORDERS, "Create orders",
            Permission.EDIT_ORDERS, "Edit orders",
            Permission.DELETE_ORDERS, "Delete orders",
            Permission.SHARE_SLIP, "Delivery slip and Share",
            Permission.VIEW_AMOUNTS, "See amounts (Total, Advance, Balance)",
            Permission.MANAGE_PRODUCTS, "Manage products");

    private static final String TAKEN = "This username is taken. Please choose another.";

    private final Users users;
    private final Passwords passwords;
    private final ActivityLog activity;
    private final UsageRecorder usage;

    StaffController(Users users, Passwords passwords, ActivityLog activity, UsageRecorder usage) {
        this.users = users;
        this.passwords = passwords;
        this.activity = activity;
        this.usage = usage;
    }

    @NeedsShop
    @AdminOnly
    @GetMapping
    Map<String, Object> list(CurrentShop shop) {
        return Map.of("staff", users.staffOf(shop.id()).stream().map(StaffRules::view).toList());
    }

    @NeedsShop
    @AdminOnly
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> create(Account account, CurrentShop shop, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        String name = text(body, "name");
        String username = text(body, "username") == null ? ""
                : JsText.trim(text(body, "username")).toLowerCase(Locale.ROOT);

        if (name == null || JsText.trim(name).isEmpty()) {
            throw bad("Please enter the staff member's name.");
        }
        if (!StaffRules.USERNAME.matcher(username).matches()) {
            throw bad("Username must be 3 to 30 letters, numbers, dots, dashes or underscores.");
        }
        String password = StaffRules.requirePassword(body.get("password"));
        if (users.countStaff(shop.id()) >= StaffRules.MAX_STAFF) {
            throw bad("You can add at most " + StaffRules.MAX_STAFF + " staff.");
        }
        if (users.usernameTaken(username)) {
            throw bad(TAKEN);
        }

        Document staff;
        try {
            staff = users.insertStaff(JsText.trim(name), username, passwords.hash(password), shop.id(),
                    sentPowers(body.get("permissions")));
        } catch (DuplicateKeyException e) {
            throw bad(TAKEN);
        }
        record(account, shop, "staff.create", staff, "Added staff " + who(staff), List.of());
        return Map.of("staff", StaffRules.view(staff));
    }

    @NeedsShop
    @AdminOnly
    @PutMapping("/{id}")
    Map<String, Object> update(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        UserEdit edit = find(id, shop);
        Document before = edit.stored();
        JsonNode body = RequestBodies.of(request);

        String name = before.getString("name");
        Map<String, Boolean> powers = StaffRules.powers(before.get("permissions"));
        boolean active = !Boolean.FALSE.equals(before.get("active"));
        Document after = new Document(before);

        if (body.has("name")) {
            String sent = text(body, "name");
            if (sent == null || JsText.trim(sent).isEmpty()) {
                throw bad("Name cannot be empty.");
            }
            after.put("name", JsText.trim(sent));
        }
        if (body.has("permissions")) {
            after.put("permissions", new Document(sentPowers(body.get("permissions"))));
        }
        if (body.has("active")) {
            if (!body.get("active").isBoolean()) {
                throw bad("Active must be true or false.");
            }
            after.put("active", body.get("active").booleanValue());
        }
        // only what really changed is written
        for (String field : List.of("name", "permissions", "active")) {
            if (!Objects.equals(before.get(field), after.get(field))) {
                edit.set(field, after.get(field));
            }
        }
        users.save(edit);

        // what this change did, for the Activity history
        List<Change> changes = new ArrayList<>();
        if (!Objects.equals(after.getString("name"), name)) {
            changes.add(new Change("Name", name, after.getString("name")));
        }
        Map<String, Boolean> now = StaffRules.powers(after.get("permissions"));
        for (Permission permission : Permission.values()) {
            boolean was = powers.get(permission.key());
            boolean is = now.get(permission.key());
            if (was != is) {
                changes.add(new Change(POWER_LABELS.get(permission), onOff(was), onOff(is)));
            }
        }
        boolean activeNow = !Boolean.FALSE.equals(after.get("active"));
        if (activeNow != active) {
            changes.add(new Change("Account", onOff(active), onOff(activeNow)));
        }
        if (!changes.isEmpty()) {
            record(account, shop, "staff.update", after, "Changed staff " + who(after), changes);
        } else {
            usage.count(shop.id(), account, Feature.STAFF_MANAGE);
        }
        return Map.of("staff", StaffRules.view(after));
    }

    @NeedsShop
    @AdminOnly
    @DeleteMapping("/{id}")
    Map<String, Object> delete(Account account, CurrentShop shop, @PathVariable String id) {
        UserEdit staff = find(id, shop);
        users.delete(staff.id());
        record(account, shop, "staff.delete", staff.stored(), "Removed staff " + who(staff.stored()), List.of());
        return Map.of("message", "Staff member removed.");
    }

    // The admin sets a password directly
    @NeedsShop
    @AdminOnly
    @PutMapping("/{id}/password")
    Map<String, Object> setPassword(Account account, CurrentShop shop, @PathVariable String id, HttpServletRequest request) {
        String password = StaffRules.requirePassword(RequestBodies.of(request).get("password"));
        UserEdit edit = find(id, shop);

        Document after = new Document(edit.stored());
        after.put("passwordChange", new Document("status", "none"));
        edit.set("password", passwords.hash(password));
        edit.set("passwordChangedAt", new Date()); // logs them out everywhere
        edit.set("passwordChange", after.get("passwordChange"));
        users.save(edit);

        record(account, shop, "staff.password_set", after, "Set a new password for staff " + who(after), List.of());
        return Map.of("staff", StaffRules.view(after));
    }

    @NeedsShop
    @AdminOnly
    @PostMapping("/{id}/password-request/approve")
    Map<String, Object> approve(Account account, CurrentShop shop, @PathVariable String id) {
        return decide(account, shop, id, true);
    }

    @NeedsShop
    @AdminOnly
    @PostMapping("/{id}/password-request/deny")
    Map<String, Object> deny(Account account, CurrentShop shop, @PathVariable String id) {
        return decide(account, shop, id, false);
    }

    private Map<String, Object> decide(Account account, CurrentShop shop, String id, boolean approve) {
        UserEdit edit = find(id, shop);
        Document asked = StaffRules.passwordChange(edit.stored());
        if (!"requested".equals(StaffRules.status(asked))) {
            throw bad("There is no password request to answer.");
        }
        Document change = new Document("status", approve ? "approved" : "none");
        if (approve) {
            if (asked.containsKey("requestedAt")) {
                change.append("requestedAt", asked.get("requestedAt"));
            }
            change.append("approvedUntil", Date.from(Instant.now().plus(Duration.ofHours(StaffRules.APPROVAL_HOURS))));
        }
        edit.set("passwordChange", change);
        users.save(edit);

        Document after = new Document(edit.stored());
        after.put("passwordChange", change);
        record(account, shop, approve ? "staff.password_approved" : "staff.password_denied", after,
                (approve ? "Approved" : "Denied") + " the password change for staff " + who(after), List.of());
        return Map.of("staff", StaffRules.view(after));
    }

    private UserEdit find(String id, CurrentShop shop) {
        return users.staffMember(Ids.parse(id), shop.id())
                .orElseThrow(() -> ApiException.error(404, "Staff member not found."));
    }

    /** One line of history, and one use of staff management counted. */
    private void record(Account account, CurrentShop shop, String action, Document staff, String summary,
            List<Change> changes) {
        activity.add(account, shop.id(), "staff", action, staff.getString("name"), summary, changes);
        usage.count(shop.id(), account, Feature.STAFF_MANAGE);
    }

    // The Node server fails on "permissions": null rather than taking every power away
    private static Map<String, Boolean> sentPowers(JsonNode sent) {
        if (sent != null && sent.isNull()) {
            throw ApiException.failure(500, "Something went wrong. Please try again.");
        }
        Document powers = new Document();
        if (sent != null && sent.isObject()) {
            sent.properties().forEach(entry -> powers.put(entry.getKey(), JsValue.truthy(entry.getValue())));
        }
        return StaffRules.powers(powers);
    }

    private static String who(Document staff) {
        return staff.getString("name") + " (@" + staff.getString("username") + ")";
    }

    private static String onOff(boolean on) {
        return on ? "on" : "off";
    }

    private static String text(JsonNode body, String name) {
        JsonNode value = body.get(name);
        return value != null && value.isString() ? value.stringValue() : null;
    }

    private static ApiException bad(String message) {
        return ApiException.error(400, message);
    }
}
