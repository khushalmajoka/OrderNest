import { useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";

const toList = (text) => text.split(/[\s,;]+/).filter(Boolean);

// Settings card (admin): the pincodes the shop delivers to. Products marked "Only my delivery area"
// are shown in the catalog only to a visitor whose pincode starts with one of these.
const DeliveryAreaCard = ({ shop, onSaved }) => {
  const [start, setStart] = useState(() => (shop?.deliveryAreas || []).join(", "));
  const [text, setText] = useState(start);
  const [saving, setSaving] = useState(false);
  const changed = toList(text).join(",") !== toList(start).join(",");

  const save = async () => {
    setSaving(true);
    try {
      const res = await axios.put(
        `${process.env.REACT_APP_BASE_URL}/api/shop/settings/delivery-area`,
        { areas: toList(text) },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      );
      const saved = (res.data.deliveryAreas || []).join(", ");
      setStart(saved);
      setText(saved);
      toast.success("Saved.");
      if (onSaved) onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-md p-4 sm:p-6 w-full">
      <h2 className="text-lg font-semibold text-gray-800 mb-2">Delivery area</h2>
      <p className="text-sm text-gray-600 mb-3">
        Write the pincodes you deliver to, separated by commas. You can write only the first 3 to 5 digits to take in a whole area, for
        example <strong>132</strong>. In the product window you can mark a product "Only my delivery area"; customers outside it will
        not see that product in the catalog. Empty list = no limit.
      </p>
      <label className="block">
        <span className="block text-sm text-gray-700 mb-1">Pincodes</span>
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="132103, 132104, 1320"
          className="w-full border border-stone-300 rounded-lg px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
        />
      </label>
      <button
        type="button"
        onClick={save}
        disabled={!changed || saving}
        className={`mt-3 px-5 py-2 rounded-lg text-white font-medium ${!changed || saving ? "bg-orange-300 cursor-not-allowed" : "bg-orange-700 hover:bg-orange-800"}`}
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
};

export default DeliveryAreaCard;
