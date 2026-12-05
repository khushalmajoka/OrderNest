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
