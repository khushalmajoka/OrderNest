package com.ordernest.server.developer;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

import com.ordernest.server.config.AppSettings;
import com.ordernest.server.web.RequestStats;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * What the developer needs to know about the running system: the server, the database, the emails. Only numbers the
 * server can read safely itself, or from the email service with the key it already has. Nothing here changes anything.
 */
@Component
class SystemReport {

    private static final Logger log = LoggerFactory.getLogger(SystemReport.class);
    /** The free MongoDB Atlas cluster stops taking data at 512 MB (data and indexes). */
    private static final long DATABASE_LIMIT = 512L * 1024 * 1024;
    private static final String SNAPSHOTS = "dbsnapshots";
    private static final Duration EMAIL_CACHE = Duration.ofMinutes(10);
    private static final Duration CHECKS_CACHE = Duration.ofMinutes(5);

    private final MongoTemplate mongo;
    private final Environment env;
    private final AppSettings settings;
    private final ObjectMapper mapper;
    private final RequestStats requests;
    private final ServerStarts starts;

    private volatile Map<String, Object> emailAnswer;
    private volatile Instant emailAsked = Instant.EPOCH;
    private volatile Map<String, Object> checksAnswer;
    private volatile Instant checksAsked = Instant.EPOCH;

    SystemReport(MongoTemplate mongo, Environment env, AppSettings settings, ObjectMapper mapper, RequestStats requests,
            ServerStarts starts) {
        this.mongo = mongo;
        this.env = env;
        this.settings = settings;
        this.mapper = mapper;
        this.requests = requests;
        this.starts = starts;
    }

    Map<String, Object> build() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("server", server());
        body.put("requests", requests.snapshot());
        body.put("database", database());
        body.put("email", email());
        body.put("checks", checks());
        return body;
    }

    private Map<String, Object> server() {
        Runtime runtime = Runtime.getRuntime();
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("name", env.getProperty("RENDER_SERVICE_NAME", ""));
        String commit = env.getProperty("RENDER_GIT_COMMIT", "");
        shown.put("commit", commit.length() > 7 ? commit.substring(0, 7) : commit);
        long startedMillis = ManagementFactory.getRuntimeMXBean().getStartTime();
        shown.put("startedAt", Instant.ofEpochMilli(startedMillis).toString());
        shown.put("uptimeSeconds", (System.currentTimeMillis() - startedMillis) / 1000);
        shown.put("memoryUsedBytes", runtime.totalMemory() - runtime.freeMemory());
        shown.put("memoryMaxBytes", runtime.maxMemory());
        shown.put("processors", runtime.availableProcessors());
        List<Map<String, Object>> recent = new ArrayList<>();
        try {
            for (Document start : starts.recent(10)) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("at", start.get("at") instanceof Date d ? d.toInstant().toString() : null);
                row.put("commit", start.getString("commit"));
                recent.add(row);
            }
            shown.put("startsLast30Days", starts.since(Date.from(Instant.now().minus(30, ChronoUnit.DAYS))));
        } catch (RuntimeException e) {
            shown.put("startsLast30Days", null);
        }
        shown.put("recentStarts", recent);
        return shown;
    }

    private static long number(Document doc, String key) {
        return doc.get(key) instanceof Number n ? n.longValue() : 0;
    }

    private Map<String, Object> database() {
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("limitBytes", DATABASE_LIMIT);
        try {
            Document stats = mongo.executeCommand(new Document("dbStats", 1));
            long data = number(stats, "dataSize");
            long index = number(stats, "indexSize");
            shown.put("dataBytes", data);
            shown.put("indexBytes", index);
            shown.put("usedBytes", data + index);
            shown.put("usedPercent", Math.round((data + index) * 1000.0 / DATABASE_LIMIT) / 10.0);
            shown.put("documents", number(stats, "objects"));
            List<Map<String, Object>> collections = new ArrayList<>();
            for (String name : mongo.getCollectionNames()) {
                try {
                    Document c = mongo.executeCommand(new Document("collStats", name));
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("name", name);
                    row.put("documents", number(c, "count"));
                    row.put("bytes", number(c, "size") + number(c, "totalIndexSize"));
                    collections.add(row);
                } catch (RuntimeException e) {
                    // a collection that cannot be measured is left out
                }
            }
            collections.sort((a, b) -> Long.compare((Long) b.get("bytes"), (Long) a.get("bytes")));
            shown.put("collections", collections);
            shown.put("growth", growth(data + index));
        } catch (RuntimeException e) {
            log.warn("Could not read the database size: {}", e.getMessage());
            shown.put("error", "The database did not tell its size.");
        }
        return shown;
    }

    /** Remembers the size about once a day, and says how fast it grows and when it would be full. */
    private Map<String, Object> growth(long used) {
        var snapshots = mongo.getCollection(SNAPSHOTS);
        Date now = new Date();
        Document last = snapshots.find().sort(new Document("at", -1)).first();
        if (last == null || now.getTime() - ((Date) last.get("at")).getTime() > 20L * 3600 * 1000) {
            snapshots.insertOne(new Document("at", now).append("bytes", used));
            List<Document> old = snapshots.find().sort(new Document("at", -1)).skip(200)
                    .projection(new Document("_id", 1)).into(new ArrayList<>());
            if (!old.isEmpty()) {
                snapshots.deleteMany(new Document("_id", new Document("$in", old.stream().map(d -> d.get("_id")).toList())));
            }
        }
        Document first = snapshots.find(new Document("at", new Document("$gte",
                Date.from(Instant.now().minus(60, ChronoUnit.DAYS))))).sort(new Document("at", 1)).first();
        Map<String, Object> shown = new LinkedHashMap<>();
        if (first == null) {
            return shown;
        }
        double days = (now.getTime() - ((Date) first.get("at")).getTime()) / 86_400_000.0;
        shown.put("watchedDays", Math.round(days * 10) / 10.0);
        if (days >= 3) {
            double perDay = (used - number(first, "bytes")) / days;
            shown.put("bytesPerDay", Math.round(perDay));
            if (perDay > 0) {
                shown.put("daysUntilFull", Math.round((DATABASE_LIMIT - used) / perDay));
            }
        }
        return shown;
    }

    /** The email plan and what is left, from Brevo, with the key that already sends the sign-up codes. */
    private synchronized Map<String, Object> email() {
        if (settings.brevoApiKey().isEmpty()) {
            return Map.of("configured", false);
        }
        if (emailAnswer != null && Duration.between(emailAsked, Instant.now()).compareTo(EMAIL_CACHE) < 0) {
            return emailAnswer;
        }
        Map<String, Object> shown = new LinkedHashMap<>();
        shown.put("configured", true);
        try {
            String url = settings.brevoApiUrl().replace("/smtp/email", "/account");
            HttpRequest request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(8))
                    .header("accept", "application/json").header("api-key", settings.brevoApiKey()).GET().build();
            try (HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
                HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() >= 300) {
                    shown.put("error", "Brevo answered " + response.statusCode() + ".");
                } else {
                    List<Map<String, Object>> plans = new ArrayList<>();
                    JsonNode plan = mapper.readTree(response.body()).get("plan");
                    if (plan != null && plan.isArray()) {
                        for (JsonNode p : plan) {
                            Map<String, Object> row = new LinkedHashMap<>();
                            row.put("type", p.has("type") ? p.get("type").asString() : "");
                            row.put("creditsType", p.has("creditsType") ? p.get("creditsType").asString() : "");
                            row.put("credits", p.has("credits") && p.get("credits").isNumber() ? p.get("credits").numberValue() : null);
                            plans.add(row);
                        }
                    }
                    shown.put("plans", plans);
                }
            }
        } catch (IOException | RuntimeException e) {
            shown.put("error", "Could not ask Brevo.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            shown.put("error", "Could not ask Brevo.");
        }
        emailAnswer = shown;
        emailAsked = Instant.now();
        return shown;
    }

    /**
     * The latest runs of the code checks, from GitHub's public page for the repository. The repository is public, so
     * no key is needed (and none is used). Asked at most once in 5 minutes, because GitHub limits keyless questions.
     */
    private synchronized Map<String, Object> checks() {
        if (checksAnswer != null && Duration.between(checksAsked, Instant.now()).compareTo(CHECKS_CACHE) < 0) {
            return checksAnswer;
        }
        Map<String, Object> shown = new LinkedHashMap<>();
        String repo = env.getProperty("GITHUB_REPO", "khushalmajoka/OrderNest");
        shown.put("repo", repo);
        try {
            String api = env.getProperty("GITHUB_API_URL", "https://api.github.com");
            HttpRequest request = HttpRequest.newBuilder(URI.create(api + "/repos/" + repo + "/actions/runs?per_page=10"))
                    .timeout(Duration.ofSeconds(8)).header("accept", "application/vnd.github+json").GET().build();
            try (HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
                HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() >= 300) {
                    shown.put("error", response.statusCode() == 403 || response.statusCode() == 429
                            ? "GitHub says too many questions for now. Try again in a few minutes."
                            : "GitHub answered " + response.statusCode() + ".");
                } else {
                    List<Map<String, Object>> runs = new ArrayList<>();
                    JsonNode listed = mapper.readTree(response.body()).get("workflow_runs");
                    if (listed != null && listed.isArray()) {
                        for (JsonNode run : listed) {
                            Map<String, Object> row = new LinkedHashMap<>();
                            row.put("name", text(run, "name"));
                            row.put("branch", text(run, "head_branch"));
                            row.put("status", text(run, "status"));
                            row.put("conclusion", text(run, "conclusion"));
                            String sha = text(run, "head_sha");
                            row.put("commit", sha.length() > 7 ? sha.substring(0, 7) : sha);
                            String title = run.has("head_commit") && run.get("head_commit").has("message")
                                    ? run.get("head_commit").get("message").asString() : "";
                            row.put("title", title.lines().findFirst().orElse(""));
                            row.put("at", text(run, "updated_at"));
                            runs.add(row);
                        }
                    }
                    shown.put("runs", runs);
                }
            }
        } catch (IOException | RuntimeException e) {
            shown.put("error", "Could not ask GitHub.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            shown.put("error", "Could not ask GitHub.");
        }
        checksAnswer = shown;
        checksAsked = Instant.now();
        return shown;
    }

    private static String text(JsonNode node, String field) {
        return node.has(field) && !node.get(field).isNull() ? node.get(field).asString() : "";
    }
}
