import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";
import { useBackToClose } from "../../../common/hooks/useBackToClose";
import { dueOf, rupees } from "../utils/money";

const paise = (n) => Math.round(n * 100) / 100;

// What is paid on an order so far. Only the two amounts are sent.
const savePaid = async (order, advance) => {
  const res = await axios.put(
    `${process.env.REACT_APP_BASE_URL}/api/orders/${order._id}`,
    { total: order.total, advance },
    { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
  );
  return res.data.order;
};

// "Payment received": type what the customer paid now; the app adds it up.
//   onSaved(order): the order as saved (also after Undo)
const PaymentDialog = ({ order, onSaved, onClose }) => {
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const box = useRef(null);
  const due = dueOf(order);

  useBackToClose("payment", onClose);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const paid = paise(Number(amount) || 0);
  const tooMuch = paid > due;

  const save = async (now) => {
    if (saving || !(now > 0) || now > due) return;
    setSaving(true);
    const before = Number(order.advance) || 0;
    try {
      const saved = await savePaid(order, now === due ? order.total : paise(before + now));
      onSaved(saved);
      onClose();
      const left = dueOf(saved);
      const undo = async (id) => {
        toast.dismiss(id);
        try {
          onSaved(await savePaid(saved, before));
          toast.success("Undone.");
        } catch (err) {
          toast.error(getErrorMessage(err, "Could not undo the payment."));
        }
      };
      toast(
        (t) => (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>
              {rupees(now)} received on {order.orderId}. {left ? `${rupees(left)} still due.` : "Fully paid."}
            </span>
            <button type="button" className="font-semibold text-orange-700 underline" onClick={() => undo(t.id)}>
              Undo
            </button>
          </div>
        ),
        { duration: 10000 }
      );
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save the payment."));
      setSaving(false);
    }
  };

  const button = "w-full min-h-[44px] px-4 py-2 rounded-lg font-medium disabled:opacity-50";
  return createPortal(
    <div
      role="presentation"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black bg-opacity-50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !amount) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-title"
        className="font-poppins w-full max-w-sm rounded-lg bg-white p-5 shadow-lg space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save(paid);
        }}
      >
        <h2 id="payment-title" className="text-lg font-semibold text-gray-800">Payment received</h2>
        <p className="text-sm text-gray-600">
          {order.orderId}: total {rupees(order.total)}, paid {rupees(order.advance)}, <b>due {rupees(due)}</b>
        </p>
        <label className="block text-sm font-medium text-gray-700">
          Amount received now (₹)
          <input
            ref={box}
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded p-2 text-base focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </label>
        {tooMuch && <p role="alert" className="text-sm text-red-700">That is more than the {rupees(due)} due.</p>}
        <button type="submit" disabled={saving || !(paid > 0) || tooMuch} className={`${button} bg-orange-700 text-white hover:bg-orange-800`}>
          {saving ? "Saving..." : paid > 0 && !tooMuch ? `Save ${rupees(paid)}` : "Save"}
        </button>
        <button type="button" disabled={saving} onClick={() => save(due)} className={`${button} border border-gray-300 text-gray-800 hover:bg-gray-100`}>
          Full amount, {rupees(due)}
        </button>
        <button type="button" onClick={onClose} className={`${button} text-gray-700 underline`}>
          Cancel
        </button>
      </form>
    </div>,
    document.body
  );
};

export default PaymentDialog;
