import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import Navbar from "../../shop/components/Navbar";
import LoadingScreen from "../../../common/components/LoadingScreen";
import { Bar, SkeletonRegion } from "../../../common/components/Skeleton";
import InfoTip from "../../dashboard/components/InfoTip";
import { useShop } from "../../shop/hooks/useShop";
import { clearSession } from "../../whatsNew/whatsNewStorage";
import { getErrorMessage } from "../../../common/utils/api";
import { formatDay } from "../../../common/utils/formatDate";
import { can } from "../../../common/utils/permissions";
import { confirmOwnName, isOwnNameAnswer, nameProblem } from "../../../common/utils/customerName";

const rupees = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const SORTS = [
  { value: "recent", label: "Latest order first" },
  { value: "orders", label: "Most orders" },
  { value: "spent", label: "Spent the most" },
  { value: "name", label: "Name A to Z" },
];
const LIMIT = 50;

// The orders page, looking for this customer
const ordersLink = (c) => {
  const digits = String(c.phone || "").replace(/\D/g, "");
  const term = digits.length >= 10 ? digits.slice(-10) : c.name;
  return `/shop/orders?search=${encodeURIComponent(term || "")}`;
};

const TAGS = {
  regular: { label: "Regular", tone: "bg-green-100 text-green-900", tip: "3 or more orders" },
  new: { label: "New", tone: "bg-blue-100 text-blue-900", tip: "first order in the last 30 days" },
  away: { label: "Away", tone: "bg-amber-100 text-amber-900", tip: "no order for 60 days or more" },
  big: { label: "Big spender", tone: "bg-purple-100 text-purple-900", tip: "among the top tenth by total" },
};

const Tags = ({ tags = [] }) => (
  <>
    {tags.map((t) => (
      <span key={t} title={TAGS[t]?.tip} className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TAGS[t]?.tone || ""}`}>
        {TAGS[t]?.label || t}
      </span>
    ))}
  </>
);

// The name of a customer; without one, the phone number is the main line
const Who = ({ c }) => (
  <>
    <span className="font-medium break-words">{c.name || c.phone || "No phone, no name"}</span>
    {!c.name && c.phone && <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-gray-600">no name</span>}
  </>
);

// "Add name": saves one name on all the orders of this phone that have none (never replaces a name)
const AddName = ({ customer, onDone }) => {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  // opened by a press on "Add name": the cursor goes straight into the box
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const problem = nameProblem(name);
    if (problem || !name.trim()) {
      toast.error(problem || "Please type the name.");
      return;
    }
    setBusy(true);
    const send = (confirmed) =>
      axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/customers/name`,
        { phone: customer.phone, name, ...(confirmed ? { confirmOwnName: true } : {}) },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      );
    try {
      let res;
      try {
        res = await send(false);
      } catch (err) {
        if (!isOwnNameAnswer(err) || !confirmOwnName(err)) throw err;
        res = await send(true);
      }
      toast.success(`Name added to ${res.data.changed} ${res.data.changed === 1 ? "order" : "orders"}.`);
      setOpen(false);
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not add the name."));
    } finally {
      setBusy(false);
    }
  };
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-[44px] px-2 text-sm text-orange-800 underline">
        Add name
      </button>
    );
  }
  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2 mt-1">
      <label className="sr-only" htmlFor={`name-${customer.key}`}>Customer name</label>
      <input id={`name-${customer.key}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} ref={box}
        placeholder="Customer name" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-44 focus:outline-none focus:ring-2 focus:ring-orange-400" />
      <button type="submit" disabled={busy} className="min-h-[44px] px-3 rounded-lg bg-orange-700 text-white text-sm font-medium hover:bg-orange-800 disabled:opacity-50">
        {busy ? "Saving..." : "Save"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="min-h-[44px] px-2 text-sm text-gray-700 underline">Cancel</button>
    </form>
  );
};

const CHIPS = [
  { id: "", label: "All", count: "all" },
  { id: "came_back", label: "Came back", count: "cameBack" },
  { id: "away", label: "Away", count: "away" },
  { id: "no_name", label: "No name", count: "noName" },
];

// Customers: the shop's orders grouped by phone number. Nothing to type in: it is worked out from the orders.
const CustomersPage = () => {
  const navigate = useNavigate();
  const { shop, account, error: shopError, reload: reloadShop } = useShop();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [tries, setTries] = useState(0);

  // not for this person: back to the dashboard (the server refuses too)
  useEffect(() => {
    if (account && !can(account, "viewCustomers")) void navigate("/shop/dashboard");
  }, [account, navigate]);

  // wait a moment after typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!shop) return undefined;
    const controller = new AbortController();
    setLoading(true);
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/customers`, {
        params: { search, sort, filter, page, limit: LIMIT },
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        signal: controller.signal,
      })
      .then((res) => {
        setData(res.data);
        setError("");
      })
      .catch((err) => {
        if (!axios.isCancel(err)) setError(getErrorMessage(err, "Could not load the customers."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [shop, search, sort, filter, page, tries]);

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
  if (!shop) return <LoadingScreen message="Opening your customers" />;

  const seesMoney = can(account, "viewAmounts");
  const items = data?.items || [];

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={handleLogout} />
      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8 max-w-6xl mx-auto space-y-4">
        <h1 className="text-xl md:text-2xl font-bold text-gray-800">Customers</h1>

        {data && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
              {CHIPS.map((c) => (
                <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => { setFilter(c.id); setPage(1); }}
                  className={`min-h-[44px] px-3 rounded-lg border text-sm ${filter === c.id ? "border-orange-500 bg-orange-50 text-orange-900 font-medium" : "border-stone-300 bg-white text-gray-800"}`}>
                  {c.label} <span className="text-gray-600">({data.counts?.[c.count] ?? 0})</span>
                </button>
              ))}
            </div>
            <InfoTip label="Customers">
              A customer is one phone number, even if the name is written differently. Came back: 2 or more orders.
              Away: nothing open and no order for 60 days or more. No name: the orders have no customer name.
              Labels: Regular (3+ orders), New (first order in the last 30 days), Big spender (top tenth by total).
            </InfoTip>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <input type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or phone..." aria-label="Search customers"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <span className="shrink-0">Sort by</span>
            <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}
              className="border border-gray-300 rounded-lg px-3 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400">
              {SORTS.filter((s) => s.value !== "spent" || seesMoney).map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        {error && !data && (
          <div role="alert" className="bg-white border border-stone-200 rounded-lg p-4 text-sm text-gray-700">
            {error} <button onClick={() => setTries((t) => t + 1)} className="underline text-orange-800">Try again</button>
          </div>
        )}
        {!data && !error && (
          <SkeletonRegion label="Loading the customers" className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-lg border border-stone-200 p-4 space-y-2"><Bar className="h-4 w-1/2" /><Bar className="h-3 w-1/3" /></div>
            ))}
          </SkeletonRegion>
        )}

        {data && (
          <>
            {items.length === 0 ? (
              <p role="status" className="text-center text-gray-600 py-8">
                {search || filter ? "No customer matches this." : "No customers yet. They appear when the first order is made."}
              </p>
            ) : (
              <div className={loading ? "opacity-60" : ""}>
                {/* Phone: cards */}
                <ul className="md:hidden space-y-2">
                  {items.map((c) => (
                    <li key={c.key}>
                      <Link to={ordersLink(c)} className="block bg-white rounded-lg border border-stone-200 shadow-sm p-3 hover:shadow-md">
                        <p className="text-gray-900"><Who c={c} /></p>
                        {c.name && <p className="text-sm text-gray-600">{c.phone || "No phone"}</p>}
                        {c.tags?.length > 0 && <p className="mt-1 flex flex-wrap gap-1"><Tags tags={c.tags} /></p>}
                        <p className="text-xs text-gray-600 mt-1">
                          {c.orders} {c.orders === 1 ? "order" : "orders"}
                          {c.open > 0 ? `, ${c.open} open` : ""}
                          {c.lastOrderAt ? ` · last ${formatDay(c.lastOrderAt)}` : ""}
                        </p>
                        {c.total !== undefined && (
                          <p className="text-xs text-gray-700 mt-1">Total {rupees(c.total)} · Balance {rupees(c.balance)}</p>
                        )}
                      </Link>
                      {c.canAddName && can(account, "editOrders") && <div className="px-3"><AddName customer={c} onDone={() => setTries((t) => t + 1)} /></div>}
                    </li>
                  ))}
                </ul>
                {/* Computer: table */}
                <div className="hidden md:block bg-white rounded-lg border border-stone-200 shadow-sm overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Customers</caption>
                    <thead className="bg-stone-50 text-left text-gray-600">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-medium">Customer</th>
                        <th scope="col" className="px-4 py-3 font-medium">Phone</th>
                        <th scope="col" className="px-4 py-3 font-medium text-right">Orders</th>
                        <th scope="col" className="px-4 py-3 font-medium">Last order</th>
                        {seesMoney && <th scope="col" className="px-4 py-3 font-medium text-right">Total</th>}
                        {seesMoney && <th scope="col" className="px-4 py-3 font-medium text-right">Balance</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((c) => (
                        <tr key={c.key} className="border-t border-stone-100 hover:bg-stone-50">
                          <td className="px-4 py-3">
                            <Link to={ordersLink(c)} className="text-orange-800 underline"><Who c={c} /></Link>
                            {c.tags?.length > 0 && <span className="ml-2 inline-flex flex-wrap gap-1"><Tags tags={c.tags} /></span>}
                            {c.canAddName && can(account, "editOrders") && <div><AddName customer={c} onDone={() => setTries((t) => t + 1)} /></div>}
                          </td>
                          <td className="px-4 py-3 text-gray-700">{c.name ? c.phone || "No phone" : ""}</td>
                          <td className="px-4 py-3 text-right">{c.orders}{c.open > 0 && <span className="text-xs text-gray-600"> ({c.open} open)</span>}</td>
                          <td className="px-4 py-3 text-gray-700">{c.lastOrderAt ? formatDay(c.lastOrderAt) : ""}</td>
                          {seesMoney && <td className="px-4 py-3 text-right">{c.total !== undefined ? rupees(c.total) : ""}</td>}
                          {seesMoney && <td className="px-4 py-3 text-right">{c.balance !== undefined ? rupees(c.balance) : ""}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between text-sm text-gray-700">
              <span>{data.matching} {data.matching === 1 ? "customer" : "customers"}{search ? " found" : ""}</span>
              <span className="flex gap-2">
                <button disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}
                  className="min-h-[44px] px-4 rounded-lg border border-stone-300 bg-white disabled:opacity-50">Previous</button>
                <button disabled={!data.hasMore || loading} onClick={() => setPage((p) => p + 1)}
                  className="min-h-[44px] px-4 rounded-lg border border-stone-300 bg-white disabled:opacity-50">Next</button>
              </span>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default CustomersPage;
