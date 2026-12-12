// src/components/CreateOrderModal.jsx
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { isValid } from "date-fns";
import { fromDateString, toDateString } from "../utils/dateUtils";
import { getErrorMessage } from "../utils/api";
import { cleanPhone } from "../utils/phone";
import { nameProblem, isOwnNameAnswer, confirmOwnName } from "../utils/customerName";
import ModalShell, { Field, inputClass, mayClose } from "./ModalShell";
import SavedLabel from "./SavedLabel";
import ExecutivePicker from "./ExecutivePicker";
import OrderNumberField, { useOrderNumber } from "../../features/orders/components/OrderNumberField";
import LinesEditor from "../../features/products/components/LinesEditor";
import { helperCheer, helperTip } from "../../features/helper/signals";
import { linesTotal, productLabel } from "../../features/products/utils/productOptions";

const EMPTY_ORDER = {
  item: "",
  customerName: "",
  phone: "",
  address: "",
  total: "",
  advance: "",
  orderExecutive: "",
  status: "Order Received",
  expectedDeliveryDate: "",
  notes: "",
};

// `defaultExecutive`: the logged-in person's name, chosen in "Order executive"
// to save a tap (it can be changed)
const CreateOrderModal = ({ shopId, onClose, onOrderCreated, defaultExecutive = "", canSeePrices = true, canManageProducts = false, orderNumber }) => {
  const [initial, setInitial] = useState(EMPTY_ORDER);
  const [formData, setFormData] = useState(EMPTY_ORDER);
  const [loading, setLoading] = useState(false);
  // The products picked from the shop's list (optional): [{ product, quantity }]
  const [lines, setLines] = useState([]);
  const number = useOrderNumber(orderNumber);
  // What is typed in the product box. With no product picked, this text is the
  // order's product (a shop need not keep a product list to take orders)
  const [typed, setTyped] = useState("");
  // The total we filled in ourselves (sum of price x quantity). It follows the
  // products only until the person types their own total.
  const autoTotal = useRef("");
  // After a good save the button shows a tick for a moment, then the window closes
  const [done, setDone] = useState(false);
  const closeTimer = useRef(null);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const showDoneThenClose = () => {
    setDone(true);
    closeTimer.current = setTimeout(onClose, 700);
  };

  // Anything typed yet? Then tapping outside or Escape will not close the window
  const dirty = number.touched || JSON.stringify(formData) !== JSON.stringify(initial) || lines.length > 0 || typed.trim() !== "";

  const handleChange = (e) => {
    const { name, value } = e.target;

    if (name === "phone") {
      setFormData((prev) => ({ ...prev, phone: cleanPhone(value) }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const changeLines = (next) => {
    setLines(next);
    if (!next.length) return; // the Product text stays as it was, to be edited by hand
    setFormData((prev) => {
      const item = next.map((l) => productLabel(l.product)).join(", ").slice(0, 200);
      let total = prev.total;
      if (canSeePrices) {
        const sum = linesTotal(next);
        // only while the total is empty or still the one we filled in
        if (sum !== "" && (prev.total === "" || prev.total === autoTotal.current)) {
          autoTotal.current = sum;
          total = sum;
        }
      }
      return { ...prev, item, total };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading || done) return;

    // The name may be empty, but not a placeholder like "N" or "NA"
    const badName = nameProblem(formData.customerName);
    if (badName) return toast.error(badName);
    // a problem with the product box: say it, and let the helper bird point there
    const productBox = e.target.querySelector('input[type="search"]');
    const aboutProduct = (message) => {
      helperTip(productBox, message);
      return toast.error(message);
    };
    if (!lines.length && !typed.trim()) return aboutProduct("Please type the product name, or choose it from your products.");
    // typed in the "add another" box but not picked: say so, never drop it silently
    if (lines.length && typed.trim()) return aboutProduct(`"${typed.trim()}" is not added yet. Pick it from the list, or clear that box.`);
    if (lines.some((l) => !(Number(l.quantity) > 0))) return toast.error("Please enter the quantity (more than 0) for each product.");

    if (number.problem()) return toast.error(number.problem());
    if (!number.confirm()) return undefined;

    setLoading(true);

    const token = localStorage.getItem("token");

    const send = (extra = {}) => axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/orders/create`,
        {
          ...extra,
          ...formData,
          ...number.fields(),
          item: lines.length ? formData.item : typed.trim(),
          ...(lines.length
            ? {
                lines: lines.map((l) => ({
                  product: l.product._id,
                  quantity: Number(l.quantity),
                  ...(l.note && l.note.trim() ? { note: l.note.trim() } : {}),
                  ...(canSeePrices && l.product.price !== undefined && l.product.price !== null ? { unitPrice: l.product.price } : {}),
                })),
              }
            : {}),
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

    try {
      let res;
      try {
        res = await send();
      } catch (error) {
        // the name is the owner's or a staff member's: ask, then save it if the person says yes
        if (!isOwnNameAnswer(error) || !confirmOwnName(error)) throw error;
        res = await send({ confirmOwnName: true });
      }

      toast.success("Order created successfully!");
      helperCheer();
      onOrderCreated(res.data.order);
      showDoneThenClose();
    } catch (error) {
      console.error("Order creation failed:", error);
      if (!isOwnNameAnswer(error)) toast.error(getErrorMessage(error, "Failed to create order. Try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Create New Order"
      // once saved there is nothing left to lose
      dirty={dirty && !done}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <OrderNumberField order={number} />

      <p className="text-sm font-medium text-gray-800">Product <span className="font-normal text-gray-500">(choose from your products, or just type it)</span></p>
      <LinesEditor
        lines={lines}
        onChange={changeLines}
        onType={setTyped}
        showPrice={canSeePrices}
        canCreate={canManageProducts}
        canSetPrice={canManageProducts && canSeePrices}
      />

      {lines.length > 0 && canSeePrices && (
        <p className="text-xs text-gray-500">Total = price x quantity of each product. You can change the total.</p>
      )}

      <Field label="Customer name" hint="(leave empty if not known)">
        <input
          type="text"
          name="customerName"
          placeholder="e.g. Asha Verma"
          value={formData.customerName}
          onChange={handleChange}
          maxLength={100}
          className={inputClass}
        />
      </Field>

      <Field label="WhatsApp / Phone" hint="(10 digits)">
        <input
          type="tel"
          inputMode="numeric"
          name="phone"
          placeholder="e.g. 9876543210"
          value={formData.phone}
          onChange={handleChange}
          pattern="[6-9]{1}[0-9]{9}"
          title="Enter a valid 10-digit Mobile Number"
          required
          className={inputClass}
        />
      </Field>

      <Field label="Delivery address" hint="(optional)">
        <textarea
          name="address"
          value={formData.address}
          onChange={handleChange}
          rows={2}
          maxLength={500}
          className={inputClass}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Total amount (₹)">
          <input
            type="number"
            inputMode="decimal"
            name="total"
            min={0}
            value={formData.total}
            onChange={handleChange}
            required
            className={inputClass}
          />
        </Field>

        <Field label="Advance paid (₹)">
          <input
            type="number"
            inputMode="decimal"
            name="advance"
            min={0}
            value={formData.advance}
            onChange={handleChange}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Notes" hint="(optional, only your shop sees them)">
        <textarea name="notes" value={formData.notes} onChange={handleChange} rows={2} maxLength={500} className={inputClass} />
      </Field>

      <div>
        <span className="block text-sm font-medium text-gray-700 mb-1">Order executive</span>
        <ExecutivePicker
          shopId={shopId}
          value={formData.orderExecutive}
          preferred={defaultExecutive}
          onDefault={(name) => {
            // the automatic first choice is not "something typed"
            setInitial((prev) => ({ ...prev, orderExecutive: name }));
            setFormData((prev) => ({ ...prev, orderExecutive: name }));
          }}
          onChange={(name) => setFormData((prev) => ({ ...prev, orderExecutive: name }))}
        />
      </div>

      <DatePicker
        label="Expected delivery date"
        value={fromDateString(formData.expectedDeliveryDate)}
        onChange={(date) => {
          // Cleared: remove the date. A half-typed date is ignored (an
          // Invalid Date would throw).
          if (date === null) {
            setFormData((prev) => ({ ...prev, expectedDeliveryDate: "" }));
          } else if (isValid(date)) {
            setFormData((prev) => ({
              ...prev,
              expectedDeliveryDate: toDateString(date),
            }));
          }
        }}
        disablePast
        slotProps={{
          field: { clearable: true },
          textField: {
            fullWidth: true,
            size: "small",
            name: "expectedDeliveryDate",
            // same font as the other boxes
            sx: { "& .MuiInputBase-root, & .MuiInputLabel-root": { fontFamily: "inherit" } },
          },
        }}
      />

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={() => mayClose(dirty && !done) && onClose()}
          className="px-4 py-2 border rounded hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading || done}
          className={`px-4 py-2 rounded text-white transition ${
            done
              ? "bg-green-700"
              : loading
              ? "bg-orange-300 cursor-not-allowed"
              : "bg-orange-700 hover:bg-orange-800"
          }`}
        >
          {loading ? "Creating..." : done ? <SavedLabel>Created</SavedLabel> : "Create"}
        </button>
      </div>
    </ModalShell>
  );
};

export default CreateOrderModal;
