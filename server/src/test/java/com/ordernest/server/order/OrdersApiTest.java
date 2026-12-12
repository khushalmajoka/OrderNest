package com.ordernest.server.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;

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

import com.mongodb.client.model.IndexOptions;
import com.ordernest.server.security.TokenService;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Orders through the real addresses, with a throwaway database. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "JWT_SECRET=a-test-only-key!")
class OrdersApiTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8.0");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("ordernest-test"));
    }

    private static final ObjectId OWNER = new ObjectId();
    private static final ObjectId HELPER = new ObjectId();
    private static final ObjectId OTHER = new ObjectId();
    private static final ObjectId SHOP = new ObjectId();
    private static final ObjectId OTHER_SHOP = new ObjectId();
    private static final ObjectMapper JSON = new ObjectMapper();

    @LocalServerPort
    int port;

    @Autowired
    MongoTemplate mongo;

    @Autowired
    TokenService tokens;

    @BeforeEach
    void shops() {
        for (String name : List.of("users", "shops", "orders")) {
            mongo.getCollection(name).deleteMany(new Document());
        }
        // the live database has this index; the server itself never creates one
        mongo.getCollection("orders").createIndex(new Document("shop", 1).append("orderId", 1), new IndexOptions().unique(true));
        mongo.getCollection("users").insertMany(List.of(
                new Document("_id", OWNER).append("name", "Owner").append("role", "admin"),
                new Document("_id", HELPER).append("name", "Helper").append("role", "staff").append("username", "h")
                        .append("shopId", SHOP).append("permissions", new Document("createOrders", true).append("editOrders", true)),
                new Document("_id", OTHER).append("name", "Other").append("role", "admin")));
        mongo.getCollection("shops").insertMany(List.of(
                new Document("_id", SHOP).append("name", "Test Shop").append("phone", "9000000000").append("owner", OWNER),
                new Document("_id", OTHER_SHOP).append("name", "Next Door").append("owner", OTHER)));
    }

    private record Answer(int status, JsonNode body) {
    }

    private Answer send(String method, String path, ObjectId who, String body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        if (who != null) {
            request.header("Authorization", "Bearer " + tokens.create(who));
        }
        try (HttpClient client = HttpClient.newHttpClient()) {
            HttpResponse<String> response = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
            return new Answer(response.statusCode(), JSON.readTree(response.body()));
        }
    }

    private JsonNode create(ObjectId who, String body) throws Exception {
        Answer answer = send("POST", "/api/orders/create", who, body);
        assertEquals(201, answer.status(), String.valueOf(answer.body()));
        return answer.body().get("order");
    }

    @Test
    void ordersMadeAtTheSameMomentGetDifferentNumbersWithNoGap() throws Exception {
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<JsonNode>> made = new ArrayList<>();
            for (int i = 0; i < 30; i++) {
                made.add(pool.submit(() -> create(OWNER, "{\"item\":\"x\",\"total\":1}")));
            }
            for (Future<JsonNode> order : made) {
                order.get();
            }
        }
        List<Integer> numbers = new ArrayList<>();
        mongo.getCollection("orders").find()
                .forEach(o -> numbers.add(Integer.parseInt(o.getString("orderId").split("-")[2])));
        assertEquals(IntStream.rangeClosed(1, 30).boxed().toList(), numbers.stream().sorted().toList());
    }

    @Test
    void staffWithoutTheRightNeitherSeeNorChangeMoney() throws Exception {
        String id = create(OWNER, "{\"item\":\"Frame\",\"total\":500,\"advance\":100}").get("_id").stringValue();
        Answer edit = send("PUT", "/api/orders/" + id, HELPER, "{\"total\":1,\"advance\":1,\"status\":\"Delivered\"}");
        assertEquals(200, edit.status());
        assertFalse(edit.body().get("order").has("total"));
        Document stored = mongo.getCollection("orders").find().first();
        assertEquals(500, stored.get("total"));
        assertEquals("Delivered", stored.get("status"));
        JsonNode list = send("GET", "/api/orders/shop/" + SHOP.toHexString(), HELPER, null).body();
        assertFalse(list.get("orders").get(0).has("balance"));
    }

    @Test
    void aShopCannotTouchAnotherShopsOrders() throws Exception {
        String id = create(OWNER, "{\"item\":\"Frame\",\"total\":5}").get("_id").stringValue();
        assertEquals(404, send("DELETE", "/api/orders/" + id, OTHER, null).status());
        assertEquals(404, send("PUT", "/api/orders/" + id, OTHER, "{\"total\":1}").status());
        assertEquals(403, send("GET", "/api/orders/shop/" + SHOP.toHexString(), OTHER, null).status());
        assertEquals(1, mongo.getCollection("orders").countDocuments());
    }

    @Test
    void onlyTheAdminCanCloseAnOrderAsOld() throws Exception {
        Answer refused = send("POST", "/api/orders/create", HELPER, "{\"item\":\"x\",\"total\":1,\"status\":\"Closed (old)\"}");
        assertEquals(403, refused.status());
        create(OWNER, "{\"item\":\"x\",\"total\":1,\"status\":\"Closed (old)\"}");
    }

    @Test
    void trackingNeedsTheRightPhoneAndNeverShowsMoney() throws Exception {
        String number = create(OWNER, "{\"item\":\"Mug\",\"phone\":\"9876543210\",\"total\":900}").get("orderId").stringValue();
        JsonNode wrong = send("POST", "/api/orders/track", null, "{\"orderId\":\"" + number + "\",\"phone\":\"9876500000\"}").body();
        assertEquals(0, wrong.get("orders").size());
        JsonNode right = send("POST", "/api/orders/track", null,
                "{\"orderId\":\"" + number.toLowerCase() + "\",\"phone\":\"+91 98765 43210\"}").body().get("orders");
        assertEquals(1, right.size());
        assertEquals("Test Shop", right.get(0).get("shopName").stringValue());
        assertTrue(!right.get(0).has("total") && !right.get(0).has("phone"));
    }

    @Test
    void notesAreSavedSearchedAndNeverShownWhenTracking() throws Exception {
        JsonNode made = create(HELPER, "{\"item\":\"Mug\",\"phone\":\"9876543210\",\"total\":9,\"notes\":\"pink ribbon\"}");
        String id = made.get("_id").stringValue();
        assertEquals("pink ribbon", made.get("notes").stringValue());
        JsonNode found = send("GET", "/api/orders/shop/" + SHOP.toHexString() + "?search=ribbon", OWNER, null).body();
        assertEquals(1, found.get("orders").size());
        assertEquals(200, send("PUT", "/api/orders/" + id, HELPER, "{\"notes\":\"call first\",\"total\":9}").status());
        assertEquals("call first", mongo.getCollection("orders").find().first().get("notes"));
        assertEquals(400, send("PUT", "/api/orders/" + id, OWNER, "{\"total\":9,\"notes\":\"" + "x".repeat(501) + "\"}").status());
        assertEquals(400, send("PUT", "/api/orders/" + id, OWNER, "{\"total\":9,\"notes\":[1]}").status());
        JsonNode tracked = send("POST", "/api/orders/track", null,
                "{\"orderId\":\"" + made.get("orderId").stringValue() + "\",\"phone\":\"9876543210\"}").body().get("orders");
        assertFalse(tracked.get(0).has("notes"));
    }

    @Test
    void aNumberFromAPaperSlipCanBeTypedAndTheCounterOnlyMovesForward() throws Exception {
        assertEquals(1, send("GET", "/api/orders/next-number", HELPER, null).body().get("next").intValue());
        // jump ahead: a new order, counting goes on from there
        assertTrue(create(HELPER, "{\"item\":\"x\",\"total\":1,\"orderNumber\":500}").get("orderId").stringValue().contains("-500-"));
        assertEquals(501, send("GET", "/api/orders/next-number", OWNER, null).body().get("next").intValue());
        // an older slip, with its own day: the counter stays
        JsonNode old = create(HELPER,
                "{\"item\":\"y\",\"total\":1,\"orderNumber\":\"487\",\"orderDate\":\"2026-01-05\",\"status\":\"Delivered\"}");
        assertEquals("ORD-20260105-487-1", old.get("orderId").stringValue());
        assertTrue(old.get("createdAt").stringValue().startsWith("2026-01-0"));
        assertEquals("Delivered", old.get("status").stringValue());
        assertTrue(create(OWNER, "{\"item\":\"z\",\"total\":1}").get("orderId").stringValue().contains("-501-"));
        // a used number is refused, whatever day it was
        Answer used = send("POST", "/api/orders/create", OWNER, "{\"item\":\"x\",\"total\":1,\"orderNumber\":487}");
        assertEquals(409, used.status());
        assertTrue(used.body().get("message").stringValue().contains("ORD-20260105-487-1"));
        for (String wrong : List.of("\"orderNumber\":0", "\"orderNumber\":\"12a\"", "\"orderNumber\":9,\"orderDate\":\"2999-01-01\"",
                "\"orderNumber\":9,\"orderDate\":\"soon\"")) {
            assertEquals(400, send("POST", "/api/orders/create", OWNER, "{\"item\":\"x\",\"total\":1," + wrong + "}").status(), wrong);
        }
    }

    @Test
    void onlyTheAdminSetsTheNextNumberAndUsedNumbersAreSkipped() throws Exception {
        assertEquals(403, send("PUT", "/api/orders/next-number", HELPER, "{\"next\":10}").status());
        create(OWNER, "{\"item\":\"x\",\"total\":1,\"orderNumber\":11}");
        assertEquals(409, send("PUT", "/api/orders/next-number", OWNER, "{\"next\":11}").status());
        assertEquals(400, send("PUT", "/api/orders/next-number", OWNER, "{}").status());
        assertEquals(200, send("PUT", "/api/orders/next-number", OWNER, "{\"next\":10}").status());
        assertTrue(create(OWNER, "{\"item\":\"x\",\"total\":1}").get("orderId").stringValue().contains("-10-"));
        // 11 is taken: it is stepped over
        assertEquals(12, send("GET", "/api/orders/next-number", OWNER, null).body().get("next").intValue());
        assertTrue(create(OWNER, "{\"item\":\"x\",\"total\":1}").get("orderId").stringValue().contains("-12-"));
    }

    private String missing() throws Exception {
        return send("GET", "/api/orders/missing-numbers", HELPER, null).body().get("numbers").toString();
    }

    @Test
    void numbersJumpedOverAreAskedAboutUntilFilledOrMarkedUnused() throws Exception {
        create(OWNER, "{\"item\":\"x\",\"total\":1}");
        assertEquals("[]", missing()); // nothing was jumped yet
        create(OWNER, "{\"item\":\"x\",\"total\":1,\"orderNumber\":6}");
        assertEquals("[2,3,4,5]", missing());
        create(HELPER, "{\"item\":\"x\",\"total\":1,\"orderNumber\":3,\"orderDate\":\"2026-01-05\"}");
        assertEquals(200, send("PUT", "/api/orders/missing-numbers", OWNER, "{\"unused\":4}").status());
        assertEquals("[2,5]", missing());
        assertEquals(403, send("PUT", "/api/orders/missing-numbers", HELPER, "{\"all\":true}").status());
        assertEquals(400, send("PUT", "/api/orders/missing-numbers", OWNER, "{}").status());
        send("PUT", "/api/orders/next-number", OWNER, "{\"next\":9}");
        assertEquals("[2,5,7,8]", missing());
        send("PUT", "/api/orders/missing-numbers", OWNER, "{\"all\":true}");
        assertEquals("[]", missing());
        send("PUT", "/api/orders/missing-numbers", OWNER, "{\"from\":5}");
        assertEquals("[5,7,8]", missing());
    }
}
