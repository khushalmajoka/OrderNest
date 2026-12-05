package com.ordernest.e2e;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Makes the made-up shop for a test through the real server, the way the app would. */
final class Api {

    private static final HttpClient CLIENT = HttpClient.newHttpClient();
    private static final Pattern TOKEN = Pattern.compile("\"token\"\\s*:\\s*\"([^\"]+)\"");

    private Api() {
    }

    /** A shop owner with a shop, ready to log in. */
    record Owner(String email, String password, String shopName) {
    }

    static Owner newShopOwner(String tag) {
        String email = tag + "@example.invalid";
        String password = "Passw0rd!x1";
        String shopName = "Test Gallery " + tag;
        post("/api/auth/register", null, "{\"name\":\"Test Owner\",\"email\":\"" + email + "\",\"password\":\"" + password + "\"}", 201);
        String token = login(email, password);
        post("/api/shop/setup", token,
                "{\"name\":\"" + shopName + "\",\"phone\":\"9876500000\",\"category\":\"Gifts\",\"address\":\"Indore\"}", 201);
        return new Owner(email, password, shopName);
    }

    static String login(String identifier, String password) {
        String reply = post("/api/auth/login", null, "{\"identifier\":\"" + identifier + "\",\"password\":\"" + password + "\"}", 200);
        Matcher match = TOKEN.matcher(reply);
        if (!match.find()) {
            throw new IllegalStateException("No token in the login answer: " + reply);
        }
        return match.group(1);
    }

    /** Logs in and returns the login token (used to make test data through the server). */
    static String tokenOf(Owner owner) {
        return login(owner.email(), owner.password());
    }

    /** Makes an order straight through the server (when the order is not what the test is about). Returns its order ID. */
    static String createOrder(String token, String item, String customer, String phone, int total, int advance) {
        String reply = post("/api/orders/create", token, "{\"item\":\"" + item + "\",\"customerName\":\"" + customer + "\",\"phone\":\""
                + phone + "\",\"total\":" + total + ",\"advance\":" + advance + ",\"status\":\"Order Received\"}", 201);
        return firstText(reply, "orderId");
    }

    /** A product with one size and a price. Returns the product's ID. */
    static String createProduct(String token, String name, int price) {
        String reply = post("/api/products/families", token, "{\"name\":\"" + name + "\",\"sizes\":[{\"price\":" + price + "}]}", 201);
        Matcher match = Pattern.compile("\"family\"\\s*:\\s*\\{.*?\"_id\"\\s*:\\s*\"([^\"]+)\"", Pattern.DOTALL).matcher(reply);
        if (!match.find()) {
            throw new IllegalStateException("No product ID in: " + reply);
        }
        return match.group(1);
    }

    /** Switches the customer catalog on, shows one product in it, and returns the catalog link's token. */
    static String openCatalogWith(String token, String productId) {
        String reply = put("/api/catalog-settings", token, "{\"enabled\":true}");
        post("/api/catalog-settings/products", token, "{\"ids\":[\"" + productId + "\"],\"show\":true}", 200);
        return firstText(reply, "token");
    }

    /** A staff member with the given permissions, e.g. {"createOrders":true}. */
    static void createStaff(String token, String username, String permissionsJson) {
        post("/api/staff", token, "{\"name\":\"Test Staff\",\"username\":\"" + username
                + "\",\"password\":\"Passw0rd!x1\",\"permissions\":" + permissionsJson + "}", 201);
    }

    private static String firstText(String json, String key) {
        Matcher match = Pattern.compile("\"" + key + "\"\\s*:\\s*\"([^\"]+)\"").matcher(json);
        if (!match.find()) {
            throw new IllegalStateException("No \"" + key + "\" in: " + json);
        }
        return match.group(1);
    }

    private static String put(String path, String token, String json) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(Environment.API + path))
                    .header("Content-Type", "application/json").header("Authorization", "Bearer " + token)
                    .PUT(HttpRequest.BodyPublishers.ofString(json)).build();
            HttpResponse<String> reply = CLIENT.send(request, HttpResponse.BodyHandlers.ofString());
            if (reply.statusCode() != 200) {
                throw new IllegalStateException(path + " answered " + reply.statusCode() + ": " + reply.body());
            }
            return reply.body();
        } catch (IOException | InterruptedException e) {
            throw new IllegalStateException("Could not call " + path + ": " + e.getMessage(), e);
        }
    }

    private static String post(String path, String token, String json, int expected) {
        try {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(Environment.API + path))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json));
            if (token != null) {
                request.header("Authorization", "Bearer " + token);
            }
            HttpResponse<String> reply = CLIENT.send(request.build(), HttpResponse.BodyHandlers.ofString());
            if (reply.statusCode() != expected) {
                throw new IllegalStateException(path + " answered " + reply.statusCode() + ": " + reply.body());
            }
            return reply.body();
        } catch (IOException | InterruptedException e) {
            throw new IllegalStateException("Could not call " + path + ": " + e.getMessage(), e);
        }
    }
}
