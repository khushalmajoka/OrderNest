package com.ordernest.server.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mongodb.MongoDBContainer;

@Testcontainers
@SpringBootTest(properties = "JWT_SECRET=a-test-only-key!")
class IndexSetupTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8.0");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("ordernest-test"));
    }

    @Autowired
    MongoTemplate mongo;

    @Autowired
    IndexSetup setup;

    private List<String> names(String collection) {
        List<String> names = new ArrayList<>();
        mongo.getCollection(collection).listIndexes().forEach(i -> names.add(i.getString("name")));
        return names;
    }

    @Test
    void makesTheIndexesAndCanRunAgain() {
        assertEquals(0, setup.ensure());
        assertEquals(0, setup.ensure());
        assertTrue(names("orders").contains("shop_1_orderId_1"));
        assertTrue(names("products").contains("shop_1_nameKey_1"));
        Document ttl = mongo.getCollection("contactmessages").listIndexes()
                .into(new ArrayList<>()).stream().filter(i -> "createdAt_1".equals(i.getString("name"))).findFirst().orElseThrow();
        assertEquals(31536000L, ((Number) ttl.get("expireAfterSeconds")).longValue());
    }

    @Test
    void oldDuplicatesDoNotStopTheServer() {
        mongo.getCollection("categories").insertMany(List.of(
                new Document("shop", 1).append("nameKey", "a"), new Document("shop", 1).append("nameKey", "a")));
        assertEquals(1, setup.ensure());
        mongo.getCollection("categories").deleteMany(new Document());
    }
}
