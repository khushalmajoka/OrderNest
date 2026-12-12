import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ChartColumn, ClipboardCheck, Clock, Eye, EyeOff, IndianRupee, LayoutDashboard, RefreshCw } from "lucide-react";
import Navbar from "../../shop/components/Navbar";
import { ORDER_CREATED } from "../../orders/utils/newOrder";
import LoadingScreen from "../../../common/components/LoadingScreen";
import { Bar, SkeletonRegion } from "../../../common/components/Skeleton";
import WhatsNewModal from "../../whatsNew/WhatsNewModal";
import { clearSession, hasSeenWhatsNew, markWhatsNewSeen } from "../../whatsNew/whatsNewStorage";
import { useShop } from "../../shop/hooks/useShop";
import { useBalanceHidden } from "../../orders/hooks/useAmountsHidden";
import { MASK } from "../../orders/utils/orderColumns";
import { can } from "../../../common/utils/permissions";
import { DayBars, NameBars } from "../components/Charts";
import InfoTip from "../components/InfoTip";
import Board from "../components/Board";
import { COLOR_OPTIONS, resolveStatusColors } from "../../../common/utils/statusColors";
import { useDashboardData } from "../hooks/useDashboardData";

// one colour for each of the top 5 products
const PRODUCT_BARS = ["bg-orange-600", "bg-blue-500", "bg-teal-500", "bg-purple-500", "bg-pink-400"];

const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

// "3 more than yesterday" in words (not only colour or an arrow)
const compare = (now, before, than) => {
  const diff = now - before;
  if (diff === 0) return `same as ${than}`;
  return `${Math.abs(diff).toLocaleString("en-IN")} ${diff > 0 ? "more" : "fewer"} than ${than}`;
};

const compareMoney = (now, before) => {
  const diff = Math.round(now) - Math.round(before);
  return diff === 0 ? "same as yesterday" : `${rupees(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than yesterday`;
};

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

const ActionCard = ({ to, icon: Icon, tone, title, count, note, tip }) => (
  <div className="relative">
    <Link to={to} className="block h-full bg-white rounded-lg border border-stone-200 shadow-sm p-3 sm:p-4 hover:shadow-md min-h-[44px]">
      <div className="flex items-center gap-2 text-sm text-gray-700 pr-7">
        <span className={`inline-flex p-1.5 rounded-md ${tone}`}><Icon size={16} aria-hidden="true" /></span>
        <span>{title}</span>
      </div>
      <p className="mt-2 text-2xl font-bold text-gray-800">{count}</p>
      <p className="text-xs text-gray-600">{note}</p>
    </Link>
    <InfoTip label={title} className="absolute top-3 right-3">{tip}</InfoTip>
  </div>
);

const Section = ({ title, tip, children, className = "" }) => (
  <section aria-label={title} className={`h-full bg-white rounded-lg border border-stone-200 shadow-sm p-4 ${className}`}>
    <div className="flex items-start justify-between gap-2 mb-3">
      <h2 className="font-semibold text-gray-800">{title}</h2>
      <InfoTip label={title}>{tip}</InfoTip>
    </div>
    {children}
  </section>
);

const Skeleton = () => (
  <SkeletonRegion label="Loading the dashboard" className="space-y-4">
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-white rounded-lg border border-stone-200 p-4 space-y-2">
          <Bar className="h-3 w-1/2" /><Bar className="h-6 w-2/3" /><Bar className="h-3 w-3/4" />
        </div>
      ))}
    </div>
    <div className="bg-white rounded-lg border border-stone-200 p-4"><Bar className="h-32 w-full" /></div>
  </SkeletonRegion>
);

const DashboardPage = () => {
  const navigate = useNavigate();
  const { shop, account, error: shopError, reload: reloadShop } = useShop();
  const { data, error, loading, reload } = useDashboardData(shop?._id);
  const userId = localStorage.getItem("userId");
  const [hidden, toggleHidden] = useBalanceHidden(userId);
  const [arranging, setArranging] = useState(false);
  const [showWhatsNew, setShowWhatsNew] = useState(() => !hasSeenWhatsNew(userId));

  // an order made from this page: bring the numbers up to date
  useEffect(() => {
    window.addEventListener(ORDER_CREATED, reload);
    return () => window.removeEventListener(ORDER_CREATED, reload);
  }, [reload]);

  const handleLogout = () => {
    clearSession();
    void navigate("/shop");
  };

  if (!shop && shopError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{shopError}</p>
        <button onClick={reloadShop} className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800">Try again</button>
      </div>
    );
  }
  if (!shop) return <LoadingScreen message="Opening your dashboard" />;

  const money = (n) => (hidden ? MASK : rupees(n));
  const actions = data?.actions;
  const seesMoney = actions && actions.balance !== undefined;
  const review = actions ? actions.probablyDelivered + actions.late : 0;
  const cards = [];
  if (actions) {
    if (actions.overdue > 0) {
      cards.push(<ActionCard key="overdue" to="/shop/orders?view=overdue" icon={AlertTriangle} tone="text-red-600 bg-red-100"
        title="Overdue" count={actions.overdue} note="delivery date passed"
        tip="Open orders whose delivery date has already passed. Delivered, cancelled and closed orders are not counted. Tap the card to see them." />);
    }
    if (actions.untouched > 0) {
      cards.push(<ActionCard key="untouched" to="/shop/orders?view=open" icon={Clock} tone="text-amber-700 bg-amber-100"
        title="Not touched for a week" count={actions.untouched} note={`open, not changed for ${actions.untouchedDays}+ days`}
        tip={`Open orders that nobody has changed for ${actions.untouchedDays} days or more. They may have been forgotten. Tap the card to see all open orders, and look at the Updated column.`} />);
    }
    if (review > 0 && can(account, "editOrders")) {
      cards.push(<ActionCard key="review" to="/shop/orders?review=1" icon={ClipboardCheck} tone="text-purple-600 bg-purple-100"
        title="Need your review" count={review} note={`${actions.probablyDelivered} probably delivered, ${actions.late} late`}
        tip="Orders that look stuck. Probably delivered: marked Ready or Dispatched but still open. Late: open orders far past their delivery date. You can change the number of days in Settings. Tap the card to check them one by one." />);
    }
    if (seesMoney && actions.balanceOrders > 0) {
      cards.push(<ActionCard key="balance" to="/shop/orders?view=balance" icon={IndianRupee} tone="text-blue-600 bg-blue-100"
        title="Balance to collect" count={money(actions.balance)} note={`from ${actions.balanceOrders} ${actions.balanceOrders === 1 ? "order" : "orders"}`}
        tip="Money still to collect from customers: total minus advance, from all orders that are not cancelled or closed. Tap the card to see those orders." />);
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={handleLogout} />
      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8 max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-gray-800">Dashboard</h1>
            <p className="text-sm text-gray-600">{shop.name}</p>
          </div>
          <div className="flex items-center gap-1">
            {can(account, "viewReports") && (
              <Link to="/shop/reports" className="flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-stone-300 bg-white text-sm font-medium text-gray-800 whitespace-nowrap hover:bg-stone-50">
                <ChartColumn size={18} aria-hidden="true" /> Full report
              </Link>
            )}
            {data && (
              <button type="button" onClick={() => setArranging((on) => !on)} aria-pressed={arranging}
                aria-label="Arrange the dashboard" title="Arrange the dashboard"
                className={`w-11 h-11 flex items-center justify-center rounded-md hover:bg-gray-100 ${arranging ? "bg-orange-100 text-orange-800" : "text-gray-600"}`}>
                <LayoutDashboard size={20} />
              </button>
            )}
            {data && seesMoney && (
              <button type="button" onClick={toggleHidden} aria-pressed={!hidden}
                aria-label={hidden ? "Show amounts" : "Hide amounts"} title={hidden ? "Show amounts" : "Hide amounts"}
                className="w-11 h-11 flex items-center justify-center rounded-md text-gray-600 hover:bg-gray-100">
                {hidden ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            )}
            <button type="button" onClick={reload} disabled={loading} aria-label="Refresh the numbers" title="Refresh"
              className="w-11 h-11 flex items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:opacity-50">
              <RefreshCw size={20} className={loading ? "animate-spin motion-reduce:animate-none" : ""} />
            </button>
          </div>
        </div>

        {error && !data && (
          <div role="alert" className="bg-white border border-stone-200 rounded-lg p-4 text-sm text-gray-700">
            {error}{" "}
            <button onClick={reload} className="underline text-orange-800">Try again</button>
          </div>
        )}
        {!data && !error && <Skeleton />}

        {data && (
          <div className="space-y-5">
            <Board storageKey={`dashboardLayout:${userId}`} arranging={arranging} onDone={() => setArranging(false)} blocks={[
              { id: "needs", title: "Needs action", wide: true, render: (wide) => (
            <section aria-label="Needs action">
              <div className="flex items-center gap-2 mb-2">
                <h2 className="font-semibold text-gray-800">Needs action</h2>
                <InfoTip label="Needs action">These are the orders that need you today. A card shows only when there is something to do. Tap a card to open those orders.</InfoTip>
              </div>
              {cards.length ? (
                <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${wide ? "lg:grid-cols-4" : ""}`}>{cards}</div>
              ) : (
                <p role="status" className="bg-white border border-stone-200 rounded-lg p-4 text-sm text-gray-700">
                  All clear. Nothing needs action right now.
                </p>
              )}
            </section>
              ) },
              { id: "numbers", title: "Numbers", wide: true, render: (wide) => (
            <section aria-label="Numbers" className={`grid grid-cols-2 gap-3 ${wide ? (seesMoney ? "lg:grid-cols-5" : "lg:grid-cols-3") : ""}`}>
              <Tile label="Orders today" value={data.today.orders} note={compare(data.today.orders, data.yesterday.orders, "yesterday")}
                tip="How many orders were created today. The line below compares it with yesterday (the whole day)." />
              <Tile label="Orders, last 7 days" value={data.last7.orders} note={compare(data.last7.orders, data.previous7.orders, "the 7 days before")}
                tip="Orders created in the last 7 days, today included. The line below compares it with the 7 days before that." />
              <Tile label="Open orders" value={actions.open} note="not delivered or closed yet"
                tip="All orders that are not Delivered, Cancelled or Closed yet. This is the work still in progress, whatever day the orders were made." />
              {seesMoney && (
                <>
                  <Tile label="Sales today" value={money(data.today.sales)} note={hidden ? "amounts hidden" : compareMoney(data.today.sales, data.yesterday.sales)}
                    tip="The total amount of the orders created today. Cancelled orders are left out. This is the value of the orders, not the money already received." />
                  <Tile label="Sales, last 7 days" value={money(data.last7.sales)} note="cancelled orders left out"
                    tip="The total amount of the orders created in the last 7 days, today included. Cancelled orders are left out. This is the value of the orders, not the money already received." />
                </>
              )}
            </section>
              ) },
              { id: "perDay", title: "Orders per day", render: () => (
                <Section title={`Orders per day (last ${data.days} days)`} tip="One bar for each day: how many orders were created that day. A taller bar is a busier day. Point at a bar to see the day and the number. The line below the chart gives the total and the busiest day.">
                <DayBars points={data.perDay} field="orders" label="Orders per day" formatValue={(v) => `${v}`} />
              </Section>
              ) },
              seesMoney && { id: "salesPerDay", title: "Sales per day", render: () => (
                <Section title={`Sales per day (last ${data.days} days)`} tip="One bar for each day: the total amount of the orders created that day, cancelled orders left out. Point at a bar to see the day and the amount.">
                  {hidden ? (
                    <p className="text-sm text-gray-600">Amounts are hidden. Use the eye at the top to show them.</p>
                  ) : (
                    <DayBars points={data.perDay} field="sales" label="Sales per day" formatValue={rupees} color="#15803d" />
                  )}
                </Section>
              ) },
              { id: "status", title: "Orders by status", render: () => (
                <Section title="Orders by status" tip="Of the orders created in the last 30 days, how many are in each status right now. It shows where your orders are waiting.">
                <NameBars
                  rows={data.byStatus.map((s) => ({ name: s.status, count: s.count }))}
                  valueOf={(r) => r.count}
                  barClass={(r) => COLOR_OPTIONS[resolveStatusColors(shop)[r.name]?.color]?.swatch}
                  empty="No orders in the last 30 days."
                />
              </Section>
              ) },
              { id: "products", title: "Top products", render: () => (
                <Section title="Top products (by quantity)" tip="The 5 products ordered the most in the last 30 days, counted by quantity. Cancelled orders are left out. Only orders made with products from your Products list are counted. Old orders typed as free text are not.">
                <NameBars rows={data.topProducts} valueOf={(r) => r.quantity} barClass={(r, i) => PRODUCT_BARS[i % PRODUCT_BARS.length]} empty="No products on orders in the last 30 days." />
              </Section>
              ) },
            ].filter(Boolean)} />
            <p className="text-xs text-gray-600">
              Charts show orders made in the last {data.days} days. <Link to="/shop/orders" className="underline">Go to all orders</Link>
            </p>
          </div>
        )}
        {showWhatsNew && (
          <WhatsNewModal onConfirm={() => { markWhatsNewSeen(userId); setShowWhatsNew(false); }} />
        )}
      </main>
    </div>
  );
};

export default DashboardPage;
