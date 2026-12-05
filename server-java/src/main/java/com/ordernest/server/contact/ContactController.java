package com.ordernest.server.contact;

import java.util.Date;
import java.util.Map;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.HttpStatus;

import com.ordernest.server.common.ApiException;
import com.ordernest.server.common.JsText;
import com.ordernest.server.common.JsValue;
import com.ordernest.server.config.AppSettings;
import com.ordernest.server.mail.Mailer;
import com.ordernest.server.ratelimit.Limit;
import com.ordernest.server.ratelimit.RateLimited;
import com.ordernest.server.security.Public;
import com.ordernest.server.web.RequestBodies;

import tools.jackson.databind.JsonNode;

/**
 * The Contact page: anyone (logged in or not) can send a problem, a bug, a suggestion or a question.
 * The message is saved first (so it is never lost), then emailed to the support address.
 * Only plain text is kept. Nothing the sender typed goes into the email subject.
 */
@RestController
@RequestMapping("/api/contact")
class ContactController {

    static final Map<String, String> TYPES = Map.of(
            "problem", "Problem",
            "bug", "Bug",
            "suggestion", "Suggestion",
            "question", "Question");

    private static final Pattern EMAIL = Pattern.compile("^[^\\s@<>\"]{1,64}@[^\\s@<>\"]{1,190}\\.[^\\s@<>\"]{2,24}$");

    private final MongoTemplate mongo;
    private final Mailer mailer;
    private final AppSettings settings;

    ContactController(MongoTemplate mongo, Mailer mailer, AppSettings settings) {
        this.mongo = mongo;
        this.mailer = mailer;
        this.settings = settings;
    }

    @Public
    @RateLimited(Limit.CONTACT)
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> send(HttpServletRequest request) {
        JsonNode body = RequestBodies.of(request);
        // A hidden box that people never see: a robot fills it. Say "ok" and keep nothing.
        if (!JsText.trim(JsValue.string(body.get("website"))).isEmpty()) {
            return Map.of("ok", true);
        }
        String type = JsText.trim(JsValue.string(body.get("type"))).toLowerCase(java.util.Locale.ROOT);
        if (!TYPES.containsKey(type)) {
            throw ApiException.error(400, "Please choose what this is about.");
        }
        String name = JsText.collapse(JsValue.string(body.get("name")));
        if (name.isEmpty() || name.length() > 100) {
            throw ApiException.error(400, "Please type your name (100 letters at most).");
        }
        String email = JsText.trim(JsValue.string(body.get("email")));
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
            throw ApiException.error(400, "Please type a valid email address so we can reply.");
        }
        String message = JsText.trim(JsValue.string(body.get("message")));
        if (message.length() < 10 || message.length() > 2000) {
            throw ApiException.error(400, "Please write your message (10 to 2000 letters).");
        }
        String page = clip(JsValue.string(body.get("page")), 200);
        String shopName = clip(JsValue.string(body.get("shopName")), 100);

        mongo.getCollection("contactmessages").insertOne(new Document("type", type)
                .append("name", name).append("email", email).append("message", message)
                .append("page", page).append("shopName", shopName).append("createdAt", new Date()));

        if (mailer.isConfigured()) {
            mailer.sendLater(settings.supportEmail(), "OrderNest: " + TYPES.get(type) + " from the Contact page",
                    "Type: " + TYPES.get(type) + "\nName: " + name + "\nEmail (to reply): " + email
                            + (shopName.isEmpty() ? "" : "\nShop: " + shopName)
                            + (page.isEmpty() ? "" : "\nPage: " + page)
                            + "\n\n" + message + "\n");
        }
        return Map.of("ok", true);
    }

    private static String clip(String text, int max) {
        String clean = JsText.collapse(text);
        return clean.length() > max ? clean.substring(0, max) : clean;
    }
}
