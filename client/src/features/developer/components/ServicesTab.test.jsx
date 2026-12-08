import { button, cleanup, click, link, render, settle, text } from "../../../testing/dom";
import axios from "axios";
import ServicesTab from "./ServicesTab";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));

const MB = 1024 * 1024;
const system = {
  server: { name: "test-server", commit: "abc1234", uptimeSeconds: 45, startsLast30Days: 3, memoryUsedBytes: 100 * MB, recentStarts: [{ at: "2026-12-01T10:00:00Z", commit: "abc1234" }, { at: "2026-11-30T10:00:00Z" }] },
  requests: { requests: 1200, serverErrors: 1, slowOver2s: 2, slowest: [{ at: "1", request: "GET /api/orders", millis: 2500, status: 200 }], lastErrors: [{ at: "2026-12-01T10:00:00Z", request: "POST /api/x", status: 500 }] },
  database: { usedBytes: 5 * MB, limitBytes: 512 * MB, usedPercent: 75, documents: 3000, growth: { bytesPerDay: MB, daysUntilFull: 400 }, collections: [{ name: "orders", documents: 10, bytes: MB }] },
  backup: { due: true, lastAt: "2026-11-01T10:00:00Z", daysAgo: 37 },
  email: { configured: true, plans: [{ type: "free", creditsType: "sendLimit", credits: 250 }, { type: "extra" }] },
};
const run = (extra) => ({ name: "Backend checks", head_branch: "dev", status: "completed", conclusion: "success", head_sha: "abcdef123456", head_commit: { message: "A change\nmore" }, updated_at: "2026-12-01T10:00:00Z", ...extra });
const github = { workflow_runs: [run(), run({ conclusion: "failure" }), run({ conclusion: "cancelled" }), run({ status: "in_progress", conclusion: null }), run({ name: "Keep awake" })] };
const sonar = { component: { measures: [{ metric: "bugs", value: "0" }, { metric: "reliability_rating", value: "1.0" }, { metric: "coverage", value: "81.25" }, { metric: "duplicated_lines_density", value: "1.6" }, { metric: "ncloc", value: "20000" }] } };

const answer = (checks, quality) => {
  global.fetch = jest.fn((url) => {
    const body = url.includes("github") ? checks : quality;
    return Promise.resolve({ ok: body !== null, status: body === null ? 403 : 200, json: () => Promise.resolve(body) });
  });
};
const open = async (data = system) => {
  axios.get.mockResolvedValue({ data });
  await render(<ServicesTab />);
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  answer(github, sonar);
});
afterEach(cleanup);

test("shows the server, database, email, checks and code quality", async () => {
  await open();
  expect(text()).toContain("test-server");
  expect(text()).toContain("45 seconds");
  expect(text()).toContain("GET /api/orders · 2500 ms · 200");
  expect(text()).toContain("400 days");
  expect(text()).toContain("37 days ago");
  expect(text()).toContain("Time to make a new one.");
  expect(text()).toContain("250 left");
  for (const word of ["Passed", "Failed", "Stopped", "Running"]) expect(text()).toContain(word);
  expect(text()).not.toContain("Keep awake");
  expect(text()).toContain("81.3% of the code");
  expect(text()).toContain("0 (grade A)");
});

test("the (i) buttons explain a number", async () => {
  await open();
  const info = button('What does "Server" mean?');
  await click(info);
  expect(info.getAttribute("aria-expanded")).toBe("true");
});

test("noting a backup saves today's date, and a failure is shown", async () => {
  axios.post.mockResolvedValueOnce({ data: { due: false, lastAt: "2026-12-08T10:00:00Z", daysAgo: 0 } });
  await open();
  await click(button("I made a backup"));
  expect(text()).toContain("Last backup: today");
  axios.post.mockRejectedValueOnce(new Error("no"));
  await click(button("I made a backup"));
  expect(text()).toContain("Could not save the backup date.");
});

test("long waking times read as minutes, hours and days", async () => {
  for (const [uptimeSeconds, words] of [[600, "10 minutes"], [36000, "10 hours"], [864000, "10 days"]]) {
    await open({ server: { uptimeSeconds, memoryUsedBytes: 500 * MB } });
    expect(text()).toContain(words);
    expect(text()).toContain("Running on this computer");
    await cleanup();
  }
});

test("says so when parts cannot be read", async () => {
  answer(null, null);
  await open({ database: { error: "Database not readable." }, email: { configured: false }, backup: { lastAt: null } });
  expect(text()).toContain("Database not readable.");
  expect(text()).toContain("Email is not set up on this server.");
  expect(text()).toContain("No backup has been noted yet.");
  expect(link("Open the checks on GitHub")).toBeTruthy();
  expect(link("Open the report on Sonar")).toBeTruthy();
});

test("empty lists have their own words", async () => {
  answer({}, {});
  await open({ email: { configured: true, plans: [] }, database: { usedBytes: 0, limitBytes: 512 * MB, usedPercent: 90, documents: 0 } });
  expect(text()).toContain("Brevo did not list a plan.");
  expect(text()).toContain("No runs yet.");
  expect(text()).toContain("After about 3 days of use");
  await cleanup();
  await open({ email: { configured: true, error: "Brevo did not answer." } });
  expect(text()).toContain("Brevo did not answer.");
});

test("a failed read can be refreshed", async () => {
  axios.get.mockRejectedValueOnce(new Error("down"));
  await render(<ServicesTab />);
  expect(text()).toContain("Could not read the numbers.");
  axios.get.mockResolvedValue({ data: system });
  await click(button("Refresh"));
  expect(text()).toContain("test-server");
});
