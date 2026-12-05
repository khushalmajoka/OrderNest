import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { getErrorMessage } from "../../../common/utils/api";

const API = process.env.REACT_APP_BASE_URL;
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

// One category: rename it, put it inside another one, or delete it (its products are kept)
const CategoryRow = ({ category, count, tops, subCount, onChanged }) => {
  const [name, setName] = useState(category.name);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const changed = name.trim() !== category.name;

  const save = async () => {
    if (!changed || busy) return;
    setBusy(true);
    try {
      await axios.put(`${API}/api/products/categories/${category._id}`, { name }, { headers: headers() });
      toast.success("Category renamed.");
      await onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not rename the category."));
    } finally {
      setBusy(false);
    }
  };

  // top level, or inside one of the top-level categories (a category with sub-categories stays on top)
  const moveInside = async (e) => {
    const parent = e.target.value || null;
    setBusy(true);
    try {
      await axios.put(`${API}/api/products/categories/${category._id}`, { parent }, { headers: headers() });
      toast.success(parent ? "Category moved inside." : "Category is now a top-level one.");
      await onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not move the category."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await axios.delete(`${API}/api/products/categories/${category._id}`, { headers: headers() });
      toast.success("Category deleted. Its products are kept.");
      await onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not delete the category."));
      setBusy(false);
    }
  };

  return (
    <li className={`py-2 ${category.depth ? "pl-5 border-l-2 border-stone-200 ml-2" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          aria-label={`Name of category ${category.name}`}
          className="flex-1 min-w-[140px] border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
        />
        <span className="text-xs text-gray-500 w-16">{count} {count === 1 ? "product" : "products"}</span>
        {(category.depth > 0 || subCount === 0) && (
          <select
            value={category.parent || ""}
            onChange={moveInside}
            disabled={busy}
            aria-label={`Where category ${category.name} sits`}
            className="border border-gray-300 rounded-lg px-2 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 max-w-[11rem]"
          >
            <option value="">Top level</option>
            {tops.filter((t) => t._id !== category._id).map((t) => (
              <option key={t._id} value={t._id}>Inside {t.name}</option>
            ))}
          </select>
        )}
        {changed && (
          <button type="button" onClick={save} disabled={busy} className="px-3 py-2 min-h-[40px] rounded-lg bg-orange-700 text-white text-sm hover:bg-orange-800 disabled:opacity-60">
            Save
          </button>
        )}
        <button type="button" onClick={() => setAsking(true)} disabled={busy} aria-label={`Delete category ${category.name}`} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60">
          Delete
        </button>
      </div>
      {asking && (
        <div role="alert" className="mt-2 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-gray-800">
          Delete <strong>{category.name}</strong>? {count > 0 ? `Its ${count} ${count === 1 ? "product stays" : "products stay"} in your list. A product with no other category becomes Uncategorized.` : "It has no products."}
          {subCount > 0 && ` Its ${subCount === 1 ? "sub-category becomes a top-level category" : `${subCount} sub-categories become top-level categories`}.`}
          <div className="flex gap-2 mt-2">
            <button type="button" onClick={remove} disabled={busy} className="px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-60">
              Yes, delete
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-100">
              No, keep it
            </button>
          </div>
        </div>
      )}
    </li>
  );
};

// The admin's window to make, rename, move and delete categories.
// categories: in display order, each with "depth" (0 or 1) and "parent"; counts: { categoryId: number of products }
const CategoriesDialog = ({ categories, counts, onClose, onChanged }) => {
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState("");
  const tops = categories.filter((c) => c.depth === 0);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const add = async (e) => {
    e.preventDefault();
    if (!newName.trim() || adding) return;
    setAdding(true);
    try {
      await axios.post(`${API}/api/products/categories`, { name: newName, ...(newParent ? { parent: newParent } : {}) }, { headers: headers() });
      setNewName("");
      toast.success("Category added.");
      await onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not add the category."));
    } finally {
      setAdding(false);
    }
  };

  return createPortal(
    <div
      role="presentation"
      className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-40 z-50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label="Categories" className="bg-white rounded-lg shadow-lg w-full max-w-lg max-h-[92vh] flex flex-col">
        <div className="p-5 pb-3 space-y-3 overflow-y-auto">
          <h2 className="text-lg font-semibold text-gray-800">Categories</h2>
          <p className="text-sm text-gray-600">
            Make your own groups (like Frames or Albums). A group can have groups inside it (like Wooden inside Frames), and a product
            can be in more than one group. Only you (the admin) can do this. Deleting a category never deletes a product.
          </p>
          <form onSubmit={add} className="flex gap-2">
            <input
              type="text"
              value={newName}
              maxLength={60}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New category, e.g. Frames"
              aria-label="New category name"
              className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
            {tops.length > 0 && (
              <select
                value={newParent}
                onChange={(e) => setNewParent(e.target.value)}
                aria-label="Put the new category inside"
                className="border border-gray-300 rounded-lg px-2 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 max-w-[10rem]"
              >
                <option value="">Top level</option>
                {tops.map((t) => (
                  <option key={t._id} value={t._id}>Inside {t.name}</option>
                ))}
              </select>
            )}
            <button type="submit" disabled={!newName.trim() || adding} className="px-4 py-2 min-h-[40px] rounded-lg bg-orange-700 text-white text-sm font-medium hover:bg-orange-800 disabled:bg-orange-300">
              Add
            </button>
          </form>
          {categories.length === 0 ? (
            <p className="text-sm text-gray-500">No categories yet.</p>
          ) : (
            <ul aria-label="Your categories" className="divide-y divide-gray-100">
              {categories.map((c) => (
                <CategoryRow
                  key={c._id}
                  category={c}
                  count={counts[c._id] || 0}
                  tops={tops}
                  subCount={categories.filter((x) => x.parent === c._id).length}
                  onChanged={onChanged}
                />
              ))}
            </ul>
          )}
        </div>
        <div className="flex justify-end p-4 border-t border-gray-100">
          <button type="button" onClick={onClose} className="px-4 py-2 min-h-[44px] border rounded hover:bg-gray-100">
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CategoriesDialog;
