package com.ordernest.server.contact;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mongodb.MongoDBContainer;

/** The Contact page's address, with a throwaway database. No login is needed. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = { "JWT_SECRET=a-test-only-key!", "MAIL_DRIVER=json" })
class ContactApiTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8.0");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("ordernest-test"));
    }

    @LocalServerPort
    int port;

    @Autowired
    MongoTemplate mongo;

    @BeforeEach
    void clean() {
        mongo.getCollection("contactmessages").deleteMany(new Document());
    }

    private HttpResponse<String> post(String ip, String json) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/contact"))
                .header("content-type", "application/json")
                .header("X-Forwarded-For", ip)
                .POST(HttpRequest.BodyPublishers.ofString(json)).build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private static String body(String type, String name, String email, String message, String website) {
        return "{\"type\":\"" + type + "\",\"name\":\"" + name + "\",\"email\":\"" + email
                + "\",\"message\":\"" + message + "\",\"website\":\"" + website + "\",\"page\":\"/shop/help\"}";
    }

    @Test
    void anyoneCanSendAndItIsSaved() throws Exception {
        HttpResponse<String> answer = post("10.1.0.1", body("bug", "Asha", "asha@example.com", "The button does nothing here", ""));
        assertEquals(201, answer.statusCode());
        assertEquals("{\"ok\":true}", answer.body());
        Document saved = mongo.getCollection("contactmessages").find().first();
        assertEquals("bug", saved.getString("type"));
        assertEquals("asha@example.com", saved.getString("email"));
        assertEquals("/shop/help", saved.getString("page"));
    }

    @Test
    void aRobotThatFillsTheHiddenBoxGetsOkAndNothingIsSaved() throws Exception {
        assertEquals(201, post("10.1.0.2", body("bug", "Bot", "bot@example.com", "Buy cheap things now please", "http://spam")).statusCode());
        assertEquals(0, mongo.getCollection("contactmessages").countDocuments());
    }

    @Test
    void badInputIsRefusedWithAClearText() throws Exception {
        assertEquals(400, post("10.1.0.3", body("hello", "A", "a@example.com", "A long enough message", "")).statusCode());
        assertEquals(400, post("10.1.0.3", body("bug", "", "a@example.com", "A long enough message", "")).statusCode());
        assertEquals(400, post("10.1.0.3", body("bug", "A", "not-an-email", "A long enough message", "")).statusCode());
        assertEquals(400, post("10.1.0.3", body("bug", "A", "a@example.com", "short", "")).statusCode());
        assertEquals(0, mongo.getCollection("contactmessages").countDocuments());
    }

    @Test
    void sixthMessageFromOneNetworkInAnHourIsRefused() throws Exception {
        for (int i = 0; i < 5; i++) {
            assertEquals(201, post("10.1.0.9", body("question", "Ravi", "ravi@example.com", "How do I add a product?", "")).statusCode());
        }
        assertEquals(429, post("10.1.0.9", body("question", "Ravi", "ravi@example.com", "How do I add a product?", "")).statusCode());
    }

    @Test
    void aBigBodyFromSomeoneNotLoggedInIsRefusedBeforeItIsRead() throws Exception {
        String big = body("bug", "A", "a@example.com", "x".repeat(70 * 1024), "");
        assertEquals(413, post("10.1.0.20", big).statusCode());
        assertEquals(0, mongo.getCollection("contactmessages").countDocuments());
    }
}
