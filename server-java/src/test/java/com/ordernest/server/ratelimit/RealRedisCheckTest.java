package com.ordernest.server.ratelimit;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Clock;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import com.ordernest.server.common.ApiException;

/** Only runs when REDIS_URL is set in the shell (a real Redis). Uses the prefix "test:" and a random address. */
@EnabledIfEnvironmentVariable(named = "REDIS_URL", matches = ".+")
class RealRedisCheckTest {

    @Test
    void realRedisCountsAndRefuses() {
        RateLimiter first = new RateLimiter(Clock.systemUTC(), new RedisCounter(System.getenv("REDIS_URL"), "test:"));
        String ip = "10.9." + (int) (Math.random() * 250) + "." + UUID.randomUUID().toString().hashCode() % 250;
        Limit[] forgot = { Limit.FORGOT };
        long start = System.currentTimeMillis();
        for (int i = 0; i < 5; i++) {
            first.check(forgot, request(ip), new MockHttpServletResponse());
        }
        System.out.println("5 hits took " + (System.currentTimeMillis() - start) + " ms");
        RateLimiter second = new RateLimiter(Clock.systemUTC(), new RedisCounter(System.getenv("REDIS_URL"), "test:"));
        assertThrows(ApiException.class, () -> second.check(forgot, request(ip), new MockHttpServletResponse()));
        assertDoesNotThrow(() -> second.check(forgot, request("10.8.0.1"), new MockHttpServletResponse()));
    }

    private static MockHttpServletRequest request(String ip) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-Forwarded-For", "1.2.3.4, " + ip);
        return request;
    }
}
