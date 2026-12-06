package com.ordernest.server.ratelimit;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Clock;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import com.ordernest.server.common.ApiException;

@Testcontainers
class RedisRateLimiterTest {

    private static final Limit[] FORGOT = { Limit.FORGOT };

    @Container
    static final GenericContainer<?> REDIS = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);

    private static String url() {
        return "redis://" + REDIS.getHost() + ":" + REDIS.getMappedPort(6379);
    }

    private static MockHttpServletRequest from(String ip) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-Forwarded-For", "1.2.3.4, " + ip);
        return request;
    }

    private static RateLimiter limiter(String prefix) {
        return new RateLimiter(Clock.systemUTC(), new RedisCounter(url(), prefix));
    }

    @Test
    void limitSurvivesARestartAndGivesTheSameAnswer() {
        RateLimiter first = limiter("t1:");
        MockHttpServletResponse last = null;
        for (int i = 0; i < 5; i++) {
            last = new MockHttpServletResponse();
            first.check(FORGOT, from("10.0.0.1"), last);
        }
        assertEquals("limit=5, remaining=0, reset=" + last.getHeader("RateLimit").split("reset=")[1],
                last.getHeader("RateLimit"));
        assertEquals("5;w=900", last.getHeader("RateLimit-Policy"));

        RateLimiter afterRestart = limiter("t1:");
        MockHttpServletResponse sixth = new MockHttpServletResponse();
        ApiException refused = assertThrows(ApiException.class,
                () -> afterRestart.check(FORGOT, from("10.0.0.1"), sixth));
        assertEquals(429, refused.status());
        assertDoesNotThrow(() -> afterRestart.check(FORGOT, from("10.0.0.2"), new MockHttpServletResponse()));
    }

    @Test
    void prefixesKeepDevAndLiveApart() {
        RateLimiter live = limiter("live:");
        for (int i = 0; i < 5; i++) {
            live.check(FORGOT, from("10.0.1.1"), new MockHttpServletResponse());
        }
        assertDoesNotThrow(() -> limiter("dev:").check(FORGOT, from("10.0.1.1"), new MockHttpServletResponse()));
    }

    @Test
    void failuresOnlyLimitGivesTheCountBackWhenItWentWell() {
        RateLimiter limiter = limiter("t3:");
        Limit[] login = { Limit.LOGIN };
        for (int i = 0; i < 30; i++) {
            MockHttpServletRequest request = from("10.0.2.1");
            MockHttpServletResponse response = new MockHttpServletResponse();
            limiter.check(login, request, response);
            response.setStatus(200);
            limiter.finished(request, response);
        }
        assertDoesNotThrow(() -> limiter.check(login, from("10.0.2.1"), new MockHttpServletResponse()));
    }

    @Test
    void redisDownMeansMemoryLimitsNotAnError() {
        RateLimiter broken = new RateLimiter(Clock.systemUTC(), new RedisCounter("redis://127.0.0.1:1", "x:"));
        for (int i = 0; i < 5; i++) {
            broken.check(FORGOT, from("10.0.3.1"), new MockHttpServletResponse());
        }
        assertThrows(ApiException.class, () -> broken.check(FORGOT, from("10.0.3.1"), new MockHttpServletResponse()));
    }
}
