package com.ordernest.server.shop;

import java.util.LinkedHashMap;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.security.Account;
import com.ordernest.server.security.AdminOnly;
import com.ordernest.server.user.Users;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/** Setting up a shop, and reading your own. */
@RestController
@RequestMapping("/api/shop")
class ShopController {

    private final Shops shops;
    private final Users users;

    ShopController(Shops shops, Users users) {
        this.shops = shops;
        this.users = users;
    }

    @AdminOnly
    @PostMapping("/setup")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> setUp(Account account, HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        if (!JsValue.truthy(body.get("name")) || !JsValue.truthy(body.get("phone"))
                || !JsValue.truthy(body.get("category"))) {
            throw ApiException.error(400, "Shop name, phone and category are required");
        }
        Map<String, Object> values = ShopInput.check(body);
        if (shops.ownedBy(account.id()) != null) {
            throw ApiException.error(400, "Shop already setup for this user");
        }

        Document shop = new Document("_id", new ObjectId());
        shop.putAll(values);
        shop.append("owner", account.id())
                .append("isSetupComplete", true)
                .append("totalOrderCount", 0)
                .append("slipNote", "")
                .append("__v", 0);
        shops.insert(shop);
        users.linkShop(account.id(), shop.getObjectId("_id"));

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("message", "Shop setup complete");
        answer.put("shop", ShopView.of(shop));
        return answer;
    }

    // A person may only read their own shop (the developer working inside a shop
    // asks with their own id, and gets the shop they chose).
    @GetMapping("/{userId}")
    Map<String, Object> mine(Account account, @PathVariable String userId) {
        if (!account.devMode() && !userId.equals(account.id().toHexString())) {
            throw ApiException.error(403, "Forbidden");
        }
        // the owner's own shop, or the shop a staff member works for
        Document shop = account.isStaff()
                ? (account.shopId() == null ? null : shops.byId(account.shopId()))
                : shops.ownedBy(account.id());
        if (shop == null) {
            throw ApiException.error(404, "Shop not found");
        }

        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("shop", ShopView.of(shop));
        answer.put("account", seenByTheScreen(account)); // what this person may do
        return answer;
    }

    private static Map<String, Object> seenByTheScreen(Account account) {
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("id", account.id().toHexString());
        shown.put("role", account.role());
        shown.put("name", account.name());
        if (account.email() != null) {
            shown.put("email", account.email());
        }
        if (account.username() != null) {
            shown.put("username", account.username());
        }
        shown.put("permissions", account.permissions());
        shown.put("passwordChange", account.passwordChange());
        shown.put("isDeveloper", account.developer());
        shown.put("devMode", account.devMode());
        return shown;
    }
}
