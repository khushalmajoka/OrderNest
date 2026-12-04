import { useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";
import { writeProductName } from "../../products/utils/productNames";

const EXAMPLES = ["wooden photo frame 17x23", "LED lamp with USB", "HANDMADE GIFT BOX"];

// Settings card (admin): write product names the same way (like a shopping website) when they are saved.
const NamingStyleCard = ({ shop, onSaved }) => {
  const [start, setStart] = useState(shop?.consistentNames !== false);
  const [on, setOn] = useState(start);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await axios.put(`${process.env.REACT_APP_BASE_URL}/api/shop/settings/consistent-names`, { on }, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      toast.success("Saved.");
      setStart(on);
      if (onSaved) onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-md p-4 sm:p-6 w-full">
      <h2 className="text-lg font-semibold text-gray-800 mb-2">Product names</h2>
      <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="w-5 h-5 mt-0.5 accent-orange-500 shrink-0" />
        <span className="text-sm text-gray-800">
          <span className="font-medium">Write product names the same way</span>
          <span className="block text-gray-600">
            When a product is saved, its name is written like on a shopping website: each main word starts with a capital (small words like
            with, of, and stay small), codes like LED or USB stay as they are, and a size is written 17 x 23. Names typed in capitals are
            written normally. Names already saved and old orders do not change.
          </span>
        </span>
      </label>
      <p className="text-xs text-gray-500 mt-3 mb-1">What you type becomes:</p>
      <ul className="text-sm space-y-1" aria-label="Examples">
        {EXAMPLES.map((e) => (
          <li key={e} className="break-words">
            <span className="text-gray-600">{e}</span> <span aria-hidden="true">→</span>{" "}
            <strong className="text-gray-900">{on ? writeProductName(e) : e}</strong>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={save}
        disabled={on === start || saving}
        className={`mt-4 px-5 py-2 rounded-lg text-white font-medium ${on === start || saving ? "bg-orange-300 cursor-not-allowed" : "bg-orange-700 hover:bg-orange-800"}`}
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
};

export default NamingStyleCard;
