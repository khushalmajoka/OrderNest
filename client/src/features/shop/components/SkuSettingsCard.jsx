import { useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";
import { SKU_PLACES, resolveSkuShow } from "../../../common/utils/skuSettings";
import { forgetSkuShow } from "../hooks/useSkuShow";

// Settings card (admin): where the SKU code of a product is shown. Every size of a product
// has a code; it is always shown in the Edit window. These switches only decide the other places.
const SkuSettingsCard = ({ shop, onSaved }) => {
  const [start, setStart] = useState(() => resolveSkuShow(shop));
  const [show, setShow] = useState(start);
  const [saving, setSaving] = useState(false);
  const changed = SKU_PLACES.some(({ key }) => show[key] !== start[key]);

  const save = async () => {
    setSaving(true);
    try {
      await axios.put(`${process.env.REACT_APP_BASE_URL}/api/shop/settings/sku`, show, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      toast.success("Saved.");
      forgetSkuShow();
      setStart(show);
      if (onSaved) onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-md p-4 sm:p-6 w-full">
      <h2 className="text-lg font-semibold text-gray-800 mb-2">SKU codes</h2>
      <p className="text-sm text-gray-600 mb-1">
        Every size of a product has its own SKU code, for example <strong>FRA-8X10</strong> for a Frame of 8 x 10 inch. It is made by
        the app when the size is added. To change a code, open Edit on the product.
      </p>
      <p className="text-xs text-gray-500 mb-3">Choose where the code is shown. An order keeps the code it was made with.</p>
      <div role="group" aria-label="Where to show the SKU" className="space-y-2">
        {SKU_PLACES.map(({ key, label, hint }) => (
          <label key={key} className="flex items-start gap-3 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              checked={show[key]}
              onChange={(e) => setShow((s) => ({ ...s, [key]: e.target.checked }))}
              className="w-5 h-5 mt-0.5 accent-orange-500 shrink-0"
            />
            <span className="text-sm text-gray-800">
              <span className="font-medium">{label}</span>
              <span className="block text-gray-600">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      <button
        type="button"
        onClick={save}
        disabled={!changed || saving}
        className={`mt-4 px-5 py-2 rounded-lg text-white font-medium ${!changed || saving ? "bg-orange-300 cursor-not-allowed" : "bg-orange-700 hover:bg-orange-800"}`}
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
};

export default SkuSettingsCard;
