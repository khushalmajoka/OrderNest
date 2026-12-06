package com.ordernest.server.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * What the server has answered since it started: how many requests, how many failed on the server side, which were
 * the slowest. Kept in memory only (nothing is written anywhere) and only the address, the status and the time are
 * kept: never the body, the query or who asked.
 */
@Component
public class RequestStats {

    private static final int KEEP = 5;
    private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{24}");

    private final Instant since = Instant.now();
    private final AtomicLong requests = new AtomicLong();
    private final AtomicLong serverErrors = new AtomicLong();
    private final AtomicLong slow = new AtomicLong();
    private final List<Map<String, Object>> slowest = new ArrayList<>();
    private final List<Map<String, Object>> lastErrors = new ArrayList<>();

    /** An address without the parts that change from one request to the next (ids, the secret catalog link). */
    static String shape(String method, String path) {
        String clean = ID.matcher(path).replaceAll(":id");
        if (clean.startsWith("/api/catalog/") && clean.length() > "/api/catalog/".length()) {
            clean = "/api/catalog/:link" + (clean.substring("/api/catalog/".length()).contains("/")
                    ? clean.substring(clean.indexOf('/', "/api/catalog/".length())) : "");
        }
        if (clean.startsWith("/api/orders/track") || clean.length() > 80) {
            clean = clean.substring(0, Math.min(clean.length(), 80));
        }
        return method + " " + clean;
    }

    void record(String method, String path, int status, long millis) {
        if (!path.startsWith("/api/")) {
            return;
        }
        requests.incrementAndGet();
        String what = shape(method, path);
        if (millis >= 2000) {
            slow.incrementAndGet();
        }
        synchronized (this) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("request", what);
            row.put("status", status);
            row.put("millis", millis);
            row.put("at", Instant.now().toString());
            if (status >= 500) {
                serverErrors.incrementAndGet();
                lastErrors.add(0, row);
                while (lastErrors.size() > KEEP) {
                    lastErrors.remove(lastErrors.size() - 1);
                }
            }
            slowest.add(row);
            slowest.sort(Comparator.comparingLong((Map<String, Object> r) -> (Long) r.get("millis")).reversed());
            while (slowest.size() > KEEP) {
                slowest.remove(slowest.size() - 1);
            }
        }
    }

    public synchronized Map<String, Object> snapshot() {
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("since", since.toString());
        shown.put("requests", requests.get());
        shown.put("serverErrors", serverErrors.get());
        shown.put("slowOver2s", slow.get());
        shown.put("slowest", List.copyOf(slowest));
        shown.put("lastErrors", List.copyOf(lastErrors));
        return shown;
    }
}
