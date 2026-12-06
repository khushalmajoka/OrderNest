package com.ordernest.server.developer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Date;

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

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = { "JWT_SECRET=a-test-only-key!", "DEVELOPER_EMAILS=dev@example.test" })
class BackupNoteApiTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:8.0");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.mongodb.uri", () -> MONGO.getReplicaSetUrl("ordernest-test"));
    }

    private static final ObjectId DEV = new ObjectId();
    private static final ObjectId OWNER = new ObjectId();

    @LocalServerPort
    int port;
    @Autowired
    MongoTemplate mongo;
    @Autowired
    TokenService tokens;

    @BeforeEach
    void clean() {
        for (String name : new String[] { "users", BackupNote.COLLECTION }) {
            mongo.getCollection(name).deleteMany(new Document());
        }
        mongo.getCollection("users").insertMany(java.util.List.of(
                new Document("_id", DEV).append("name", "Dev").append("email", "dev@example.test").append("role", "admin"),
                new Document("_id", OWNER).append("name", "Owner").append("email", "o@example.test").append("role", "admin")));
    }

    private HttpResponse<String> call(String method, String path, ObjectId who) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + tokens.create(who))
                .method(method, HttpRequest.BodyPublishers.noBody()).build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private JsonNode backup() throws Exception {
        return new ObjectMapper().readTree(call("GET", "/api/developer/system", DEV).body()).get("backup");
    }

    @Test
    void neverMadeMeansDueThenPressingTheButtonClearsIt() throws Exception {
        assertTrue(backup().get("due").asBoolean());
        HttpResponse<String> done = call("POST", "/api/developer/backup-done", DEV);
        assertEquals(200, done.statusCode());
        assertFalse(backup().get("due").asBoolean());
        assertEquals(0, backup().get("daysAgo").asInt());
    }

    @Test
    void anOldBackupIsDueAgain() throws Exception {
        mongo.getCollection(BackupNote.COLLECTION).insertOne(new Document("_id", "lastBackup")
                .append("at", new Date(System.currentTimeMillis() - 31L * 24 * 3600 * 1000)));
        assertTrue(backup().get("due").asBoolean());
        assertEquals(31, backup().get("daysAgo").asInt());
    }

    @Test
    void onlyTheDeveloperCanPressIt() throws Exception {
        assertEquals(404, call("POST", "/api/developer/backup-done", OWNER).statusCode());
        assertEquals(0, mongo.getCollection(BackupNote.COLLECTION).countDocuments());
    }
}
