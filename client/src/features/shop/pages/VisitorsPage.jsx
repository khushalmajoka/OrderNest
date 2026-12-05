import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { Heart, Eye, Trash2 } from "lucide-react";
import Navbar from "../components/Navbar";
import LoadingScreen from "../../../common/components/LoadingScreen";
import { useShop } from "../hooks/useShop";
import { getErrorMessage } from "../../../common/utils/api";
import { formatDateTime } from "../../../common/utils/formatDate";
import { clearSession } from "../../whatsNew/whatsNewStorage";

const URL_BASE = `${process.env.REACT_APP_BASE_URL}/api/catalog-visitors`;
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const Names = ({ icon: Icon, title, list }) =>
  list.length > 0 && (
    <p className="text-sm text-gray-700 break-words">
      <Icon size={14} className="inline mr-1 -mt-0.5 text-gray-500" aria-label={title} />
      <span className="sr-only">{title}: </span>
      {list.map((p) => p.name).join(", ")}
    </p>
  );

const Visitor = ({ v, onDelete }) => {
  const [asking, setAsking] = useState(false);
  const title = v.name || (v.phone ? v.phone : "Visitor who gave no name");
  return (
    <li className="bg-white rounded-lg shadow-sm border border-stone-200 p-3 sm:p-4 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-gray-900 break-words">{title}</p>
          <p className="text-xs text-gray-500">
            {[v.name && v.phone, v.pincode && `Pincode ${v.pincode}`].filter(Boolean).join(" · ")}
            {(v.phone && v.name) || v.pincode ? " · " : ""}
            {v.visits} {v.visits === 1 ? "visit" : "visits"} · last seen {formatDateTime(v.lastSeen)}
          </p>
        </div>
        {asking ? (
          <div role="alertdialog" aria-label="Delete this visitor?" className="flex gap-2 shrink-0">
            <button type="button" onClick={() => onDelete(v)} className="px-3 min-h-[40px] rounded-lg bg-red-700 text-white text-sm">
              Delete
            </button>
            <button type="button" onClick={() => setAsking(false)} className="px-3 min-h-[40px] rounded-lg border border-stone-300 text-sm">
              Keep
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            aria-label={`Delete visitor ${title}`}
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-lg text-gray-500 hover:bg-stone-100"
          >
            <Trash2 size={18} />
          </button>
        )}
      </div>
      <Names icon={Eye} title="Looked at" list={v.viewed} />
      <Names icon={Heart} title="Favourites" list={v.liked} />
      {v.orders.length > 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-1">Orders of this phone number</p>
          <ul className="flex flex-wrap gap-2">
            {v.orders.map((o) => (
              <li key={o._id}>
                <Link
                  to={`/shop/dashboard?search=${encodeURIComponent(o.orderId)}`}
                  className="inline-block px-2.5 py-1 rounded-full border border-orange-300 bg-orange-50 text-xs text-orange-900 hover:bg-orange-100"
                >
                  {o.orderId} · {o.status}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
};

// The people who opened the customer catalog (admin only)
const VisitorsPage = () => {
  const navigate = useNavigate();
  const { shop, account, error, reload } = useShop();
  const isAdminAccount = account?.role === "admin";
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    if (account && !isAdminAccount) void navigate("/shop/dashboard");
  }, [account, isAdminAccount, navigate]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await axios.get(URL_BASE, { headers: headers() });
      setData(res.data);
    } catch (err) {
      setLoadError(getErrorMessage(err, "Could not load the visitors."));
    }
  }, []);
  useEffect(() => {
    if (isAdminAccount) void load();
  }, [isAdminAccount, load]);

  const remove = async (v) => {
    try {
      await axios.delete(`${URL_BASE}/${v._id}`, { headers: headers() });
      toast.success("Visitor deleted.");
      void load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not delete."));
    }
  };

  if (!shop && error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{error}</p>
        <button onClick={reload} className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800">Try again</button>
      </div>
    );
  }
  if (!shop || !isAdminAccount) return <LoadingScreen message="Opening the visitors" />;

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={() => { clearSession(); void navigate("/shop"); }} />
      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8 space-y-4 max-w-2xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Visitors</h1>
          <p className="text-sm text-gray-600 mt-1">
            People who opened your catalog link. You see what they typed, what they looked at and liked, and their orders (found by phone number).
            Choose what to ask them in Share catalog on the Products page.
          </p>
        </div>
        {loadError ? (
          <div className="text-center space-y-3 py-6">
            <p className="text-gray-700">{loadError}</p>
            <button type="button" onClick={load} className="px-5 py-2 rounded-lg bg-orange-700 text-white">Try again</button>
          </div>
        ) : !data ? (
          <p role="status" className="text-center text-gray-600 py-6">Loading...</p>
        ) : data.visitors.length === 0 ? (
          <p className="text-center text-gray-700 py-8">No visitors yet. Switch on "Ask customers" in Share catalog to start.</p>
        ) : (
          <>
            <p className="text-sm text-gray-700">
              {data.total} {data.total === 1 ? "visitor" : "visitors"}, {data.withName} with a name.
            </p>
            <ul className="space-y-3">
              {data.visitors.map((v) => (
                <Visitor key={v._id} v={v} onDelete={remove} />
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  );
};

export default VisitorsPage;
