import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { addDays, endOfMonth, format, parseISO, startOfMonth, startOfYear, subMonths } from "date-fns";
import { Download, Eye, EyeOff } from "lucide-react";
import Navbar from "../../shop/components/Navbar";
import LoadingScreen from "../../../common/components/LoadingScreen";
import { Bar, SkeletonRegion } from "../../../common/components/Skeleton";
import InfoTip from "../../dashboard/components/InfoTip";
import { DayBars, NameBars } from "../../dashboard/components/Charts";
import { useShop } from "../../shop/hooks/useShop";
import { useBalanceHidden } from "../../orders/hooks/useAmountsHidden";
import { MASK } from "../../orders/utils/orderColumns";
import { clearSession } from "../../whatsNew/whatsNewStorage";
import { getErrorMessage } from "../../../common/utils/api";
import { can } from "../../../common/utils/permissions";

const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const day = (d) => format(d, "yyyy-MM-dd");

const PRESETS = [
  { id: "7", label: "Last 7 days", range: (t) => [addDays(t, -6), t] },
  { id: "30", label: "Last 30 days", range: (t) => [addDays(t, -29), t] },
  { id: "month", label: "This month", range: (t) => [startOfMonth(t), t] },
  { id: "last", label: "Last month", range: (t) => [startOfMonth(subMonths(t, 1)), endOfMonth(subMonths(t, 1))] },
  { id: "year", label: "This year", range: (t) => [startOfYear(t), t] },
];
const BY = [
  { id: "day", label: "Day", unit: "days" },
  { id: "week", label: "Week", unit: "weeks" },
  { id: "month", label: "Month", unit: "months" },
];

const Tile = ({ label, value, note, tip }) => (
  <div className="bg-white rounded-lg border border-stone-200 shadow-sm p-3 sm:p-4">
    <div className="flex items-start justify-between gap-1">
      <p className="text-xs sm:text-sm text-gray-600">{label}</p>
      <InfoTip label={label}>{tip}</InfoTip>
    </div>
    <p className="mt-1 text-xl sm:text-2xl font-bold text-gray-800">{value}</p>
    <p className="text-xs text-gray-600">{note}</p>
  </div>
);

const Section = ({ title, tip, children }) => (
  <section aria-label={title} className="bg-white rounded-lg border border-stone-200 shadow-sm p-4">
    <div className="flex items-start justify-between gap-2 mb-3">
      <h2 className="font-semibold text-gray-800">{title}</h2>
      <InfoTip label={title}>{tip}</InfoTip>
    </div>
    {children}
  </section>
);

// Reports: orders and sales for any range of days, by day, week or month. Can be saved as an Excel file.
const ReportsPage = () => {
  const navigate = useNavigate();
  const { shop, account, error: shopError, reload: reloadShop } = useShop();
  const userId = localStorage.getItem("userId");
  const [hidden, toggleHidden] = useBalanceHidden(userId);
  const [preset, setPreset] = useState("30");
  const [[from, to], setRange] = useState(() => PRESETS[1].range(new Date()).map(day));
  const [by, setBy] = useState("day");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [tries, setTries] = useState(0);

  // not for this person: back to the dashboard (the server refuses too)
  useEffect(() => {
    if (account && !can(account, "viewReports")) void navigate("/shop/dashboard");
  }, [account, navigate]);

  useEffect(() => {
    if (!shop) return undefined;
    const controller = new AbortController();
    setLoading(true);
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/reports`, {
        params: { from, to, by },
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        signal: controller.signal,
      })
      .then((res) => {
        setData(res.data);
        setError("");
      })
      .catch((err) => {
        if (!axios.isCancel(err)) setError(getErrorMessage(err, "Could not load the report."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [shop, from, to, by, tries]);

  const handleLogout = () => {
    clearSession();
    void navigate("/shop");
  };

  const pick = (p) => {
    setPreset(p.id);
    setRange(p.range(new Date()).map(day));
  };

  const saveExcel = async () => {
    try {
      const { downloadReportExcel } = await import("../utils/reportExcel");
      downloadReportExcel(data);
    } catch {
      toast.error("Could not make the Excel file. Please try again.");
    }
  };

  if (!shop && shopError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{shopError}</p>
        <button onClick={reloadShop} className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800">Try again</button>
      </div>
    );
  }
  if (!shop) return <LoadingScreen message="Opening your reports" />;

  const s = data?.summary;
  const seesMoney = s && s.sales !== undefined;
  const money = (n) => (hidden ? MASK : rupees(n));
  const dateLabel = (d) => format(parseISO(d), by === "month" ? "MMM yyyy" : "d MMM");
  const unit = BY.find((b) => b.id === by).unit;
  const inputClass = "border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400";

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={handleLogout} />
      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8 max-w-6xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl md:text-2xl font-bold text-gray-800">Reports</h1>
          <div className="flex items-center gap-1">
            {seesMoney && (
              <button type="button" onClick={toggleHidden} aria-pressed={!hidden}
                aria-label={hidden ? "Show amounts" : "Hide amounts"} title={hidden ? "Show amounts" : "Hide amounts"}
                className="w-11 h-11 flex items-center justify-center rounded-md text-gray-600 hover:bg-gray-100">
                {hidden ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            )}
            <button type="button" onClick={saveExcel} disabled={!data || loading}
              className="flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-stone-300 bg-white text-sm font-medium text-gray-800 hover:bg-stone-50 disabled:opacity-50">
              <Download size={18} aria-hidden="true" /> Excel
            </button>
          </div>
        </div>

        <section aria-label="Choose the days" className="bg-white rounded-lg border border-stone-200 shadow-sm p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick ranges">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" aria-pressed={preset === p.id} onClick={() => pick(p)}
                className={`min-h-[44px] px-3 rounded-lg border text-sm ${preset === p.id ? "border-orange-500 bg-orange-50 text-orange-900 font-medium" : "border-stone-300 bg-white text-gray-800"}`}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-gray-700">From
              <input type="date" value={from} max={to} onChange={(e) => { setPreset(""); e.target.value && setRange([e.target.value, to]); }} className={`${inputClass} block mt-1`} />
            </label>
            <label className="text-sm text-gray-700">To
              <input type="date" value={to} min={from} onChange={(e) => { setPreset(""); e.target.value && setRange([from, e.target.value]); }} className={`${inputClass} block mt-1`} />
            </label>
            <div role="group" aria-label="Group by" className="flex gap-2">
              {BY.map((b) => (
                <button key={b.id} type="button" aria-pressed={by === b.id} onClick={() => setBy(b.id)}
                  className={`min-h-[44px] px-3 rounded-lg border text-sm ${by === b.id ? "border-orange-500 bg-orange-50 text-orange-900 font-medium" : "border-stone-300 bg-white text-gray-800"}`}>
                  By {b.label.toLowerCase()}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-gray-600">Orders are counted on the day they were made. At most one year at a time.</p>
        </section>

        {error && (
          <div role="alert" className="bg-white border border-stone-200 rounded-lg p-4 text-sm text-gray-700">
            {error} <button onClick={() => setTries((t) => t + 1)} className="underline text-orange-800">Try again</button>
          </div>
        )}
        {!data && !error && (
          <SkeletonRegion label="Loading the report" className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="bg-white rounded-lg border border-stone-200 p-4 space-y-2"><Bar className="h-3 w-1/2" /><Bar className="h-6 w-2/3" /></div>
              ))}
            </div>
          </SkeletonRegion>
        )}

        {data && (
          <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
            <section aria-label="Numbers" className={`grid grid-cols-2 gap-3 ${seesMoney ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
              <Tile label="Orders" value={s.orders} note={`${s.delivered} delivered`}
                tip="All orders made in these days, whatever their status now." />
              <Tile label="Cancelled or closed" value={s.cancelled} note="not counted in sales"
                tip="Orders in these days that were Cancelled or closed as old. They are left out of the sales and the balance." />
              {seesMoney && (
                <>
                  <Tile label="Sales" value={money(s.sales)} note={`average ${money(s.average)} an order`}
                    tip="The total amount of the orders made in these days, cancelled orders left out. This is the value of the orders, not the money already received. The average is the sales divided by the number of orders that count." />
                  <Tile label="Balance to collect" value={money(s.balance)} note={`${money(s.advance)} received as advance`}
                    tip="From these orders: what the customers still have to pay (total minus advance), and the advance already received." />
                </>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Section title={`Orders by ${by}`} tip="One bar for each period: how many orders were made. A week starts on Monday. Point at a bar to see the period and the number.">
                <DayBars points={data.series} field="orders" label="Orders" unit={unit} formatValue={(v) => `${v}`} dateLabel={dateLabel} />
              </Section>
              {seesMoney && (
                <Section title={`Sales by ${by}`} tip="One bar for each period: the total amount of the orders made, cancelled orders left out. Point at a bar to see the period and the amount.">
                  {hidden ? <p className="text-sm text-gray-600">Amounts are hidden. Use the eye at the top to show them.</p>
                    : <DayBars points={data.series} field="sales" label="Sales" unit={unit} formatValue={rupees} dateLabel={dateLabel} />}
                </Section>
              )}
              <Section title="Orders by status" tip="Of the orders made in these days, how many are in each status right now.">
                <NameBars rows={data.byStatus.map((x) => ({ name: x.status, count: x.count }))} valueOf={(r) => r.count} empty="No orders in these days." />
              </Section>
              <Section title="Top products" tip="The 10 products ordered the most in these days, by quantity. Cancelled orders are left out. Only orders made with products from your Products list are counted.">
                <NameBars rows={data.topProducts} valueOf={(r) => r.quantity}
                  formatValue={(v) => `${v}`} empty="No products on orders in these days." />
                {seesMoney && !hidden && data.topProducts.length > 0 && (
                  <p className="text-xs text-gray-600 mt-3">
                    Sales: {data.topProducts.map((p) => `${p.name} ${rupees(p.sales)}`).join(" · ")}
                  </p>
                )}
              </Section>
              <Section title="By order executive" tip="Orders made by each person (the Order executive on the order). Cancelled orders are left out. Orders without an executive are not listed.">
                <NameBars rows={data.byExecutive} valueOf={(r) => r.orders} empty="No order executives in these days." />
              </Section>
            </div>

            <Section title={`Table by ${by}`} tip="The same numbers as the charts, as a table. Empty periods show 0.">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Orders{seesMoney ? " and sales" : ""} by {by}</caption>
                  <thead className="text-left text-gray-600">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-medium">{by === "week" ? "Week starting" : by === "month" ? "Month" : "Day"}</th>
                      <th scope="col" className="py-2 pr-4 font-medium text-right">Orders</th>
                      {seesMoney && <th scope="col" className="py-2 font-medium text-right">Sales</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.series].reverse().map((p) => (
                      <tr key={p.date} className="border-t border-stone-100">
                        <td className="py-2 pr-4">{dateLabel(p.date)}{by === "day" ? `, ${format(parseISO(p.date), "yyyy")}` : ""}</td>
                        <td className="py-2 pr-4 text-right">{p.orders}</td>
                        {seesMoney && <td className="py-2 text-right">{money(p.sales)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </div>
        )}
      </main>
    </div>
  );
};

export default ReportsPage;
