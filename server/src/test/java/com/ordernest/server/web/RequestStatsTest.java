package com.ordernest.server.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class RequestStatsTest {

    @Test
    void addressesLoseTheirIdsAndSecretLinks() {
        assertEquals("GET /api/orders/shop/:id", RequestStats.shape("GET", "/api/orders/shop/64b7f0c2a1b2c3d4e5f60718"));
        assertEquals("GET /api/catalog/:link", RequestStats.shape("GET", "/api/catalog/abcSECRETtoken123"));
        assertEquals("GET /api/catalog/:link/image/:id", RequestStats.shape("GET", "/api/catalog/abcSECRETtoken123/image/64b7f0c2a1b2c3d4e5f60718"));
        assertEquals("GET /api/catalog-settings", RequestStats.shape("GET", "/api/catalog-settings"));
    }

    @Test
    void countsErrorsAndKeepsTheSlowestFive() {
        RequestStats stats = new RequestStats();
        stats.record("GET", "/not-api", 200, 10); // not counted
        for (int i = 1; i <= 8; i++) {
            stats.record("GET", "/api/x" + i, 200, i * 100);
        }
        stats.record("POST", "/api/boom", 500, 50);
        Map<String, Object> shown = stats.snapshot();
        assertEquals(9L, shown.get("requests"));
        assertEquals(1L, shown.get("serverErrors"));
        List<?> slowest = (List<?>) shown.get("slowest");
        assertEquals(5, slowest.size());
        assertEquals(800L, ((Map<?, ?>) slowest.get(0)).get("millis"));
        assertTrue(((List<?>) shown.get("lastErrors")).size() == 1);
        assertFalse(shown.toString().contains("not-api"));
    }
}
