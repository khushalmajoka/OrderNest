import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { Plus, Trash2 } from "lucide-react";
import ModalShell, { Field, inputClass, mayClose } from "../../../common/components/ModalShell";
import { getErrorMessage } from "../../../common/utils/api";
import { DIM_UNITS, PRICE_UNITS, SIZE_KINDS, WEIGHT_UNITS } from "../utils/productOptions";
import { uploadPicture } from "../utils/pictures";
import PicturesField from "./PicturesField";
import { categoriesOf, orderCategories } from "../utils/categoryTree";
import { findSimilar, isArchived } from "../utils/similarProducts";
import { writeProductName } from "../utils/productNames";
import { keepWord, shopWords, spellingHints } from "../utils/spelling";

const MAX_CATEGORIES = 10; // a product can be in up to this many

const API = process.env.REACT_APP_BASE_URL;
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const num = "w-full border border-gray-300 p-2 rounded focus:outline-none focus:ring-2 focus:ring-orange-400";

let counter = 0;
// an empty size line; "orig" is how it looked before anything was typed
const newRow = () => {
  const row = {
    key: `new${(counter += 1)}`,
    id: null,
    kind: "none",
    weight: "",
    weightUnit: "kg",
    length: "",
    breadth: "",
    height: "",
    dimUnit: "inch",
    text: "",
    price: "",
    priceUnit: "piece",
    sku: "",
    skuOrig: "",
    removed: false,
  };
  return { ...row, orig: snap(row) };
};

// what can be changed in a size line (to know if it was changed)
const snap = (r) => JSON.stringify([r.kind, r.weight, r.weightUnit, r.length, r.breadth, r.height, r.dimUnit, r.text, r.price, r.priceUnit, r.sku]);

const rowFromSize = (p) => {
  const row = {
    key: p._id,
    id: p._id,
    kind: p.size?.kind || "none",
    weight: p.size?.weight ?? "",
    weightUnit: p.size?.weightUnit || "kg",
    length: p.size?.length ?? "",
    breadth: p.size?.breadth ?? "",
    height: p.size?.height ?? "",
    dimUnit: p.size?.dimUnit || "inch",
    text: p.size?.text || "",
    price: p.price ?? "",
    priceUnit: p.priceUnit || "piece",
    sku: p.sku || "",
    skuOrig: p.sku || "",
    removed: false,
  };
  return { ...row, orig: snap(row) };
};

// what is sent to the server for one size line
const sizeBody = (r, canSetPrice) => {
  const size = { kind: r.kind };
  if (r.kind === "weight") Object.assign(size, { weight: r.weight, weightUnit: r.weightUnit });
  if (r.kind === "dimensions") Object.assign(size, { length: r.length, breadth: r.breadth, height: r.height, dimUnit: r.dimUnit });
  if (r.kind === "text") size.text = r.text;
  const body = { size };
  // the SKU is sent only when it was changed
  if (r.id && r.sku !== r.skuOrig) body.sku = r.sku;
  if (canSetPrice) {
    body.price = r.price;
    body.priceUnit = r.priceUnit;
  }
  return body;
};

// Is this SKU free? Asked while typing (after a short pause). Returns { state, message }:
// state is "same" (not changed), "checking", "ok" or "bad".
const useSkuCheck = (row, onState) => {
  const [result, setResult] = useState({ state: "same", message: "" });
  const code = row.sku;
  const id = row.id;
  const changed = Boolean(id) && code.trim().toUpperCase() !== row.skuOrig;
  useEffect(() => {
    if (!changed) {
      setResult({ state: "same", message: "" });
      return undefined;
    }
    setResult({ state: "checking", message: "" });
    let alive = true;
    const timer = setTimeout(() => {
      axios
        .get(`${API}/api/products/sku-check`, { params: { code, id }, headers: headers() })
        .then((res) => {
          if (alive) setResult(res.data.available ? { state: "ok", message: "" } : { state: "bad", message: res.data.message });
        })
        .catch(() => {
          // could not ask: the server checks again when saving
          if (alive) setResult({ state: "ok", message: "" });
        });
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [changed, code, id]);
  useEffect(() => {
    onState(row.key, result.state);
  }, [result.state, row.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return result;
};

// One size of the product: its size, its price and its SKU
const SizeRow = ({ row, index, canSetPrice, canRemove, onChange, onRemove, onSkuState }) => {
  const set = (field) => (e) => onChange({ ...row, [field]: e.target.value });
  const n = index + 1;
  const check = useSkuCheck(row, onSkuState);
  return (
    <li className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-2" aria-label={`Size ${n}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-700">Size {n}</span>
        {canRemove && (
          <button type="button" onClick={onRemove} aria-label={`Remove size ${n}`} className="flex items-center gap-1 px-2 py-1 min-h-[36px] rounded text-sm text-red-700 hover:bg-red-50">
            <Trash2 size={16} /> Remove
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 items-start">
        <select value={row.kind} onChange={set("kind")} className={`${inputClass} sm:w-48`} aria-label={`Size ${n} type`}>
          {SIZE_KINDS.map((k) => (
            <option key={k.value} value={k.value}>{k.label}</option>
          ))}
        </select>

        {row.kind === "weight" && (
          <div className="flex gap-2 flex-1 min-w-[12rem]">
            <input type="number" inputMode="decimal" min="0" step="any" value={row.weight} onChange={set("weight")} placeholder="e.g. 1" aria-label={`Size ${n} weight`} className={num} required />
            <select value={row.weightUnit} onChange={set("weightUnit")} aria-label={`Size ${n} weight unit`} className="border border-gray-300 p-2 rounded">
              {WEIGHT_UNITS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
        )}

        {row.kind === "dimensions" && (
          <div className="flex items-center gap-2 flex-1 min-w-[16rem]">
            <input type="number" inputMode="decimal" min="0" step="any" value={row.length} onChange={set("length")} placeholder="Length" aria-label={`Size ${n} length`} className={num} required />
            <span className="text-gray-500">x</span>
            <input type="number" inputMode="decimal" min="0" step="any" value={row.breadth} onChange={set("breadth")} placeholder="Breadth" aria-label={`Size ${n} breadth`} className={num} required />
            <span className="text-gray-500">x</span>
            <input type="number" inputMode="decimal" min="0" step="any" value={row.height} onChange={set("height")} placeholder="Height" aria-label={`Size ${n} height`} className={num} />
            <select value={row.dimUnit} onChange={set("dimUnit")} aria-label={`Size ${n} unit`} className="border border-gray-300 p-2 rounded">
              {DIM_UNITS.map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </div>
        )}

        {row.kind === "text" && (
          <input type="text" value={row.text} onChange={set("text")} placeholder="e.g. Large" aria-label={`Size ${n} text`} maxLength={60} className={`${inputClass} flex-1 min-w-[12rem]`} required />
        )}
      </div>
      {row.kind === "dimensions" && (
        <p className="text-xs text-gray-500">Height is optional. 10 x 8 is the same size as 8 x 10: it is kept with the smaller number first.</p>
      )}

      <div className="flex flex-wrap gap-2 items-start">
        {canSetPrice && (
          <div className="flex gap-2 w-full sm:w-72">
            <input type="number" inputMode="decimal" min="0" step="any" value={row.price} onChange={set("price")} placeholder="Price ₹" aria-label={`Size ${n} price`} className={num} />
            <select value={row.priceUnit} onChange={set("priceUnit")} aria-label={`Size ${n} price is for`} className="border border-gray-300 p-2 rounded">
              {PRICE_UNITS.map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </div>
        )}
        {row.id ? (
          <div className="flex-1 min-w-[12rem]">
            <input
              type="text"
              value={row.sku}
              onChange={(e) => onChange({ ...row, sku: e.target.value.toUpperCase() })}
              maxLength={40}
              placeholder="SKU"
              aria-label={`Size ${n} SKU`}
              aria-invalid={check.state === "bad"}
              className={`${inputClass} font-mono ${check.state === "bad" ? "border-red-400" : ""}`}
            />
            {check.state === "checking" && <p className="text-xs text-gray-500 mt-1">Checking the SKU...</p>}
            {check.state === "ok" && <p role="status" className="text-xs text-green-700 mt-1">This SKU is available.</p>}
            {check.state === "bad" && <p role="alert" className="text-xs text-red-700 mt-1">{check.message}</p>}
            {check.state === "same" && <p className="text-xs text-gray-500 mt-1">SKU (the code of this size). Old orders keep the code they have.</p>}
          </div>
        ) : (
          <p className="flex-1 min-w-[12rem] text-xs text-gray-500 self-center">The SKU is made when you save. You can change it after.</p>
        )}
      </div>
    </li>
  );
};

// "Add product" / "Edit product" window. A product has a name, categories, pictures and
// notes, and its sizes inside it (each size with its own price). A product without a size
// (a Mug) has one line with "No size" and its price.
//   family: the product being edited (none = a new one); sizes: its size records
//   copyOf: a product to start from ("Make a copy"): its name, categories, notes and sizes with prices are filled in
//     and it is saved as a NEW product (hidden from the catalog, no pictures)
//   canSetPrice: this person may see and set prices; canSetCategory: admin only
//   onSaved(): after a good save;  onPicturesChanged(): a picture was added or removed
const ProductFormModal = ({ family, copyOf = null, sizes = [], canSetPrice, categories = [], canSetCategory = false, consistentNames = true, onClose, onSaved, onPicturesChanged }) => {
  const isNew = !family;
  const start = () =>
    copyOf
      ? {
          name: `${copyOf.name} (copy)`.slice(0, 100),
          categories: categoriesOf(copyOf),
          notes: copyOf.notes || "",
          inCatalog: false,
          onlyHere: Boolean(copyOf.deliveryOnlyHere),
          hidePrice: Boolean(copyOf.hidePrice),
          // the same sizes and prices, as new lines (nothing is shared with the first product)
          rows: copyOf.sizes.filter((s) => s.active !== false).map((s) => {
            const r = { ...rowFromSize(s), key: `new${(counter += 1)}`, id: null, sku: "", skuOrig: "" };
            return { ...r, orig: snap(r) };
          }),
        }
      : {
    name: family?.name || "",
    categories: categoriesOf(family),
    notes: family?.notes || "",
    inCatalog: Boolean(family?.inCatalog),
    onlyHere: Boolean(family?.deliveryOnlyHere),
    hidePrice: Boolean(family?.hidePrice),
    rows: isNew ? [newRow()] : sizes.filter((s) => s.active !== false).map(rowFromSize),
        };
  const [initial] = useState(start);
  const [form, setForm] = useState({ name: initial.name, categories: initial.categories, notes: initial.notes, inCatalog: initial.inCatalog, onlyHere: initial.onlyHere, hidePrice: initial.hidePrice });
  const [rows, setRows] = useState(initial.rows.length ? initial.rows : [newRow()]);
  const [images, setImages] = useState(family?.images || []);
  const [pending, setPending] = useState([]); // pictures of a NEW product, saved with it
  const [saving, setSaving] = useState(false);
  const [skuState, setSkuState] = useState({}); // row key -> "same" | "checking" | "ok" | "bad"
  const onSkuState = (key, state) => setSkuState((m) => (m[key] === state ? m : { ...m, [key]: state }));
  // a copy starts with its name selected, so typing the new name replaces it
  const nameBox = useRef(null);
  useEffect(() => {
    if (copyOf) nameBox.current?.select();
    else if (isNew) nameBox.current?.focus();
  }, [copyOf, isNew]);

  const dirty =
    form.name !== initial.name || form.categories.join() !== initial.categories.join() || form.notes !== initial.notes || form.inCatalog !== initial.inCatalog || form.onlyHere !== initial.onlyHere || form.hidePrice !== initial.hidePrice || pending.length > 0 ||
    rows.length !== initial.rows.length || rows.some((r) => r.removed || snap(r) !== r.orig);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  // the products already in the list: used for the hint under the name (the page works without it)
  const [existing, setExisting] = useState([]);
  useEffect(() => {
    let alive = true;
    axios
      .get(`${API}/api/products?archived=1`, { headers: headers() })
      .then((res) => {
        if (!alive) return;
        const byId = new Map((res.data.families || []).map((f) => [f._id, { ...f, sizes: [] }]));
        (res.data.products || []).forEach((s) => byId.get(s.family)?.sizes.push(s));
        setExisting([...byId.values()]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const hint = useMemo(() => findSimilar(form.name, existing, family?._id || null), [form.name, existing, family]);
  // how the name will be written when saved (capitals, sizes with x)
  const written = useMemo(() => (consistentNames ? writeProductName(form.name) : form.name.trim().replace(/\s+/g, " ")), [form.name, consistentNames]);
  // spelling hints (English word list loaded in the browser the first time; never changes the name by itself)
  const known = useMemo(() => shopWords(existing.filter((f) => f._id !== family?._id).map((f) => f.name)), [existing, family]);
  const [spelling, setSpelling] = useState([]);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      spellingHints(form.name, known)
        .then((hints) => alive && setSpelling(hints))
        .catch(() => {});
    }, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [form.name, known]);
  const replaceWord = (word, suggestion) =>
    setForm((f) => ({ ...f, name: f.name.replace(new RegExp(`\\b${word}\\b`), suggestion) }));
  const orderedCategories = orderCategories(categories);
  // tick order is kept: the first one ticked is the main category
  const toggleCategory = (id) =>
    setForm((f) => ({ ...f, categories: f.categories.includes(id) ? f.categories.filter((x) => x !== id) : [...f.categories, id] }));
  const live = rows.filter((r) => !r.removed);
  const removedCount = rows.filter((r) => r.removed && r.id).length;
  const change = (key, next) => setRows((list) => list.map((r) => (r.key === key ? next : r)));
  const remove = (r) => setRows((list) => (r.id ? list.map((x) => (x.key === r.key ? { ...x, removed: true } : x)) : list.filter((x) => x.key !== r.key)));

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (live.some((r) => r.id && skuState[r.key] === "bad")) return toast.error("A SKU is already used or not allowed. Change it first (it is shown under the box).");
    if (live.some((r) => r.id && skuState[r.key] === "checking")) return toast.error("Please wait: the SKU is being checked.");
    if (live.length === 0) return toast.error("A product needs at least one size. To hide the whole product, use Archive on the Products page.");
    setSaving(true);
    const work = rows.map((r) => ({ ...r }));
    try {
      if (isNew) {
        const res = await axios.post(
          `${API}/api/products/families`,
          { name: form.name, notes: form.notes, inCatalog: form.inCatalog, ...(canSetCategory ? { categories: form.categories } : {}), sizes: live.map((r) => sizeBody(r, canSetPrice)) },
          { headers: headers() }
        );
        if (form.onlyHere || form.hidePrice) {
          try {
            await axios.put(`${API}/api/products/families/${res.data.family._id}`, { ...(form.onlyHere ? { deliveryOnlyHere: true } : {}), ...(form.hidePrice ? { hidePrice: true } : {}) }, { headers: headers() });
          } catch {
            toast.error("The product was added, but \"Only my delivery area\" or \"Hide price\" could not be saved. Open Edit on the product to set it again.");
          }
        }
        let lost = 0;
        for (const picture of pending) {
          try {
            await uploadPicture(res.data.family._id, picture);
          } catch {
            lost += 1;
          }
        }
        toast.success("Product added.");
        if (lost) toast.error(`${lost} ${lost === 1 ? "picture" : "pictures"} could not be saved. Open Edit on the product to add ${lost === 1 ? "it" : "them"} again.`);
        onSaved();
        return;
      }
      // the name, notes and category of the product first, then each size line
      await axios.put(
        `${API}/api/products/families/${family._id}`,
        {
          name: form.name,
          notes: form.notes,
          ...(form.inCatalog !== initial.inCatalog ? { inCatalog: form.inCatalog } : {}),
          ...(form.onlyHere !== initial.onlyHere ? { deliveryOnlyHere: form.onlyHere } : {}),
          ...(form.hidePrice !== initial.hidePrice ? { hidePrice: form.hidePrice } : {}),
          ...(canSetCategory ? { categories: form.categories } : {}),
        },
        { headers: headers() }
      );
      for (const r of work) {
        if (r.removed && r.id) {
          await axios.put(`${API}/api/products/${r.id}`, { active: false }, { headers: headers() });
          r.id = null; // done: it is archived
          r.gone = true;
        } else if (r.removed) {
          continue;
        } else if (r.id && snap(r) !== r.orig) {
          await axios.put(`${API}/api/products/${r.id}`, sizeBody(r, canSetPrice), { headers: headers() });
          r.sku = r.sku.trim().toUpperCase();
          r.skuOrig = r.sku;
          r.orig = snap(r);
        } else if (!r.id) {
          const res = await axios.post(`${API}/api/products`, { family: family._id, ...sizeBody(r, canSetPrice) }, { headers: headers() });
          r.id = res.data.product._id;
          r.orig = snap(r);
        }
      }
      toast.success("Product saved.");
      onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save the product."));
      // keep what was saved so far, so a second try does not repeat it
      setRows(work.filter((r) => !r.gone));
      onPicturesChanged?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell wide title={copyOf ? "Make a copy" : isNew ? "Add product" : "Edit product"} dirty={dirty} onClose={onClose} onSubmit={submit}>
      {copyOf && (
        <p className="text-sm rounded-lg bg-stone-50 border border-stone-200 text-gray-700 px-3 py-2">
          A copy of <strong>{copyOf.name}</strong>: the sizes, prices and notes are filled in. Change what you need, then press Add product.
          It is saved as a new product, and it is hidden from the catalog until you tick Show in catalog. Pictures are not copied: add the new ones below.
        </p>
      )}
      <Field label="Product name" hint="(one name for all its sizes, like Frame)">
        <input type="text" value={form.name} onChange={set("name")} placeholder="e.g. Frame" required maxLength={100} className={inputClass} ref={nameBox} />
      </Field>
      {form.name.trim() && written !== form.name.trim().replace(/\s+/g, " ") && (
        <p className="text-xs text-gray-600" role="note">
          It will be saved as <strong>{written}</strong> (capitals and sizes are written the same way for every product).
        </p>
      )}
      {spelling.length > 0 && (
        <div role="status" aria-label="Spelling" className="text-sm rounded-lg bg-sky-50 border border-sky-200 text-sky-950 px-3 py-2 space-y-1">
          {spelling.map(({ word, suggestion }) => (
            <p key={word} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Is <strong>{word}</strong> spelt right? Did you mean <strong>{suggestion}</strong>?
              </span>
              <button type="button" onClick={() => replaceWord(word, suggestion)} className="px-2 py-1 min-h-[32px] rounded border border-sky-300 bg-white text-sm hover:bg-sky-100">
                Use {suggestion}
              </button>
              <button
                type="button"
                onClick={() => {
                  keepWord(word);
                  setSpelling((list) => list.filter((h) => h.word !== word));
                }}
                className="px-2 py-1 min-h-[32px] rounded border border-sky-300 bg-white text-sm hover:bg-sky-100"
              >
                Keep as it is
              </button>
            </p>
          ))}
        </div>
      )}
      {hint.same && (
        <p role="alert" className="text-sm rounded-lg bg-red-50 border border-red-200 text-red-900 px-3 py-2">
          A product named <strong>{hint.same.name}</strong> already exists{isArchived(hint.same) ? " (archived: restore it from the Products page)" : ""}.
          Open it and add a size instead of making it twice.
        </p>
      )}
      {!hint.same && hint.similar.length > 0 && !(copyOf && form.name === initial.name) && (
        <div role="status" className="text-sm rounded-lg bg-amber-50 border border-amber-200 text-amber-950 px-3 py-2">
          Already in your list, with a similar name: {hint.similar.map((f, i) => (
            <span key={f._id}>
              {i > 0 && ", "}
              <strong>{f.name}</strong>{isArchived(f) ? " (archived)" : ""}
            </span>
          ))}. Check that you are not adding the same product twice.
        </div>
      )}

      {canSetCategory && (
        <div role="group" aria-label="Categories">
          <span className="block text-sm font-medium text-gray-700 mb-1">
            Categories<span className="font-normal text-gray-500"> (optional, tick every one that fits)</span>
          </span>
          {orderedCategories.length === 0 ? (
            <p className="text-sm text-gray-500">No categories yet. Make them with the Categories button on the Products page.</p>
          ) : (
            <div className="border border-gray-300 rounded max-h-60 overflow-y-auto divide-y divide-gray-100">
              {orderedCategories.map((c) => {
                const on = form.categories.includes(c._id);
                return (
                  <label key={c._id} className={`flex items-center gap-3 min-h-[40px] pr-3 ${c.depth ? "pl-9" : "pl-3"}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && form.categories.length >= MAX_CATEGORIES}
                      onChange={() => toggleCategory(c._id)}
                      className="w-5 h-5 accent-orange-500 shrink-0"
                    />
                    <span className="text-sm text-gray-800">{c.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div role="group" aria-label="Pictures">
        <span className="block text-sm font-medium text-gray-700 mb-1">
          Pictures<span className="font-normal text-gray-500"> (optional, of the whole product)</span>
        </span>
        <PicturesField productId={family?._id || null} images={images} onImages={setImages} pending={pending} onPending={setPending} onChanged={onPicturesChanged} />
      </div>

      <Field label="Notes" hint="(optional, e.g. price changes with the design)">
        <textarea value={form.notes} onChange={set("notes")} rows={3} maxLength={300} className={inputClass} />
      </Field>

      <label className="grid grid-cols-[auto_1fr] items-start content-center gap-x-3 min-h-[44px]">
        <input
          type="checkbox"
          checked={form.inCatalog}
          onChange={(e) => setForm((f) => ({ ...f, inCatalog: e.target.checked }))}
          className="row-span-2 w-5 h-5 mt-0.5 accent-orange-500 shrink-0"
        />
        <span className="text-sm font-medium text-gray-800">Show in catalog</span>
        <span className="text-sm text-gray-600">Customers with your catalog link see this product, its pictures, sizes and notes.</span>
      </label>

      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">Delivery</span>
        <select
          value={form.onlyHere ? "here" : "all"}
          onChange={(e) => setForm((f) => ({ ...f, onlyHere: e.target.value === "here" }))}
          className={inputClass}
        >
          <option value="all">Delivers everywhere</option>
          <option value="here">Only my delivery area</option>
        </select>
        <span className="block text-xs text-gray-600 mt-1">Set your area in Settings. Customers outside it do not see "only my area" products in the catalog.</span>
      </label>

      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">Price in catalog</span>
        <select
          value={form.hidePrice ? "hide" : "show"}
          onChange={(e) => setForm((f) => ({ ...f, hidePrice: e.target.value === "hide" }))}
          className={inputClass}
        >
          <option value="show">Show the price</option>
          <option value="hide">Hide the price (customer taps "Enquire now")</option>
        </select>
        <span className="block text-xs text-gray-600 mt-1">Only matters when "Show prices" is on in Share catalog. If that is off, no price is shown for any product.</span>
      </label>

      <div role="group" aria-label="Sizes">
        <span className="block text-sm font-medium text-gray-700 mb-1">
          Sizes<span className="font-normal text-gray-500"> (each size has its own price; a product with no size, like a Mug, keeps one line with No size)</span>
        </span>
        <ul className="space-y-2">
          {live.map((r) => (
            <SizeRow
              key={r.key}
              row={r}
              index={live.indexOf(r)}
              canSetPrice={canSetPrice}
              canRemove={live.length > 1}
              onChange={(next) => change(r.key, next)}
              onRemove={() => remove(r)}
              onSkuState={onSkuState}
            />
          ))}
        </ul>
        {removedCount > 0 && <p className="text-xs text-gray-600 mt-1">{removedCount} {removedCount === 1 ? "size" : "sizes"} will be archived when you save. Old orders are not changed.</p>}
        <button
          type="button"
          onClick={() => setRows((list) => [...list, newRow()])}
          className="mt-2 flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-lg border border-stone-300 text-stone-800 text-sm font-medium hover:bg-stone-100"
        >
          <Plus size={18} /> Add another size
        </button>
      </div>

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={() => mayClose(dirty) && onClose()} className="flex-1 px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="flex-1 px-4 py-2 rounded-lg bg-orange-700 text-white font-medium hover:bg-orange-800 disabled:opacity-60">
          {saving ? "Saving..." : isNew ? "Add product" : "Save"}
        </button>
      </div>
    </ModalShell>
  );
};

export default ProductFormModal;
