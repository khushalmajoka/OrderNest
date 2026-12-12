import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { Hash } from "lucide-react";
import ModalShell from "../../../common/components/ModalShell";
import { getErrorMessage } from "../../../common/utils/api";
import { ORDER_CREATED, openNewOrder } from "../utils/newOrder";
import { can, isAdmin } from "../../../common/utils/permissions";

const url = () => `${process.env.REACT_APP_BASE_URL}/api/orders/missing-numbers`;
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const small = "min-h-[44px] px-3 rounded-md text-sm";

// A calm line above the orders when order numbers were jumped over (the paper
// book is ahead of the app): add those orders, or say a slip was never used.
const MissingNumbers = ({ account }) => {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const allowed = can(account, "createOrders");

  const load = useCallback(() => {
    axios.get(url(), { headers: auth() }).then((res) => setData(res.data)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!allowed) return undefined;
    load();
    window.addEventListener(ORDER_CREATED, load);
    return () => window.removeEventListener(ORDER_CREATED, load);
  }, [allowed, load]);

  if (!allowed || !data?.count) return null;
  const one = data.count === 1;
  const change = async (body) => {
    try {
      const res = await axios.put(url(), body, { headers: auth() });
      setData(res.data);
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not save. Try again."));
    }
  };
  const add = (number) => {
    setOpen(false);
    // after this window has closed
    setTimeout(() => openNewOrder({ number }), 100);
  };

  return (
    <div role="region" aria-label="Order numbers with no order" className="mb-5 flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:p-4">
      <span className="inline-flex shrink-0 p-1.5 rounded-md text-amber-700 bg-amber-100 self-start">
        <Hash size={18} aria-hidden="true" />
      </span>
      <p className="text-sm text-gray-800 flex-1">
        {data.count} order {one ? "number has" : "numbers have"} no order yet (from {data.numbers[0]}).
      </p>
      <button type="button" onClick={() => setOpen(true)} className="px-4 py-2 min-h-[44px] rounded-lg bg-orange-700 text-white text-sm font-medium hover:bg-orange-800 sm:self-auto self-stretch">
        Check them
      </button>
      {open && createPortal(
        <ModalShell title="Missing order numbers" dirty={false} onClose={() => setOpen(false)} onSubmit={(e) => e.preventDefault()}>
          <p className="text-sm text-gray-700">
            These numbers were skipped. Add the order from its paper slip{isAdmin(account) ? ", or mark the number as not used" : ""}.
          </p>
          <ul className="divide-y divide-stone-100">
            {data.numbers.map((n) => (
              <li key={n} className="flex items-center gap-2 py-1">
                <span className="flex-1 font-semibold text-gray-900">{n}</span>
                <button type="button" onClick={() => add(n)} aria-label={`Add order ${n}`} className={`${small} bg-orange-700 text-white hover:bg-orange-800`}>Add order</button>
                {isAdmin(account) && (
                  <button type="button" onClick={() => change({ unused: n })} aria-label={`${n} was not used`} className={`${small} border text-gray-700 hover:bg-gray-100`}>Not used</button>
                )}
              </li>
            ))}
          </ul>
          {data.count > data.numbers.length && <p className="text-sm text-gray-600">{data.count - data.numbers.length} more after these.</p>}
          {isAdmin(account) && (
            <button
              type="button"
              onClick={() => window.confirm(`Stop asking about all ${data.count} missing numbers?`) && change({ all: true })}
              className="text-sm text-gray-600 underline min-h-[44px]"
            >
              Stop asking about all of these
            </button>
          )}
        </ModalShell>,
        document.body
      )}
    </div>
  );
};

export default MissingNumbers;
