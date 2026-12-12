import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Pencil } from "lucide-react";
import { inputClass } from "../../../common/components/ModalShell";
import { toDateString } from "../../../common/utils/dateUtils";
import { STATUSES, CLOSED_OLD } from "../utils/filters";
import { statusLabel } from "../utils/statusInfo";
import { confirmJump } from "../utils/orderNumber";

const url = () => `${process.env.REACT_APP_BASE_URL}/api/orders/next-number`;

// The number a new order gets. It is filled in; a shop with a paper slip book
// can type the number of the slip. A lower number is an older order, so its day
// and status are asked too.
// start: a number already chosen (from the list of missing ones)
export const useOrderNumber = (start) => {
  const [next, setNext] = useState(null); // null = not known (the server numbers it)
  const [typed, setTyped] = useState(start ? String(start) : null); // null = left as it is
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("Delivered");
  const [todays, setTodays] = useState(false);
  const [round, setRound] = useState(0);
  const [editing, setEditing] = useState(Boolean(start));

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

  const refresh = useCallback(() => setRound((n) => n + 1), []);

  const reset = useCallback(() => {
    setTyped(null);
    setNext(null);
    setDate("");
    setTodays(false);
    setStatus("Delivered");
    setEditing(false);
    setRound((n) => n + 1);
  }, []);

  return {
    next, value, older, date, status, todays, changed, reset, refresh,
    editing,
    given: Boolean(start),
    // typed by the person, not just filled in from the list
    touched: changed && typed !== String(start),
    change: () => setEditing(true),
    keep: () => {
      setEditing(false);
      setTyped(null);
    },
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

// Shown locked, so nobody changes it by the way
const OrderNumberField = ({ order }) => (
  <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3">
    {!order.editing ? (
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-gray-700">
          Order number
          <span className="block text-2xl font-bold text-gray-900">{order.value || "Automatic"}</span>
        </p>
        <button type="button" onClick={order.change} className="shrink-0 flex items-center gap-1 min-h-[44px] px-3 rounded-md border border-amber-500 bg-white text-sm font-medium text-gray-800 hover:bg-amber-100">
          <Pencil size={15} aria-hidden="true" /> Change
        </button>
      </div>
    ) : (
      <>
        <label className="block text-sm font-medium text-gray-700">
          Order number
          <input type="text" inputMode="numeric" value={order.value} placeholder="Automatic" autoFocus={!order.given}
            // typing replaces the filled-in number instead of adding to it
            onFocus={(e) => e.target.select()} onMouseUp={(e) => e.preventDefault()}
            // Enter here must not create the order by accident
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            onChange={(e) => order.setTyped(e.target.value)} className={`${inputClass} mt-1 text-2xl font-bold bg-white`} />
        </label>
        <p className="mt-1 text-xs text-gray-800">Change it only to match your paper slip. The counting goes on from a higher number.</p>
        <button type="button" onClick={order.keep} className="mt-1 min-h-[44px] text-sm text-orange-800 underline">
          Keep the usual number{order.next ? ` (${order.next})` : ""}
        </button>
      </>
    )}
    {order.older && (
      <div className="mt-2 border-t border-amber-300 pt-2 space-y-2">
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
