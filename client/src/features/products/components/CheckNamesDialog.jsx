import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";

const API = process.env.REACT_APP_BASE_URL;
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

// "Check names": (1) names that can be written the shopping-website way (capitals, "17 x 23") with a
// tick for each, and (2) products that look like the same product, listed so you can open them and
// decide. Nothing changes until you press Apply, and no order is changed.
const CheckNamesDialog = ({ onClose, onDone, onEdit }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [on, setOn] = useState(new Set());
  const [saving, setSaving] = useState(false);

  const load = () => {
    setError("");
    axios
      .get(`${API}/api/products/tidy-names`, { headers: headers() })
      .then((res) => {
        setData(res.data);
        setOn(new Set(res.data.fix.filter((f) => !f.conflict).map((f) => f._id)));
      })
      .catch((err) => setError(getErrorMessage(err, "Could not check the names.")));
  };
  useEffect(load, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const toggle = (id) =>
    setOn((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const apply = async () => {
    if (!on.size || saving) return;
    setSaving(true);
    try {
      const res = await axios.post(`${API}/api/products/tidy-names`, { ids: [...on] }, { headers: headers() });
      toast.success(`Done: ${res.data.renamed} ${res.data.renamed === 1 ? "name" : "names"} written the same way${res.data.skipped ? `, ${res.data.skipped} left as they were` : ""}.`);
      onDone();
      setSaving(false);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the names."));
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-40 z-50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Check names" className="bg-white rounded-lg shadow-lg w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="p-5 pb-3 space-y-3 overflow-y-auto">
          <h2 className="text-lg font-semibold text-gray-800">Check names</h2>
          {error && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-red-700">{error}</p>
              <button type="button" onClick={load} className="px-4 py-2 min-h-[44px] rounded bg-orange-700 text-white">Try again</button>
            </div>
          )}
          {!data && !error && <p className="text-sm text-gray-600">Checking your products...</p>}
          {data && (
            <>
              <section aria-label="Names to write the same way" className="space-y-2">
                <h3 className="font-medium text-gray-800">Names to write the same way</h3>
                <p className="text-sm text-gray-600">
                  Like on shopping websites: each main word starts with a capital (small words like <em>with</em> and <em>of</em> stay small),
                  and a size is written <strong>17 x 23</strong>. <strong>Nothing changes until you press Apply, and no order is changed.</strong>
                </p>
                {data.fix.length === 0 ? (
                  <p className="text-sm rounded-md bg-green-50 border border-green-200 text-green-800 px-3 py-2">All product names are written the same way.</p>
                ) : (
                  <ul aria-label="Names to change" className="divide-y divide-gray-100">
                    {data.fix.map((f) => (
                      <li key={f._id} className="py-2 flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={on.has(f._id)}
                          disabled={Boolean(f.conflict)}
                          onChange={() => toggle(f._id)}
                          aria-label={`Change ${f.name}`}
                          className="mt-1 w-5 h-5 accent-orange-500 shrink-0"
                        />
                        <div className="min-w-0 text-sm">
                          <p className="font-medium text-gray-900 break-words">{f.name} → {f.to}</p>
                          <p className="text-xs text-gray-600">
                            {f.sizes} {f.sizes === 1 ? "size" : "sizes"}.
                            {f.conflict ? ` ${f.conflict} Open it and decide by hand.` : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Products that look the same" className="space-y-2 pt-2 border-t border-gray-100">
                <h3 className="font-medium text-gray-800">Products that look the same</h3>
                <p className="text-sm text-gray-600">
                  These may be one product made twice. Open one to add its sizes to the other, or to archive it. Nothing here changes by itself.
                </p>
                {data.same.length === 0 ? (
                  <p className="text-sm rounded-md bg-green-50 border border-green-200 text-green-800 px-3 py-2">No products look the same.</p>
                ) : (
                  <ul aria-label="Groups of products that look the same" className="space-y-2">
                    {data.same.map((group, i) => (
                      <li key={i} className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <ul className="space-y-1">
                          {group.map((p) => (
                            <li key={p._id} className="flex items-center justify-between gap-2 text-sm">
                              <span className="break-words min-w-0">
                                <strong>{p.name}</strong> <span className="text-gray-600">· {p.sizes} {p.sizes === 1 ? "size" : "sizes"}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => onEdit(p._id)}
                                aria-label={`Open ${p.name}`}
                                className="shrink-0 px-3 py-1.5 min-h-[36px] rounded-lg border border-gray-300 bg-white text-sm hover:bg-stone-100"
                              >
                                Open
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-gray-100">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 min-h-[44px] border rounded hover:bg-gray-100 disabled:opacity-60">
            Close
          </button>
          {data && data.fix.length > 0 && (
            <button
              type="button"
              onClick={apply}
              disabled={!on.size || saving}
              className={`px-4 py-2 min-h-[44px] rounded text-white ${!on.size || saving ? "bg-orange-300 cursor-not-allowed" : "bg-orange-700 hover:bg-orange-800"}`}
            >
              {saving ? "Applying..." : `Apply to ${on.size} ${on.size === 1 ? "name" : "names"}`}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CheckNamesDialog;
