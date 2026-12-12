import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { lazyWithRetry } from "../../../common/utils/lazyWithRetry";
import { CreateOrderModal, WithOpening, preloadSmallDialogs } from "../lazyDialogs";
import { OPEN_NEW_ORDER, announceOrder } from "../utils/newOrder";
import { can } from "../../../common/utils/permissions";

const QuickOrder = lazyWithRetry(() => import("./QuickOrder"));

const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// "New order" on every screen: a + button on a phone and the N key on a computer.
const NewOrder = ({ shop, account }) => {
  const [open, setOpen] = useState(null); // null, "quick" or "full"
  const [number, setNumber] = useState(undefined);
  const allowed = Boolean(shop?._id) && can(account, "createOrders");

  useEffect(() => {
    if (!allowed) return undefined;
    const show = (e) => {
      setNumber(e?.detail || undefined);
      setOpen((now) => now || "quick");
    };
    const onKey = (e) => {
      if (e.key?.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      // not while typing, and not on top of another window
      if (typing(e.target) || document.querySelector('[aria-modal="true"], [role="alertdialog"]')) return;
      e.preventDefault();
      show();
    };
    window.addEventListener(OPEN_NEW_ORDER, show);
    document.addEventListener("keydown", onKey);
    // room under the last row, so the + button never hides it
    document.body.classList.add("has-new-order");
    const timer = setTimeout(preloadSmallDialogs, 1500);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(OPEN_NEW_ORDER, show);
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("has-new-order");
    };
  }, [allowed]);

  if (!allowed) return null;
  const close = () => setOpen(null);
  const shared = { canSeePrices: can(account, "viewAmounts"), defaultExecutive: account?.name || "", onClose: close };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => {
            setNumber(undefined);
            setOpen("quick");
          }}
          aria-label="New order"
          className="new-order-button md:hidden fixed right-4 bottom-4 z-30 w-14 h-14 rounded-full bg-orange-700 text-white shadow-lg flex items-center justify-center active:bg-orange-800"
        >
          <Plus size={28} aria-hidden="true" />
        </button>
      )}
      <WithOpening>
        {open === "quick" && <QuickOrder {...shared} shop={shop} orderNumber={number} onCreated={announceOrder} onFullForm={() => setOpen("full")} />}
        {open === "full" && <CreateOrderModal {...shared} orderNumber={number} shopId={shop._id} canManageProducts={can(account, "manageProducts")} onOrderCreated={announceOrder} />}
      </WithOpening>
    </>
  );
};

export default NewOrder;
