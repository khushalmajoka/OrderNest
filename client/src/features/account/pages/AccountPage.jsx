import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Check, X } from "lucide-react";
import Navbar from "../../shop/components/Navbar";
import LoadingScreen from "../../../common/components/LoadingScreen";
import MyPasswordCard from "../../shop/components/MyPasswordCard";
import ChangeEmailCard from "../../shop/components/ChangeEmailCard";
import ChangePasswordCard from "../../shop/components/ChangePasswordCard";
import { useShop } from "../../shop/hooks/useShop";
import { clearSession } from "../../whatsNew/whatsNewStorage";
import { formatDateTime } from "../../../common/utils/formatDate";
import { POWERS, isAdmin } from "../../../common/utils/permissions";

const Card = ({ title, children }) => (
  <section aria-label={title} className="bg-white rounded-lg border border-stone-200 shadow-sm p-4 sm:p-5">
    <h2 className="font-semibold text-gray-800 mb-3">{title}</h2>
    {children}
  </section>
);

const Row = ({ label, value }) => (
  <div className="flex flex-col sm:flex-row sm:gap-4 py-1.5 text-sm">
    <dt className="sm:w-32 shrink-0 text-gray-600">{label}</dt>
    <dd className="font-medium text-gray-900 break-all">{value}</dd>
  </div>
);

// What I last did in this shop (no amounts: staff may not see them)
const RecentActivity = () => {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    axios
      .get(`${process.env.REACT_APP_BASE_URL}/api/activity/mine`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        signal: controller.signal,
      })
      .then((res) => setItems(res.data.items))
      .catch((err) => {
        if (!axios.isCancel(err)) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed) return <p className="text-sm text-gray-600">Could not load your recent activity.</p>;
  if (!items) return <p role="status" className="text-sm text-gray-600">Loading...</p>;
  if (!items.length) return <p className="text-sm text-gray-600">Nothing yet. What you create or change will show here.</p>;
  return (
    <ul className="divide-y divide-stone-100">
      {items.map((item, i) => (
        <li key={`${item.createdAt}-${i}`} className="py-2 text-sm">
          <p className="text-gray-800 break-words">{item.text}</p>
          <p className="text-xs text-gray-600">{formatDateTime(item.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
};

// One page about the logged-in person: who I am, what I may do, my password, what I did lately.
const AccountPage = () => {
  const navigate = useNavigate();
  const { shop, account, error, reload } = useShop();

  const handleLogout = () => {
    clearSession();
    void navigate("/shop");
  };

  if (!shop && error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{error}</p>
        <button onClick={reload} className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800">Try again</button>
      </div>
    );
  }
  if (!shop || !account) return <LoadingScreen message="Opening your account" />;

  const owner = isAdmin(account);
  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={handleLogout} />
      <main id="main" tabIndex={-1} className="scroll-mt-24 outline-none p-4 md:p-8 max-w-3xl mx-auto space-y-5">
        <h1 className="text-xl md:text-2xl font-bold text-gray-800">My account</h1>

        <Card title="About me">
          <dl>
            <Row label="Name" value={account.name} />
            <Row label="Role" value={owner ? "Owner (admin)" : "Staff"} />
            {account.email && <Row label="Email login" value={account.email} />}
            {account.username && <Row label="Username" value={account.username} />}
            <Row label="Shop" value={shop.name} />
          </dl>
        </Card>

        <Card title="What I can do">
          {owner ? (
            <p className="text-sm text-gray-700">You are the owner of this shop. You can do everything: orders, products, staff, settings and history.</p>
          ) : (
            <>
              <ul className="space-y-1.5">
                <li className="flex items-center gap-2 text-sm text-gray-800">
                  <Check size={16} className="text-green-700 shrink-0" aria-hidden="true" />
                  <span>See orders <span className="sr-only">: yes</span></span>
                </li>
                {POWERS.map(([key, label]) => {
                  const yes = Boolean(account.permissions?.[key]);
                  return (
                    <li key={key} className={`flex items-center gap-2 text-sm ${yes ? "text-gray-800" : "text-gray-600"}`}>
                      {yes ? <Check size={16} className="text-green-700 shrink-0" aria-hidden="true" /> : <X size={16} className="text-gray-500 shrink-0" aria-hidden="true" />}
                      <span>{label}<span className="sr-only">{yes ? ": yes" : ": no"}</span></span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-gray-600 mt-3">Need more? Ask your admin. They can change this on the Staff page.</p>
            </>
          )}
        </Card>

        {account.devMode ? (
          <Card title="Login and password">
            <p className="text-sm text-gray-700">You are inside this shop as the developer. The owner's login and password cannot be changed from here.</p>
          </Card>
        ) : owner ? (
          <>
            <ChangeEmailCard email={account.email} onChanged={reload} />
            <ChangePasswordCard />
          </>
        ) : (
          <MyPasswordCard account={account} onRefresh={reload} onPasswordChanged={handleLogout} />
        )}

        {!account.devMode && (
          <Card title="What I did lately">
            <RecentActivity />
          </Card>
        )}
      </main>
    </div>
  );
};

export default AccountPage;
