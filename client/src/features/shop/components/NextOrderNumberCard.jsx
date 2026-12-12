import { useEffect, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";
import { confirmJump } from "../../orders/utils/orderNumber";

const url = () => `${process.env.REACT_APP_BASE_URL}/api/orders/next-number`;
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

// Owner only: where the order numbering goes on from.
const NextOrderNumberCard = () => {
  const [current, setCurrent] = useState(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [from, setFrom] = useState("");

  const lookFrom = async () => {
    try {
      const res = await axios.put(url().replace("next-number", "missing-numbers"), { from: Number(from) }, { headers: auth() });
      toast.success(`${res.data.count} missing numbers are listed on the Orders page.`);
      setFrom("");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not save the number. Try again."));
    }
  };

  useEffect(() => {
    axios
      .get(url(), { headers: auth() })
      .then((res) => {
        setCurrent(Number(res.data?.next) || null);
        setValue(String(res.data?.next || ""));
      })
      .catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    const next = Number(value);
    if (!next || !confirmJump(current, next)) return;
    setSaving(true);
    try {
      await axios.put(url(), { next }, { headers: auth() });
      setCurrent(next);
      toast.success(`The next order will be number ${next}.`);
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not save the number. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="bg-white p-4 sm:p-5 rounded-xl shadow border border-stone-200">
      <h2 className="text-lg font-semibold text-gray-800">Next order number</h2>
      <p className="text-sm text-gray-600 mt-1 mb-3">
        The number your next new order gets, for example the <b>4600</b> in ORD-20261212-<b>4600</b>-1. Change it to match
        your paper slip book. The app then counts up from there.
      </p>
      <div className="flex gap-2">
        <input type="text" inputMode="numeric" aria-label="Next order number" value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 7))}
          className="w-40 border rounded px-3 min-h-[44px]" />
        <button type="submit" disabled={saving || !value || Number(value) === current}
          className="px-4 min-h-[44px] rounded-md bg-orange-700 text-white hover:bg-orange-800 disabled:opacity-50">
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
      <p className="text-sm text-gray-600 mt-4 mb-2">
        Numbers you skip are listed on the Orders page, so you can add them later. To also look further back, give the first number to check.
      </p>
      <div className="flex gap-2">
        <input type="text" inputMode="numeric" aria-label="Look for missing numbers from" placeholder="e.g. 4492" value={from}
          onChange={(e) => setFrom(e.target.value.replace(/\D/g, "").slice(0, 7))}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          className="w-40 border rounded px-3 min-h-[44px]" />
        <button type="button" onClick={lookFrom} disabled={!Number(from)} className="px-4 min-h-[44px] rounded-md border hover:bg-gray-100 disabled:opacity-50">
          Check from here
        </button>
      </div>
    </form>
  );
};

export default NextOrderNumberCard;
