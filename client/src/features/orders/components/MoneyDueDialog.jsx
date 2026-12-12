import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "../../../common/hooks/useBackToClose";
import { dueOf, rupees } from "../utils/money";

// Asked when an order with money still due is marked Delivered.
//   orders: the ones with money due
//   onAnswer("collected" | "notyet" | null): null = leave the status as it was
const MoneyDueDialog = ({ orders, onAnswer }) => {
  const first = useRef(null);
  const due = orders.reduce((sum, o) => sum + dueOf(o), 0);
  const one = orders.length === 1;

  useBackToClose("money-due", () => onAnswer(null));
  useEffect(() => {
    first.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onAnswer(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onAnswer]);

  const button = "w-full min-h-[44px] px-4 py-2 rounded-lg font-medium";
  return createPortal(
    <div
      role="presentation"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black bg-opacity-50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onAnswer(null);
      }}
    >
      <div role="alertdialog" aria-modal="true" aria-labelledby="money-due-title" aria-describedby="money-due-text" className="font-poppins w-full max-w-sm rounded-lg bg-white p-5 shadow-lg space-y-3">
        <h2 id="money-due-title" className="text-lg font-semibold text-gray-800">{rupees(due)} is still due</h2>
        <p id="money-due-text" className="text-sm text-gray-600">
          {one ? `Order ${orders[0].orderId}. ` : `On ${orders.length} of these orders. `}
          Did you collect the money?
        </p>
        <button ref={first} type="button" onClick={() => onAnswer("collected")} className={`${button} bg-orange-700 text-white hover:bg-orange-800`}>
          Yes, collected
        </button>
        <button type="button" onClick={() => onAnswer("notyet")} className={`${button} border border-gray-300 text-gray-800 hover:bg-gray-100`}>
          Not yet, still mark Delivered
        </button>
        <button type="button" onClick={() => onAnswer(null)} className={`${button} text-gray-700 underline`}>
          Cancel
        </button>
      </div>
    </div>,
    document.body
  );
};

export default MoneyDueDialog;
