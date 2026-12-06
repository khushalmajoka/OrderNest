import { useCallback, useEffect, useState } from "react";
import axios from "axios";

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const base = process.env.REACT_APP_BASE_URL;

const REPO = "khushalmajoka/OrderNest";
const SONAR_KEY = "khushalmajoka_OrderNest";
const SONAR_URL = `https://sonarcloud.io/summary/overall?id=${SONAR_KEY}`;
const RATING = { 1: "A", 2: "B", 3: "C", 4: "D", 5: "E" };
const commitUrl = (sha) => `https://github.com/${REPO}/commit/${sha}`;

const MB = 1024 * 1024;
const mb = (bytes) => `${(bytes / MB).toLocaleString("en-IN", { maximumFractionDigits: bytes < 10 * MB ? 2 : 0 })} MB`;
const dateTime = (value) =>
  value ? new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const duration = (seconds) => {
  if (seconds < 90) return `${seconds} seconds`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 120) return `${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
};

// What each free plan gives. Written by hand: plans change, so each row has a link to the
// service's own page and the date this was last checked.
const CHECKED = "2026-12-05";
const SERVICES = [
  {
    name: "Render (the servers)",
    use: "Runs the live and the test server.",
    limit: "Free web service: goes to sleep after about 15 minutes without visitors (the next visit waits while it wakes up), 512 MB memory, 750 free hours a month.",
    pay: "When the waiting after a sleep bothers your users. A paid plan keeps the server awake.",
    link: "https://dashboard.render.com",
    pricing: "https://render.com/pricing",
    note: "The live server is kept awake from 9 am to 11 pm India time by a free timer on cron-job.org (the test server is left to sleep). Render does not give usage numbers safely to other programs, so look at Billing and Metrics on its page.",
  },
  {
    name: "Vercel (the website)",
    use: "Shows the OrderNest website to users.",
    limit: "Hobby plan: free for personal use, with fair-use limits (for example 100 GB of traffic a month).",
    pay: "When the traffic limit is near, or when the website is used for a business that needs the Pro plan.",
    link: "https://vercel.com/dashboard",
    pricing: "https://vercel.com/pricing",
    note: "Look at Usage on its page. A key for this would be able to change things, so we do not use one.",
  },
  {
    name: "MongoDB Atlas (the data)",
    use: "Keeps all orders, products and shops.",
    limit: "Free cluster: 512 MB of data. It has no automatic backups.",
    pay: "Before the data reaches about 80% (the bar above). A full free database stops accepting new orders.",
    link: "https://cloud.mongodb.com",
    pricing: "https://www.mongodb.com/pricing",
    note: "The size above is read from the database itself and is exact. Atlas would not give more through a key on the free plan, so we use none.",
  },
  {
    name: "Brevo (emails)",
    use: "Sends the sign-up and password codes.",
    limit: "Free plan: 300 emails a day.",
    pay: "If many new people sign up on one day and the codes stop arriving.",
    link: "https://app.brevo.com",
    pricing: "https://www.brevo.com/pricing/",
    note: "The plan and credits above come from Brevo.",
  },
  {
    name: "cron-job.org (the wake-up timer)",
    use: "Visits the live server every 5 minutes from 9 am to 11 pm India time, so Render does not put it to sleep.",
    limit: "Free plan: jobs as often as every minute, no card needed.",
    pay: "Not expected. It only makes one small request every 5 minutes.",
    link: "https://console.cron-job.org",
    pricing: "https://cron-job.org/en/",
    note: "Open its page to see each run and whether it worked. A tab that stays open at night also keeps the server awake for up to 3 hours.",
  },
  {
    name: "SonarQube Cloud (code quality)",
    use: "Reads the code after each change and lists bugs, security weak spots and repeated code.",
    limit: "Free plan: public projects have no size limit; private projects up to 50,000 lines of code. Results are kept for the main branch (master) only.",
    pay: "Only if the code becomes private and grows past 50,000 lines.",
    link: SONAR_URL,
    pricing: "https://www.sonarsource.com/products/sonarqube/cloud/new-pricing-plans/",
    note: "The numbers in the Code quality card above are read from Sonar's public page, so no key is needed.",
  },
  {
    name: "GitHub (the code and checks)",
    use: "Keeps the code and runs the checks before each change.",
    limit: "Free plan: this repository is public, and public repositories run their standard checks for free. (A private repository would get 2,000 free minutes a month.)",
    pay: "Only if the repository is made private and the checks use up the free minutes.",
    link: "https://github.com/khushalmajoka/OrderNest/actions",
    pricing: "https://github.com/pricing",
    note: "The latest checks above are read from GitHub's public page, so no key is needed.",
  },
];

const Bar = ({ percent, label }) => {
  const tone = percent >= 85 ? "bg-red-500" : percent >= 70 ? "bg-amber-400" : "bg-green-500";
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(1, Math.min(100, percent))}%` }} />
    </div>
  );
};

// A small (i) button: press it to read what a number means, in plain words
const Info = ({ label, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`What does "${label}" mean?`}
        className="inline-flex items-center justify-center w-5 h-5 ml-1.5 rounded-full border border-stone-400 text-[11px] leading-none font-semibold text-stone-600 hover:bg-stone-100 align-middle"
      >
        i
      </button>
      {open && (
        <span role="note" className="block basis-full w-full mt-1 mb-1 text-xs font-normal text-gray-700 bg-stone-50 border border-stone-200 rounded-md px-2.5 py-2 text-left">
          {children}
        </span>
      )}
    </>
  );
};

const Card = ({ title, children, note, info }) => (
  <section className="bg-white rounded-xl shadow-sm border border-stone-200 p-4">
    <h2 className="text-sm font-semibold text-gray-800 mb-1">
      {title}
      {info && <Info label={title}>{info}</Info>}
    </h2>
    {note && <p className="text-xs text-gray-500 mb-3">{note}</p>}
    {children}
  </section>
);

const Row = ({ label, value, info }) => (
  <div className="flex flex-wrap justify-between gap-x-4 py-1.5 text-sm">
    <dt className="text-gray-600">
      {label}
      {info && <Info label={label}>{info}</Info>}
    </dt>
    <dd className="text-gray-900 tabular-nums text-right">{value}</dd>
  </div>
);

// A version number that opens that change on GitHub, in a new tab
const CommitLink = ({ sha }) =>
  sha ? (
    <a href={commitUrl(sha)} target="_blank" rel="noopener noreferrer" className="text-orange-800 underline" aria-label={`Version ${sha}, open on GitHub`}>
      {sha}
    </a>
  ) : (
    "not known"
  );

// The developer's "Services" tab: how the servers, the database and the email service are doing now,
// and what each free plan allows.
const ServicesTab = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${base}/api/developer/system`, { headers: headers() });
      setData(res.data);
    } catch {
      setError("Could not read the numbers. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The latest code checks come from GitHub's public page, asked by this browser (no key, and GitHub's
  // limit is then counted for you alone, not shared with everyone else on the server's address)
  const [checks, setChecks] = useState(null);
  const loadChecks = useCallback(async () => {
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?per_page=40`, { headers: { accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      setChecks({
        // only the code checks: the timer that keeps the live server awake runs every 5 minutes and would fill the list
        runs: (body.workflow_runs || []).filter((r) => r.name === "Backend checks").slice(0, 10).map((r) => ({
          name: r.name || "",
          branch: r.head_branch || "",
          status: r.status || "",
          conclusion: r.conclusion || "",
          commit: (r.head_sha || "").slice(0, 7),
          title: ((r.head_commit && r.head_commit.message) || "").split("\n")[0],
          at: r.updated_at || "",
        })),
      });
    } catch {
      setChecks({ error: "Could not read the checks from GitHub right now. Try Refresh in a few minutes, or open the link below." });
    }
  }, []);
  useEffect(() => {
    void loadChecks();
  }, [loadChecks]);

  // The code quality numbers come from Sonar's public page, asked by this browser (no key)
  const [quality, setQuality] = useState(null);
  const loadQuality = useCallback(async () => {
    try {
      const keys = "ncloc,bugs,vulnerabilities,code_smells,security_hotspots,coverage,duplicated_lines_density,reliability_rating,security_rating,sqale_rating";
      const res = await fetch(`https://sonarcloud.io/api/measures/component?component=${SONAR_KEY}&metricKeys=${keys}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      const m = {};
      (body.component?.measures || []).forEach((x) => {
        m[x.metric] = x.value;
      });
      setQuality({ m });
    } catch {
      setQuality({ error: "Could not read the code quality numbers right now. Try Refresh in a few minutes, or open the link below." });
    }
  }, []);
  useEffect(() => {
    void loadQuality();
  }, [loadQuality]);

  // "I made a backup": the server only saves today's date, nothing else
  const [noting, setNoting] = useState(false);
  const noteBackup = async () => {
    setNoting(true);
    try {
      const res = await axios.post(`${base}/api/developer/backup-done`, {}, { headers: headers() });
      setData((old) => (old ? { ...old, backup: res.data } : old));
    } catch {
      setError("Could not save the backup date. Try again in a moment.");
    } finally {
      setNoting(false);
    }
  };

  const server = data?.server;
  const requests = data?.requests;
  const db = data?.database;
  const email = data?.email;
  const memoryLimit = 512 * MB; // Render's free plan
  const memoryPercent = server ? (server.memoryUsedBytes * 100) / memoryLimit : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600">Live numbers, read when you open this tab or press Refresh.</p>
        <button type="button" onClick={() => { void load(); void loadChecks(); void loadQuality(); }} disabled={loading} className="px-4 py-2 min-h-[40px] rounded-lg border border-stone-300 text-sm font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-60">
          {loading ? "Reading..." : "Refresh"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm rounded-md bg-red-50 border border-red-200 text-red-800 px-3 py-2">{error}</p>}

      {server && (
        <Card title="Server" info="The server is the computer on the internet that holds the app's brain. Every click in the app sends a question to it. This card shows how it is doing right now." note="The server that answered this page (live or test, depending on the website you are on).">
          <dl className="divide-y divide-stone-100">
            <Row label="Name" value={server.name || "Running on this computer"} info="Which server answered this page. Live and test each have their own name on Render. On your own computer it says 'Running on this computer'." />
            <Row label="Version" value={<CommitLink sha={server.commit} />} info="The exact version of the code that is running now. Press the number to see that change on GitHub, in a new tab." />
            <Row label="Awake for" value={duration(server.uptimeSeconds)} info="How long the server has been running without stopping. On Render's free plan the server goes to sleep (it stops) when nobody has used the app for about 15 minutes. The next person then waits about half a minute to a minute while it wakes up (starts again). So a small number here means the server just woke up, or a new version was just put live." />
            <Row label="Starts in the last 30 days" value={server.startsLast30Days ?? "not known"} info="How many times the server started in the last 30 days. A start is either a wake-up after sleeping, or a new version being put live. Each wake-up means one person waited for the app to open, so many starts mean many slow first clicks." />
            <Row label="Memory used" value={`${mb(server.memoryUsedBytes)} of ${mb(memoryLimit)} (${Math.round(memoryPercent)}%)`} info="The server's working memory (RAM): the space it uses to think and to hold things while answering. Render's free server has 512 MB. If it gets close to full (the bar turns amber, then red), the server can crash and restart, and the app feels slow." />
          </dl>
          <div className="mt-2"><Bar percent={memoryPercent} label="Server memory used" /></div>
          <p className="text-xs text-gray-500 mt-3">
            On Render's free plan a start is either a wake-up after sleeping or a new deploy. Many starts mean visitors often wait for the server to wake.
          </p>
          {server.recentStarts?.length > 0 && (
            <details className="mt-2">
              <summary className="text-sm text-orange-800 cursor-pointer min-h-[32px]">The last {server.recentStarts.length} starts</summary>
              <ul aria-label="Recent starts" className="text-xs text-gray-700 mt-1 space-y-0.5">
                {server.recentStarts.map((s, i) => (
                  <li key={`${s.at}-${i}`}>{dateTime(s.at)}{s.commit ? <> · version <CommitLink sha={s.commit} /></> : ""}</li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}

      {requests && (
        <Card title="Requests since this start" info="A summary of the questions the server has answered since it last started. Numbers like '200' are the answer codes: 200 means it worked, 401 means not logged in, 404 means not found, 500 means the server failed. 'ms' means milliseconds: 1000 ms is 1 second." note="Counted in memory only. No customer data is kept: only the address, the answer and the time.">
          <dl className="divide-y divide-stone-100">
            <Row label="Requests" value={requests.requests.toLocaleString("en-IN")} info="One request is one question the app asks the server, for example opening the orders list or saving an order. This counts them since the server last started, so it goes back to zero after every sleep or deploy." />
            <Row label="Server errors (5xx)" value={requests.serverErrors} info="How many times the server itself failed to answer (answer codes 500 and above). This should stay at 0. A user mistake, like a wrong password, is not counted here." />
            <Row label="Slower than 2 seconds" value={requests.slowOver2s} info="Requests that took longer than 2 seconds to answer. A few right after the server wakes up are normal. If this grows during normal use, something needs to be made faster." />
          </dl>
          {requests.slowest.length > 0 && (
            <div className="mt-3">
              <h3 className="text-xs font-semibold text-gray-700 mb-1">Slowest</h3>
              <ul aria-label="Slowest requests" className="text-xs text-gray-700 space-y-0.5">
                {requests.slowest.map((r, i) => (
                  <li key={`${r.at}-${i}`} className="break-words">{r.request} · {r.millis} ms · {r.status}</li>
                ))}
              </ul>
            </div>
          )}
          {requests.lastErrors.length > 0 && (
            <div className="mt-3">
              <h3 className="text-xs font-semibold text-red-800 mb-1">Last server errors</h3>
              <ul aria-label="Last server errors" className="text-xs text-gray-700 space-y-0.5">
                {requests.lastErrors.map((r, i) => (
                  <li key={`${r.at}-${i}`} className="break-words">{dateTime(r.at)} · {r.request} · {r.status}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {db && (
        <Card title="Database" info="The database is where all your orders, products and shops are saved for good. It is on MongoDB Atlas. A collection is one group of the same kind of records, for example all the orders." note="Read from the database itself, so the numbers are exact. The free plan stops at 512 MB (data and indexes).">
          {db.error ? (
            <p className="text-sm text-gray-700">{db.error}</p>
          ) : (
            <>
              <dl className="divide-y divide-stone-100">
                <Row label="Used" value={`${mb(db.usedBytes)} of ${mb(db.limitBytes)} (${db.usedPercent}%)`} info="How much of the free 512 MB your data takes. It counts the data itself and the indexes (indexes are like the index of a book: they make searching fast, but they take some space too). A full free database stops saving new orders." />
                <Row label="Documents" value={db.documents.toLocaleString("en-IN")} info="One saved record is called a document. One order is one document, one product is one document, one staff member is one document. This is the total of all of them." />
                {db.growth?.bytesPerDay !== undefined && <Row label="Growing by" value={`${mb(db.growth.bytesPerDay)} a day`} info="How many MB the data grows each day, worked out from the size noted once a day." />}
                {db.growth?.daysUntilFull !== undefined && <Row label="Full in about" value={`${db.growth.daysUntilFull.toLocaleString("en-IN")} days`} info="When the 512 MB would be reached if the data keeps growing at this speed. Plan to upgrade well before this." />}
              </dl>
              <div className="mt-2"><Bar percent={db.usedPercent} label="Database used" /></div>
              {db.growth?.bytesPerDay === undefined && (
                <p className="text-xs text-gray-500 mt-2">After about 3 days of use, this will also show how fast the data grows and when the free space would run out.</p>
              )}
              {db.collections?.length > 0 && (
                <details className="mt-2">
                  <summary className="text-sm text-orange-800 cursor-pointer min-h-[32px]">Size of each collection (the biggest first)</summary>
                  <ul aria-label="Collections" className="text-xs text-gray-700 mt-1 divide-y divide-stone-100">
                    {db.collections.map((c) => (
                      <li key={c.name} className="flex justify-between gap-3 py-1">
                        <span>{c.name}</span>
                        <span className="tabular-nums">{c.documents.toLocaleString("en-IN")} documents · {mb(c.bytes)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </Card>
      )}

      {data?.backup && (
        <Card
          title="Backup"
          info="The free database does not keep backups for you. A backup is a copy of all your data saved on your own computer, so nothing is lost if something goes wrong. Make one about once a month."
          note="Run .local-tests/backup-db.sh on your Mac (live database: ordernest). It asks for the database address and saves a copy in the OrderNest-backups folder. Then press the button here."
        >
          <p className={`text-sm ${data.backup.due ? "text-red-700 font-medium" : "text-gray-700"}`} role={data.backup.due ? "alert" : undefined}>
            {data.backup.lastAt
              ? `Last backup: ${data.backup.daysAgo === 0 ? "today" : `${data.backup.daysAgo} days ago`} (${dateTime(data.backup.lastAt)}).${data.backup.due ? " Time to make a new one." : ""}`
              : "No backup has been noted yet. Make one now."}
          </p>
          <button
            type="button"
            onClick={noteBackup}
            disabled={noting}
            className="mt-2 min-h-[44px] px-4 rounded-lg bg-orange-600 text-white text-sm font-medium disabled:opacity-60"
          >
            {noting ? "Saving..." : "I made a backup"}
          </button>
        </Card>
      )}

      {email && (
        <Card title="Emails (Brevo)" info="OrderNest sends the sign-up and password codes by email through Brevo. The free plan allows 300 emails a day. 'Left' is how many are still available." note="Asked from Brevo with the key that already sends the sign-up codes. Nothing is changed.">
          {!email.configured ? (
            <p className="text-sm text-gray-700">Email is not set up on this server.</p>
          ) : email.error ? (
            <p className="text-sm text-gray-700">{email.error}</p>
          ) : email.plans?.length ? (
            <ul aria-label="Email plans" className="text-sm text-gray-800 divide-y divide-stone-100">
              {email.plans.map((p, i) => (
                <li key={`${p.type}-${i}`} className="flex justify-between gap-3 py-1.5">
                  <span>{p.type} plan{p.creditsType ? ` (${p.creditsType})` : ""}</span>
                  <span className="tabular-nums">{p.credits ?? "?"} left</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-700">Brevo did not list a plan.</p>
          )}
        </Card>
      )}

      {checks && (
        <Card
          title="Code checks (GitHub)"
          info="Every time new code is saved to GitHub, it runs automatic tests before the code goes live. Passed means all tests were fine. Failed means something broke and the code should not go live. Running means it is still testing. Press the version number to see the change."
          note={`The latest runs for ${REPO}. Read by your browser from GitHub's public page, no key used.`}
        >
          {checks.error ? (
            <p className="text-sm text-gray-700">
              {checks.error}{" "}
              <a href={`https://github.com/${REPO}/actions`} target="_blank" rel="noopener noreferrer" className="text-orange-800 underline">Open the checks on GitHub</a>
            </p>
          ) : checks.runs?.length ? (
            <ul aria-label="Latest checks" className="divide-y divide-stone-100 text-sm">
              {checks.runs.map((r, i) => {
                const good = r.conclusion === "success";
                const running = r.status !== "completed";
                const word = running ? "Running" : good ? "Passed" : r.conclusion === "skipped" || r.conclusion === "cancelled" ? "Stopped" : "Failed";
                const tone = running ? "text-amber-700" : good ? "text-green-700" : word === "Stopped" ? "text-gray-600" : "text-red-700";
                return (
                  <li key={`${r.commit}-${r.at}-${i}`} className="py-1.5">
                    <span className={`font-medium ${tone}`}>{word}</span>
                    <span className="text-gray-800"> · {r.name} · {r.branch}</span>
                    <span className="block text-xs text-gray-500 break-words"><CommitLink sha={r.commit} />{r.title ? ` · ${r.title}` : ""} · {dateTime(r.at)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-gray-700">No runs yet.</p>
          )}
        </Card>
      )}

      {quality && (
        <Card
          title="Code quality (SonarQube)"
          info="Sonar reads all the code after each change and counts problems. Bugs are mistakes that can break something. Vulnerabilities are weak spots an attacker could use. Code smells are untidy code that is harder to change. Coverage is how much of the code the automatic tests run. A is the best grade, E the worst."
          note="The latest scan of the live code (master). Read by your browser from Sonar's public page, no key used."
        >
          {quality.error ? (
            <p className="text-sm text-gray-700">
              {quality.error}{" "}
              <a href={SONAR_URL} target="_blank" rel="noopener noreferrer" className="text-orange-800 underline">Open the report on Sonar</a>
            </p>
          ) : (
            <>
              <dl aria-label="Code quality">
                <Row label="Bugs" value={`${quality.m.bugs ?? "-"} (grade ${RATING[Math.round(quality.m.reliability_rating)] || "-"})`} />
                <Row label="Vulnerabilities" value={`${quality.m.vulnerabilities ?? "-"} (grade ${RATING[Math.round(quality.m.security_rating)] || "-"})`} />
                <Row label="Security hotspots to review" value={quality.m.security_hotspots ?? "-"} />
                <Row label="Code smells" value={`${quality.m.code_smells ?? "-"} (grade ${RATING[Math.round(quality.m.sqale_rating)] || "-"})`} />
                <Row label="Tests cover" value={quality.m.coverage ? `${Number(quality.m.coverage).toLocaleString("en-IN", { maximumFractionDigits: 1 })}% of the code` : "-"} info="Only code that the automatic tests run is counted." />
                <Row label="Repeated code" value={quality.m.duplicated_lines_density ? `${quality.m.duplicated_lines_density}%` : "-"} />
                <Row label="Lines of code" value={Number(quality.m.ncloc || 0).toLocaleString("en-IN")} />
              </dl>
              <p className="text-xs mt-2">
                <a href={SONAR_URL} target="_blank" rel="noopener noreferrer" className="text-orange-800 underline">Open the full report on Sonar</a>
              </p>
            </>
          )}
        </Card>
      )}

      <Card title="Free plans and when to pay" info="Every service we use has a free plan with limits. Each row says what the limit is and when it is time to pay, with links to the service itself." note={`Written by hand and last checked on ${CHECKED}. Plans change, so each row has links to the service itself.`}>
        <ul aria-label="Services" className="divide-y divide-stone-100">
          {SERVICES.map((s) => (
            <li key={s.name} className="py-3 space-y-1">
              <h3 className="text-sm font-semibold text-gray-900">{s.name}</h3>
              <p className="text-xs text-gray-600">{s.use}</p>
              <p className="text-sm text-gray-800"><span className="font-medium">Free plan: </span>{s.limit}</p>
              <p className="text-sm text-gray-800"><span className="font-medium">When to pay: </span>{s.pay}</p>
              <p className="text-xs text-gray-500">{s.note}</p>
              <p className="text-xs space-x-4">
                <a href={s.link} target="_blank" rel="noopener noreferrer" className="text-orange-800 underline">Open {s.name.split(" (")[0]}</a>
                <a href={s.pricing} target="_blank" rel="noopener noreferrer" className="text-orange-800 underline">Plans and prices</a>
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

export default ServicesTab;
