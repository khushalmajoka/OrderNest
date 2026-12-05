package com.ordernest.e2e;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import com.sun.net.httpserver.HttpServer;

/**
 * The throwaway setup the browser tests run against, all on this computer:
 * an empty MongoDB (Docker), the Java server, and the website.
 *
 * Nothing here can reach a real shop: every address is 127.0.0.1, the database is brand new
 * and is deleted at the end, and the server gets no email key. The setup refuses to start if
 * an address is not local.
 */
final class Environment {

    static final String HOST = "127.0.0.1";
    static final int MONGO_PORT = 27097;
    static final int API_PORT = 5201;
    static final int WEB_PORT = 5200;
    static final String API = "http://" + HOST + ":" + API_PORT;
    static final String WEB = "http://" + HOST + ":" + WEB_PORT;
    private static final String CONTAINER = "ordernest-e2e-db";

    private static Environment instance;

    private Process server;
    private HttpServer web;
    private Path serverLog;

    /** Started once for all the tests, stopped when the test run ends. */
    static synchronized Environment get() {
        if (instance == null) {
            instance = new Environment();
            instance.start();
            Runtime.getRuntime().addShutdownHook(new Thread(instance::stop));
        }
        return instance;
    }

    private void start() {
        refuseUnlessLocal(API, WEB);
        Path root = Path.of("").toAbsolutePath().getParent();
        Path jar = root.resolve("server-java/target/app.jar");
        Path site = Path.of("target/web").toAbsolutePath();
        if (!Files.exists(jar)) {
            throw new IllegalStateException("The Java server is not built: " + jar + " (run e2e-tests/run.sh)");
        }
        if (!Files.exists(site.resolve("index.html"))) {
            throw new IllegalStateException("The website is not built: " + site + " (run e2e-tests/run.sh)");
        }
        try {
            startMongo();
            startServer(jar);
            startWeb(site);
        } catch (Exception e) {
            stop();
            throw new IllegalStateException("Could not start the test setup: " + e.getMessage(), e);
        }
    }

    private static void refuseUnlessLocal(String... addresses) {
        for (String address : addresses) {
            if (!URI.create(address).getHost().equals(HOST)) {
                throw new IllegalStateException("Refusing to run: " + address + " is not a local address");
            }
        }
    }

    private static void docker(String... args) throws IOException, InterruptedException {
        List<String> command = new java.util.ArrayList<>(List.of("docker"));
        command.addAll(List.of(args));
        new ProcessBuilder(command).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD)
                .start().waitFor(60, TimeUnit.SECONDS);
    }

    private static void startMongo() throws IOException, InterruptedException {
        docker("rm", "-f", "-v", CONTAINER);
        docker("run", "-d", "--rm", "--name", CONTAINER, "-p", HOST + ":" + MONGO_PORT + ":27017", "mongo:8.0");
        waitForPort(MONGO_PORT, 60);
    }

    private void startServer(Path jar) throws IOException, InterruptedException {
        serverLog = Files.createTempFile("ordernest-e2e-server", ".log");
        ProcessBuilder builder = new ProcessBuilder("java", "-jar", jar.toString());
        // an empty folder as the working directory, so no .env file is ever read
        builder.directory(Files.createTempDirectory("ordernest-e2e").toFile());
        builder.redirectErrorStream(true).redirectOutput(serverLog.toFile());
        Map<String, String> env = builder.environment();
        env.clear();
        env.put("PATH", System.getenv("PATH"));
        env.put("HOME", System.getenv("HOME"));
        env.put("PORT", String.valueOf(API_PORT));
        env.put("MONGO_URI", "mongodb://" + HOST + ":" + MONGO_PORT + "/ordernest-e2e");
        env.put("JWT_SECRET", "e2e-test-only-key");
        env.put("CORS_ORIGINS", WEB);
        // test setting: new accounts need no emailed code (it is on everywhere else)
        env.put("REQUIRE_EMAIL_VERIFICATION", "false");
        server = builder.start();
        HttpClient client = HttpClient.newHttpClient();
        long end = System.currentTimeMillis() + 90_000;
        while (System.currentTimeMillis() < end) {
            if (!server.isAlive()) {
                break;
            }
            try {
                HttpResponse<String> reply = client.send(
                        HttpRequest.newBuilder(URI.create(API + "/health")).build(), HttpResponse.BodyHandlers.ofString());
                if (reply.statusCode() == 200) {
                    return;
                }
            } catch (IOException notYet) {
                // not listening yet
            }
            Thread.sleep(300);
        }
        throw new IllegalStateException("The server did not start. Log: " + serverLog);
    }

    /** Serves the built website; any other address gets the front page (the app has its own routes). */
    private void startWeb(Path site) throws IOException {
        web = HttpServer.create(new InetSocketAddress(HOST, WEB_PORT), 0);
        web.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            Path file = site.resolve(path.substring(1)).normalize();
            if (!file.startsWith(site) || !Files.isRegularFile(file)) {
                file = site.resolve("index.html");
            }
            byte[] body = Files.readAllBytes(file);
            String name = file.getFileName().toString();
            exchange.getResponseHeaders().set("Content-Type", type(name));
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        web.start();
    }

    private static String type(String name) {
        if (name.endsWith(".html")) return "text/html; charset=utf-8";
        if (name.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (name.endsWith(".css")) return "text/css; charset=utf-8";
        if (name.endsWith(".json")) return "application/json";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private static void waitForPort(int port, int seconds) throws InterruptedException {
        long end = System.currentTimeMillis() + seconds * 1000L;
        while (System.currentTimeMillis() < end) {
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(HOST, port), 500);
                Thread.sleep(1500); // the port opens a moment before MongoDB answers
                return;
            } catch (IOException notYet) {
                Thread.sleep(300);
            }
        }
        throw new IllegalStateException("Nothing is listening on port " + port);
    }

    private void stop() {
        if (web != null) {
            web.stop(0);
        }
        if (server != null) {
            server.destroy();
        }
        try {
            docker("rm", "-f", "-v", CONTAINER);
        } catch (IOException | InterruptedException ignored) {
            // already gone
        }
    }

    String serverLog() {
        try {
            return Files.readString(serverLog);
        } catch (IOException e) {
            return "(no log)";
        }
    }

    /** The Duration is only here so tests can share one wait length. */
    static final Duration WAIT = Duration.ofSeconds(20);
}
