import { useCallback, useEffect, useState } from "react";
import axios from "axios";

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const base = process.env.REACT_APP_BASE_URL;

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
const CHECKED = "2026-12-04";
const SERVICES = [
  {
    name: "Render (the servers)",
    use: "Runs the live and the test server.",
    limit: "Free web service: goes to sleep after about 15 minutes without visitors (the next visit waits while it wakes up), 512 MB memory, 750 free hours a month.",
    pay: "When the waiting after a sleep bothers your users. A paid plan keeps the server awake.",
    link: "https://dashboard.render.com",
    pricing: "https://render.com/pricing",
    note: "Render does not give usage numbers safely to other programs, so look at Billing and Metrics on its page.",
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

const Card = ({ title, children, note }) => (
  <section className="bg-white rounded-xl shadow-sm border border-stone-200 p-4">
    <h2 className="text-sm font-semibold text-gray-800 mb-1">{title}</h2>
    {note && <p className="text-xs text-gray-500 mb-3">{note}</p>}
    {children}
  </section>
);

const Row = ({ label, value }) => (
  <div className="flex flex-wrap justify-between gap-x-4 py-1.5 text-sm">
    <dt className="text-gray-600">{label}</dt>
    <dd className="text-gray-900 tabular-nums text-right">{value}</dd>
  </div>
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
    load();
  }, [load]);

  const server = data?.server;
  const requests = data?.requests;
  const db = data?.database;
  const email = data?.email;
  const checks = data?.checks;
  const memoryLimit = 512 * MB; // Render's free plan
  const memoryPercent = server ? (server.memoryUsedBytes * 100) / memoryLimit : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600">Live numbers, read when you open this tab or press Refresh.</p>
        <button type="button" onClick={load} disabled={loading} className="px-4 py-2 min-h-[40px] rounded-lg border border-stone-300 text-sm font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-60">
          {loading ? "Reading..." : "Refresh"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm rounded-md bg-red-50 border border-red-200 text-red-800 px-3 py-2">{error}</p>}

      {server && (
        <Card title="Server" note="The server that answered this page (live or test, depending on the website you are on).">
          <dl className="divide-y divide-stone-100">
            <Row label="Name" value={server.name || "Running on this computer"} />
            <Row label="Version" value={server.commit || "not known"} />
            <Row label="Awake for" value={duration(server.uptimeSeconds)} />
            <Row label="Starts in the last 30 days" value={server.startsLast30Days ?? "not known"} />
            <Row label="Memory used" value={`${mb(server.memoryUsedBytes)} of ${mb(memoryLimit)} (${Math.round(memoryPercent)}%)`} />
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
                  <li key={`${s.at}-${i}`}>{dateTime(s.at)}{s.commit ? ` · version ${s.commit}` : ""}</li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}

      {requests && (
        <Card title="Requests since this start" note="Counted in memory only. No customer data is kept: only the address, the answer and the time.">
          <dl className="divide-y divide-stone-100">
            <Row label="Requests" value={requests.requests.toLocaleString("en-IN")} />
            <Row label="Server errors (5xx)" value={requests.serverErrors} />
            <Row label="Slower than 2 seconds" value={requests.slowOver2s} />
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
        <Card title="Database" note="Read from the database itself, so the numbers are exact. The free plan stops at 512 MB (data and indexes).">
          {db.error ? (
            <p className="text-sm text-gray-700">{db.error}</p>
          ) : (
            <>
              <dl className="divide-y divide-stone-100">
                <Row label="Used" value={`${mb(db.usedBytes)} of ${mb(db.limitBytes)} (${db.usedPercent}%)`} />
                <Row label="Documents" value={db.documents.toLocaleString("en-IN")} />
                {db.growth?.bytesPerDay !== undefined && <Row label="Growing by" value={`${mb(db.growth.bytesPerDay)} a day`} />}
                {db.growth?.daysUntilFull !== undefined && <Row label="Full in about" value={`${db.growth.daysUntilFull.toLocaleString("en-IN")} days`} />}
              </dl>
              <div className="mt-2"><Bar percent={db.usedPercent} label="Database used" /></div>
              {db.growth?.bytesPerDay === undefined && (
                <p className="text-xs text-gray-500 mt-2">The growth and the "full in" date appear after this page has watched the size for 3 days.</p>
              )}
              {db.collections?.length > 0 && (
                <details className="mt-2">
                  <summary className="text-sm text-orange-800 cursor-pointer min-h-[32px]">Size of each collection</summary>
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

      {email && (
        <Card title="Emails (Brevo)" note="Asked from Brevo with the key that already sends the sign-up codes. Nothing is changed.">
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
        <Card title="Code checks (GitHub)" note={`The latest runs for ${checks.repo}. Read from GitHub's public page, no key used.`}>
          {checks.error ? (
            <p className="text-sm text-gray-700">{checks.error}</p>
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
                    <span className="block text-xs text-gray-500 break-words">{r.commit} {r.title ? `· ${r.title}` : ""} · {dateTime(r.at)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-gray-700">No runs yet.</p>
          )}
        </Card>
      )}

      <Card title="Free plans and when to pay" note={`Written by hand and last checked on ${CHECKED}. Plans change, so each row has links to the service itself.`}>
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
