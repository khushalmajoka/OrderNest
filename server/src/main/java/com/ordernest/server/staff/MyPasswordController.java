package com.ordernest.server.staff;

import java.util.Date;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.activity.ActivityLog;
import com.ordernest.server.common.ApiException;
import com.ordernest.server.ratelimit.Limit;
import com.ordernest.server.ratelimit.RateLimited;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.Passwords;
import com.ordernest.server.security.StaffOnly;
import com.ordernest.server.user.UserEdit;
import com.ordernest.server.user.Users;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/** Staff, about their own password: they ask, the admin approves, then they change it. */
@RestController
@RequestMapping("/api/staff/me")
class MyPasswordController {

    private final Users users;
    private final Passwords passwords;
    private final ActivityLog activity;

    MyPasswordController(Users users, Passwords passwords, ActivityLog activity) {
        this.users = users;
        this.passwords = passwords;
        this.activity = activity;
    }

    @StaffOnly
    @PostMapping("/password-request")
    Map<String, Object> ask(Account account) {
        UserEdit me = users.byId(account.id()).orElseThrow();
        Document current = StaffRules.passwordChange(me.stored());
        if ("requested".equals(StaffRules.status(current))) {
            throw ApiException.error(400, "You already asked. Please wait for your admin.");
        }
        if (StaffRules.approvedNow(current)) {
            throw ApiException.error(400, "Your admin already approved. You can change it now.");
        }

        Document change = new Document("status", "requested").append("requestedAt", new Date());
        me.set("passwordChange", change);
        users.save(me);
        record(account, me.stored(), "staff.password_requested", " asked to change their password");

        return Map.of("passwordChange", StaffRules.shownPasswordChange(new Document("passwordChange", change)));
    }

    @StaffOnly
    @RateLimited(Limit.STAFF_PASSWORD)
    @PostMapping("/password")
    Map<String, Object> change(Account account, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        UserEdit me = users.byId(account.id()).orElseThrow();
        if (!StaffRules.approvedNow(StaffRules.passwordChange(me.stored()))) {
            throw ApiException.error(403, "Your admin has not approved a password change. Ask for approval first.");
        }

        String wanted = StaffRules.requirePassword(body.get("newPassword"));
        JsonNode current = body.get("currentPassword");
        if (current == null || !current.isString()
                || !passwords.matches(current.stringValue(), me.stored().getString("password"))) {
            throw ApiException.error(400, "Your current password is not right.");
        }
        if (wanted.equals(current.stringValue())) {
            throw ApiException.error(400, "The new password must be different.");
        }

        me.set("password", passwords.hash(wanted));
        me.set("passwordChangedAt", new Date());
        me.set("passwordChange", new Document("status", "none"));
        users.save(me);
        record(account, me.stored(), "staff.password_changed", " changed their password");

        return Map.of("message", "Password changed. Please login again.");
    }

    private void record(Account account, Document me, String action, String did) {
        String name = me.getString("name");
        activity.add(account, account.shopId(), "staff", action, name,
                name + " (@" + me.getString("username") + ")" + did, List.of());
    }
}
