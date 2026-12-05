package com.ordernest.server.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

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

/** The Dashboard numbers through the real address, with a throwaway database. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "JWT_SECRET=a-test-only-key!")
class DashboardApiTest {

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
    private static final long DAY = 86_400_000L;

    @LocalServerPort
    int port;

    @Autowired
    MongoTemplate mongo;

    @Autowired
    TokenService tokens;

    @BeforeEach
    void data() {
        for (String name : List.of("users", "shops", "orders")) {
            mongo.getCollection(name).deleteMany(new Document());
        }
        mongo.getCollection("users").insertMany(List.of(
                new Document("_id", OWNER).append("name", "Owner").append("role", "admin"),
                new Document("_id", HELPER).append("name", "Helper").append("role", "staff").append("username", "h")
                        .append("shopId", SHOP).append("permissions", new Document("createOrders", true))));
        mongo.getCollection("shops").insertOne(new Document("_id", SHOP).append("name", "Test Shop").append("owner", OWNER));
        Date now = new Date();
        Date old = new Date(now.getTime() - 10 * DAY);
        mongo.getCollection("orders").insertMany(List.of(
                order("A1", "Order Received", 1000, 400, now, now, new Date(now.getTime() - 2 * DAY), "Shirt", 2),
                order("A2", "Delivered", 500, 500, now, now, null, "Shirt", 1),
                order("A3", "Cancelled", 900, 0, now, now, null, "Scarf", 5),
                // open, made and last changed 10 days ago, delivery date passed
                order("A4", "In Progress", 300, 100, old, old, new Date(now.getTime() - 5 * DAY), "Scarf", 1)));
    }

    private static Document order(String id, String status, int total, int advance, Date created, Date updated, Date due,
            String product, int quantity) {
        Document order = new Document("shop", SHOP).append("orderId", id).append("status", status)
                .append("total", total).append("advance", advance).append("balance", total - advance)
                .append("createdAt", created).append("updatedAt", updated)
                .append("lines", List.of(new Document("name", product).append("quantity", quantity)));
        if (due != null) {
            order.append("expectedDeliveryDate", due);
        }
        return order;
    }

    private JsonNode get(ObjectId who) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/orders/shop/" + SHOP.toHexString() + "/dashboard"))
                .header("Authorization", "Bearer " + tokens.create(who)).GET().build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode(), response.body());
            return JSON.readTree(response.body());
        }
    }

    @Test
    void ownerSeesActionsNumbersAndCharts() throws Exception {
        JsonNode d = get(OWNER);
        JsonNode actions = d.get("actions");
        assertEquals(2, actions.get("open").asInt());
        assertEquals(2, actions.get("overdue").asInt());
        assertEquals(1, actions.get("untouched").asInt());
        // balance: A1 600 + A4 200 (A2 paid, A3 cancelled)
        assertEquals(800, actions.get("balance").asInt());
        assertEquals(2, actions.get("balanceOrders").asInt());
        assertEquals(3, d.get("today").get("orders").asInt());
        // sales leave out the cancelled order
        assertEquals(1500, d.get("today").get("sales").asInt());
        assertEquals(30, d.get("perDay").size());
        assertEquals(3, d.get("perDay").get(29).get("orders").asInt());
        assertEquals("Shirt", d.get("topProducts").get(0).get("name").asString());
        assertEquals(3, d.get("topProducts").get(0).get("quantity").asInt());
        assertTrue(d.get("byStatus").size() >= 3);
    }

    @Test
    void staffWithoutTheAmountsPowerGetsNoMoney() throws Exception {
        JsonNode d = get(HELPER);
        assertEquals(3, d.get("today").get("orders").asInt());
        assertFalse(d.get("actions").has("balance"));
        assertFalse(d.get("actions").has("balanceOrders"));
        assertFalse(d.get("today").has("sales"));
        assertFalse(d.get("perDay").get(29).has("sales"));
    }
}
