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

/** Customers and Reports through the real address, with a throwaway database. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "JWT_SECRET=a-test-only-key!")
class CustomersReportsApiTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8.0");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("ordernest-test"));
    }

    private static final ObjectId OWNER = new ObjectId();
    private static final ObjectId HELPER = new ObjectId();
    private static final ObjectId PEEKER = new ObjectId();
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
                        .append("shopId", SHOP).append("permissions", new Document("createOrders", true)),
                new Document("_id", PEEKER).append("name", "Peeker").append("role", "staff").append("username", "p")
                        .append("shopId", SHOP).append("permissions", new Document("viewCustomers", true).append("viewReports", true))));
        mongo.getCollection("shops").insertOne(new Document("_id", SHOP).append("name", "Test Shop").append("owner", OWNER));
        Date now = new Date();
        Date old = new Date(now.getTime() - 3 * DAY);
        mongo.getCollection("orders").insertMany(List.of(
                // Asha: two orders, written with different phone formats
                order("A1", "Asha Verma", "+91 98765 43210", "Delivered", 1000, 200, now, "Shirt", 2, "Ravi"),
                order("A2", "Asha V", "9876543210", "Order Received", 500, 100, old, "Scarf", 1, "Ravi"),
                order("A3", "Meena Rao", "9123456789", "Cancelled", 900, 0, now, "Scarf", 5, "Sita"),
                order("A4", "", "", "Order Received", 300, 0, now, "Shirt", 1, "")));
    }

    private static Document order(String id, String customer, String phone, String status, int total, int advance, Date created,
            String product, int quantity, String executive) {
        return new Document("shop", SHOP).append("orderId", id).append("customerName", customer).append("phone", phone)
                .append("status", status).append("total", total).append("advance", advance).append("balance", total - advance)
                .append("createdAt", created).append("updatedAt", created).append("orderExecutive", executive)
                .append("lines", List.of(new Document("name", product).append("quantity", quantity).append("unitPrice", total / quantity)));
    }

    private HttpResponse<String> call(ObjectId who, String path) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + tokens.create(who)).GET().build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private JsonNode get(ObjectId who, String path) throws Exception {
        HttpResponse<String> response = call(who, path);
        assertEquals(200, response.statusCode(), response.body());
        return JSON.readTree(response.body());
    }

    @Test
    void customersAreGroupedByPhoneAndStaffNeedThePermission() throws Exception {
        assertEquals(403, call(HELPER, "/api/customers").statusCode());
        JsonNode d = get(OWNER, "/api/customers");
        assertEquals(3, d.get("customers").asInt()); // Asha (2 orders), Meena, and the order with no name or phone
        assertEquals(1, d.get("repeatCustomers").asInt());
        JsonNode asha = null;
        for (JsonNode c : d.get("items")) {
            if (c.get("orders").asInt() == 2) {
                asha = c;
            }
        }
        assertEquals("Asha Verma", asha.get("name").asString()); // the newest order's name
        assertEquals(1500, asha.get("total").asInt());
        assertEquals(1, asha.get("open").asInt());
        assertEquals(1, get(OWNER, "/api/customers?search=98765").get("matching").asInt());
        assertEquals(1, get(OWNER, "/api/customers?search=meena").get("matching").asInt());
    }

    private HttpResponse<String> post(ObjectId who, String path, String json) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + tokens.create(who)).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json)).build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    @Test
    void chipsCountTagsAndAddNameWork() throws Exception {
        // an old customer (away), and a phone whose orders have no name
        Date long_ago = new Date(System.currentTimeMillis() - 90 * DAY);
        mongo.getCollection("orders").insertMany(List.of(
                order("B1", "Old Timer", "9000000001", "Delivered", 200, 200, long_ago, "Mug", 1, ""),
                order("B2", "", "9333344444", "Order Received", 250, 0, new Date(), "Mug", 1, ""),
                order("B3", "", "+91 93333 44444", "Order Received", 250, 0, new Date(), "Mug", 1, "")));
        JsonNode d = get(OWNER, "/api/customers");
        assertEquals(1, d.get("counts").get("away").asInt());
        assertEquals(1, get(OWNER, "/api/customers?filter=away").get("matching").asInt());
        JsonNode noName = get(OWNER, "/api/customers?filter=no_name");
        // the order with no phone and no name, and the 93333 44444 phone
        assertEquals(2, noName.get("matching").asInt());
        JsonNode nameless = null;
        for (JsonNode c : noName.get("items")) {
            if (c.get("canAddName").asBoolean()) {
                nameless = c;
            }
        }
        String digits = nameless.get("phone").asString().replaceAll("[^0-9]", "");
        assertEquals("9333344444", digits.substring(digits.length() - 10));
        // staff who may not edit orders cannot add a name
        assertEquals(403, post(PEEKER, "/api/customers/name", "{\"phone\":\"9333344444\",\"name\":\"Kiran Shah\"}").statusCode());
        // refused: no phone, a bad name
        assertEquals(400, post(OWNER, "/api/customers/name", "{\"phone\":\"\",\"name\":\"Kiran Shah\"}").statusCode());
        assertEquals(400, post(OWNER, "/api/customers/name", "{\"phone\":\"9333344444\",\"name\":\"1234\"}").statusCode());
        // saved on both orders, written two ways
        HttpResponse<String> ok = post(OWNER, "/api/customers/name", "{\"phone\":\"9333344444\",\"name\":\"Kiran Shah\"}");
        assertEquals(200, ok.statusCode(), ok.body());
        assertEquals(2, JSON.readTree(ok.body()).get("changed").asInt());
        assertEquals(1, get(OWNER, "/api/customers?filter=no_name").get("matching").asInt());
        // a second time changes nothing and never replaces a name
        assertEquals(0, JSON.readTree(post(OWNER, "/api/customers/name", "{\"phone\":\"9333344444\",\"name\":\"Someone Else\"}").body()).get("changed").asInt());
        assertEquals(2L, mongo.getCollection("orders").countDocuments(new Document("customerName", "Kiran Shah")));
    }

    @Test
    void aPersonWithoutTheAmountsPowerGetsNoMoney() throws Exception {
        JsonNode customers = get(PEEKER, "/api/customers");
        assertFalse(customers.get("items").get(0).has("total"));
        JsonNode report = get(PEEKER, "/api/reports");
        assertFalse(report.get("summary").has("sales"));
        assertFalse(report.get("series").get(0).has("sales"));
        assertEquals(4, report.get("summary").get("orders").asInt());
    }

    @Test
    void reportAddsUpAndFillsEveryPeriod() throws Exception {
        assertEquals(403, call(HELPER, "/api/reports").statusCode());
        JsonNode r = get(OWNER, "/api/reports");
        JsonNode s = r.get("summary");
        assertEquals(4, s.get("orders").asInt());
        assertEquals(1, s.get("cancelled").asInt());
        assertEquals(1, s.get("delivered").asInt());
        assertEquals(1800, s.get("sales").asInt()); // 1000 + 500 + 300, the cancelled one left out
        assertEquals(30, r.get("series").size());
        long inSeries = 0;
        for (JsonNode p : r.get("series")) {
            inSeries += p.get("orders").asLong();
        }
        assertEquals(4, inSeries);
        assertEquals("Shirt", r.get("topProducts").get(0).get("name").asString());
        assertEquals("Ravi", r.get("byExecutive").get(0).get("name").asString());
        JsonNode months = get(OWNER, "/api/reports?by=month").get("series");
        assertTrue(months.size() >= 1 && months.size() <= 2);
        assertTrue(get(OWNER, "/api/reports?by=week").get("series").size() >= 4);
    }

    @Test
    void badDatesAreRefused() throws Exception {
        assertEquals(400, call(OWNER, "/api/reports?from=nope").statusCode());
        assertEquals(400, call(OWNER, "/api/reports?from=2026-12-05&to=2026-01-01").statusCode());
        assertEquals(400, call(OWNER, "/api/reports?from=2020-01-01&to=2026-01-01").statusCode());
    }
}
