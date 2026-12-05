package com.ordernest.server.activity;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Date;
import java.util.List;

import org.bson.Document;
import org.bson.types.ObjectId;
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

import com.ordernest.server.security.TokenService;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** "What did I do" through the real address, with a throwaway database. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "JWT_SECRET=a-test-only-key!")
class ActivityMineApiTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8.0");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("ordernest-test"));
    }

    private static final ObjectId OWNER = new ObjectId();
    private static final ObjectId HELPER = new ObjectId();
    private static final ObjectId SHOP = new ObjectId();
    private static final ObjectMapper JSON = new ObjectMapper();

    @LocalServerPort
    int port;

    @Autowired
    MongoTemplate mongo;

    @Autowired
    TokenService tokens;

    @BeforeEach
    void data() {
        for (String name : List.of("users", "shops", "activities")) {
            mongo.getCollection(name).deleteMany(new Document());
        }
        mongo.getCollection("users").insertMany(List.of(
                new Document("_id", OWNER).append("name", "Owner").append("role", "admin"),
                new Document("_id", HELPER).append("name", "Helper").append("role", "staff").append("username", "h")
                        .append("shopId", SHOP).append("permissions", new Document("createOrders", true))));
        mongo.getCollection("shops").insertOne(new Document("_id", SHOP).append("name", "Test Shop").append("owner", OWNER));
        mongo.getCollection("activities").insertMany(List.of(
                entry(HELPER, false, "order.create", "ORD-1", "Created order ORD-1 for Asha (\u20b99,999)"),
                entry(OWNER, false, "order.update", "ORD-2", "Edited order ORD-2"),
                entry(HELPER, true, "order.delete", "ORD-3", "Deleted by the developer")));
    }

    private static Document entry(ObjectId who, boolean byDeveloper, String action, String target, String summary) {
        return new Document("shop", SHOP).append("actor", new Document("id", who).append("name", "x"))
                .append("byDeveloper", byDeveloper).append("kind", "order").append("action", action)
                .append("targetLabel", target).append("summary", summary).append("createdAt", new Date());
    }

    private JsonNode mine(ObjectId who) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/activity/mine"))
                .header("Authorization", "Bearer " + tokens.create(who)).GET().build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode(), response.body());
            return JSON.readTree(response.body());
        }
    }

    @Test
    void staffSeeOnlyTheirOwnLinesAndNoAmounts() throws Exception {
        JsonNode items = mine(HELPER).get("items");
        assertEquals(1, items.size());
        assertEquals("Created order ORD-1", items.get(0).get("text").asString());
        assertFalse(items.toString().contains("9,999"));
    }

    @Test
    void theOwnerSeesTheirOwnLines() throws Exception {
        JsonNode items = mine(OWNER).get("items");
        assertEquals(1, items.size());
        assertEquals("Edited order ORD-2", items.get(0).get("text").asString());
    }
}
