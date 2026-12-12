import { useEffect, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";
import { cleanName, nameProblem, isOwnNameAnswer, confirmOwnName } from "../../../common/utils/customerName";
import { dueOf } from "../utils/money";

// An order's saved values as the boxes show them (numbers as text, so an
// emptied box stays empty instead of turning into 0)
export const toEditForm = (order) => ({
  customerName: order?.customerName || "",
  item: order?.item || "",
  phone: order?.phone || "",
  address: order?.address || "",
  notes: order?.notes || "",
  total: String(order?.total ?? ""),
  advance: String(order?.advance ?? ""),
  orderExecutive: order?.orderExecutive || "",
  status: order?.status || "Order Received",
  expectedDeliveryDate: order?.expectedDeliveryDate ? String(order.expectedDeliveryDate).slice(0, 10) : "",
});

// Editing an order right in its row (or card). Only one order is edited at a
// time. Nothing is saved until the tick is pressed; tapping elsewhere never
// throws the changes away.
//   orders: the orders on screen
//   canSeeAmounts: false = the order keeps the amounts it has
//   onSaved(order): called with the saved order
//   askMoney(orders): "Did you collect it?" when Delivered is chosen with money due
export const useInlineEdit = ({ orders, canSeeAmounts, onSaved, askMoney }) => {
  const [editing, setEditing] = useState(null); // { id, form }
  const [saving, setSaving] = useState(false);

  const original = editing ? orders.find((order) => order._id === editing.id) : null;
  const dirty = Boolean(
    editing && original && JSON.stringify(editing.form) !== JSON.stringify(toEditForm(original))
  );

  // The order left the screen (another page, deleted): nothing to edit any more
  useEffect(() => {
    if (editing && !original) setEditing(null);
  }, [editing, original]);

  const start = (order) => {
    if (editing && editing.id === order._id) return;
    if (editing && dirty) {
      toast("Save or cancel the order you are editing first.");
      return;
    }
    // A double click also selects a word; do not leave that highlighted
    window.getSelection?.()?.removeAllRanges?.();
    setEditing({ id: order._id, form: toEditForm(order) });
  };

  const cancel = () => setEditing(null);

  const set = (key, value) =>
    setEditing((current) => (current ? { ...current, form: { ...current.form, [key]: value } } : current));

  const save = async () => {
    if (!editing || !original || saving || !dirty) return;
    const f = editing.form;

    // The same checks the old Edit window made, before asking the server
    if (!f.item.trim()) return toast.error("Please enter the product.");
    // The name may be empty (not known), but not a placeholder like "N". An old
    // name that is left alone is not checked, so old orders can still be saved.
    if (cleanName(f.customerName) !== cleanName(original.customerName)) {
      const badName = nameProblem(f.customerName);
      if (badName) return toast.error(badName);
    }
    if (!f.orderExecutive) return toast.error("Please choose the order executive.");
    if (canSeeAmounts && f.total === "") return toast.error("Please enter the total amount.");
    const phone = f.phone.trim();
    // An old phone that is left alone is not checked, so old orders can still be saved
    if (phone && phone !== (original.phone || "") && !/^[6-9]\d{9}$/.test(phone)) {
      return toast.error("Please enter a valid 10-digit mobile number.");
    }

    let form = f;
    if (askMoney && canSeeAmounts && f.status === "Delivered" && original.status !== "Delivered" && dueOf(f) > 0) {
      const answer = await askMoney([{ ...f, orderId: original.orderId }]);
      if (!answer) return undefined; // still being edited, nothing saved
      if (answer === "collected") form = { ...f, advance: f.total };
    }

    const { total, advance, ...withoutMoney } = form;
    setSaving(true);
    try {
      const send = (extra = {}) => axios.put(
        `${process.env.REACT_APP_BASE_URL}/api/orders/${original._id}`,
        { ...(canSeeAmounts ? form : withoutMoney), ...extra },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      );
      let res;
      try {
        res = await send();
      } catch (error) {
        // the name is the owner's or a staff member's: ask, then save it if the person says yes
        if (!isOwnNameAnswer(error) || !confirmOwnName(error)) throw error;
        res = await send({ confirmOwnName: true });
      }
      setEditing(null);
      toast.success("Order updated successfully!");
      onSaved(res.data.order);
    } catch (error) {
      console.error("Order updation failed:", error);
      if (!isOwnNameAnswer(error)) toast.error(getErrorMessage(error, "Failed to update order. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return { editing, dirty, saving, start, cancel, set, save };
};
