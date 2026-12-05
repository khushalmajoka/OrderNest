package com.ordernest.server.ratelimit;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import redis.clients.jedis.DefaultJedisClientConfig;
import redis.clients.jedis.HostAndPort;
import redis.clients.jedis.RedisClient;

/**
 * The limit counters in Redis, so they survive a restart or a sleep of the server.
 * Never fails the app: when Redis is slow or down, every method answers "no result"
 * and the caller uses its in-memory counters. After an error Redis is left alone for 30 seconds.
 */
class RedisCounter {

    private static final Logger LOG = LoggerFactory.getLogger(RedisCounter.class);
    private static final int TIMEOUT_MS = 800;
    private static final long PAUSE_MS = 30_000;

    // One command: count, and start the window on the first hit. Answers {count, milliseconds left}.
    private static final String HIT = """
            local n = redis.call('INCR', KEYS[1])
            if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
            local ttl = redis.call('PTTL', KEYS[1])
            if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) ttl = tonumber(ARGV[1]) end
            return {n, ttl}
            """;
    // Takes one back, never below zero.
    private static final String GIVE_BACK = """
            local n = tonumber(redis.call('GET', KEYS[1]) or '0')
            if n > 0 then return redis.call('DECR', KEYS[1]) end
            return 0
            """;

    private final RedisClient redis;
    private final String prefix;
    private volatile long pausedUntil;

    RedisCounter(String url, String prefix) {
        URI uri = URI.create(url);
        DefaultJedisClientConfig.Builder config = DefaultJedisClientConfig.builder()
                .connectionTimeoutMillis(TIMEOUT_MS)
                .socketTimeoutMillis(TIMEOUT_MS)
                .ssl("rediss".equalsIgnoreCase(uri.getScheme()));
        String info = uri.getUserInfo();
        if (info != null) {
            int colon = info.indexOf(':');
            String user = colon < 0 ? "" : info.substring(0, colon);
            String password = colon < 0 ? info : info.substring(colon + 1);
            if (!user.isEmpty()) {
                config.user(user);
            }
            config.password(password);
        }
        int port = uri.getPort() > 0 ? uri.getPort() : 6379;
        this.redis = RedisClient.builder().hostAndPort(new HostAndPort(uri.getHost(), port))
                .clientConfig(config.build()).build();
        this.prefix = prefix;
    }

    /** Counts one hit. Answers {count, milliseconds until the window ends}, or empty when Redis is not usable. */
    Optional<long[]> hit(String key, long windowMs) {
        if (System.currentTimeMillis() < pausedUntil) {
            return Optional.empty();
        }
        try {
            Object answer = redis.eval(HIT, List.of(name(key)), List.of(String.valueOf(windowMs)));
            List<?> numbers = (List<?>) answer;
            return Optional.of(new long[] { (Long) numbers.get(0), (Long) numbers.get(1) });
        } catch (RuntimeException e) {
            fail(e);
            return Optional.empty();
        }
    }

    void giveBack(String key) {
        if (System.currentTimeMillis() < pausedUntil) {
            return;
        }
        try {
            redis.eval(GIVE_BACK, List.of(name(key)), List.of());
        } catch (RuntimeException e) {
            fail(e);
        }
    }

    // Keys hold no email or address in clear text.
    private String name(String key) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
            return prefix + "rl:" + HexFormat.of().formatHex(hash, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private void fail(RuntimeException e) {
        pausedUntil = System.currentTimeMillis() + PAUSE_MS;
        LOG.warn("Redis not usable, using memory limits for 30 seconds: {}", e.getClass().getSimpleName());
    }
}
