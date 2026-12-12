import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { inputClass } from "../../../common/components/ModalShell";
import { toDateString } from "../../../common/utils/dateUtils";
import { STATUSES, CLOSED_OLD } from "../utils/filters";
import { statusLabel } from "../utils/statusInfo";
import { confirmJump } from "../utils/orderNumber";

const url = () => `${process.env.REACT_APP_BASE_URL}/api/orders/next-number`;

// The number a new order gets. It is filled in; a shop with a paper slip book
// can type the number of the slip. A lower number is an older order, so its day
// and status are asked too.
export const useOrderNumber = () => {
  const [next, setNext] = useState(null); // null = not known (the server numbers it)
  const [typed, setTyped] = useState(null); // null = left as it is
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("Delivered");
  const [todays, setTodays] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    axios
      .get(url(), { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, signal: controller.signal })
      .then((res) => setNext(Number(res.data?.next) || null))
      .catch(() => {});
    return () => controller.abort();
  }, [round]);

  const value = typed ?? (next === null ? "" : String(next));
  const number = Number(typed);
  const changed = Boolean(typed) && number !== next;
  const older = changed && next !== null && number < next;

  const reset = useCallback(() => {
    setTyped(null);
    setNext(null);
    setDate("");
    setTodays(false);
    setStatus("Delivered");
    setRound((n) => n + 1);
  }, []);

  return {
    next, value, older, date, status, todays, changed, reset,
    setTyped: (text) => setTyped(text.replace(/\D/g, "").slice(0, 7)),
    setDate, setStatus, setTodays,
    // what is wrong, or ""
    problem: () => {
      if (changed && number < 1) return "Please enter the order number.";
      if (older && !todays && !date) return `${number} is an older number. Please choose the day this order was taken.`;
      return "";
    },
    // false when the person says the big jump was a typing mistake
    confirm: () => !changed || confirmJump(next, number),
    // what to send with the order
    fields: () => {
      if (!changed) return {};
      return { orderNumber: number, ...(older && !todays ? { orderDate: date, status } : {}) };
    },
  };
};

const OrderNumberField = ({ order }) => (
  <div>
    <label className="block text-sm font-medium text-gray-700">
      Order number
      <input type="text" inputMode="numeric" value={order.value} placeholder="Automatic"
        // typing replaces the filled-in number instead of adding to it
        onFocus={(e) => e.target.select()} onMouseUp={(e) => e.preventDefault()}
        onChange={(e) => order.setTyped(e.target.value)} className={`${inputClass} mt-1 font-normal`} />
    </label>
    <p className="mt-1 text-xs text-gray-600">Filled in for you. Change it only if your paper slip has a different number.</p>
    {order.older && (
      <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
        <p className="text-sm text-gray-800">
          <b>{Number(order.value)}</b> is an older number (the next new one is {order.next}). When was this order taken?
        </p>
        <label className="flex items-center gap-2 min-h-[44px] text-sm text-gray-800">
          <input type="checkbox" checked={order.todays} onChange={(e) => order.setTodays(e.target.checked)} className="accent-orange-600" />
          It is today&apos;s order
        </label>
        {!order.todays && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm font-medium text-gray-700">
              Order date
              <input type="date" max={toDateString(new Date())} value={order.date} onChange={(e) => order.setDate(e.target.value)} className={`${inputClass} mt-1 font-normal`} />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Status now
              <select value={order.status} onChange={(e) => order.setStatus(e.target.value)} className={`${inputClass} mt-1 font-normal bg-white`}>
                {STATUSES.filter((s) => s !== CLOSED_OLD).map((s) => (
                  <option key={s} value={s}>{statusLabel(s)}</option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
    )}
    {order.changed && !order.older && order.next !== null && (
      <p className="mt-1 text-xs text-gray-800">The orders after this one will be numbered from {Number(order.value) + 1}.</p>
    )}
  </div>
);

export default OrderNumberField;
