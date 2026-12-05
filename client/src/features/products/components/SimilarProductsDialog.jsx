import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { getErrorMessage } from "../../../common/utils/api";

const API = process.env.REACT_APP_BASE_URL;
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

// "Find duplicate products": products that look like the same product (for example "Photo Frame" and
// "photo  frames"), listed so you can open them and decide. Nothing changes by itself.
const SimilarProductsDialog = ({ onClose, onEdit }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = () => {
    setError("");
    axios
      .get(`${API}/api/products/similar`, { headers: headers() })
      .then((res) => setData(res.data))
      .catch((err) => setError(getErrorMessage(err, "Could not look for duplicate products.")));
  };
  useEffect(load, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      role="presentation"
      className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-40 z-50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Find duplicate products" className="bg-white rounded-lg shadow-lg w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="p-5 pb-3 space-y-3 overflow-y-auto">
          <h2 className="text-lg font-semibold text-gray-800">Find duplicate products</h2>
          <p className="text-sm text-gray-600">
            Products with names that look like the same product. They may be one product made twice. Open one to add its sizes to the other,
            or to archive it. Nothing here changes by itself.
          </p>
          {error && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-red-700">{error}</p>
              <button type="button" onClick={load} className="px-4 py-2 min-h-[44px] rounded bg-orange-700 text-white">Try again</button>
            </div>
          )}
          {!data && !error && <p className="text-sm text-gray-600">Looking at your products...</p>}
          {data &&
            (data.same.length === 0 ? (
              <p className="text-sm rounded-md bg-green-50 border border-green-200 text-green-800 px-3 py-2">No duplicate products found.</p>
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
            ))}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-gray-100">
          <button type="button" onClick={onClose} className="px-4 py-2 min-h-[44px] border rounded hover:bg-gray-100">
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default SimilarProductsDialog;
