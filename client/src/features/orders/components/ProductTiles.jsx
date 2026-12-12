import { useMemo, useState } from "react";
import { Minus, Plus, Search } from "lucide-react";
import { inputClass } from "../../../common/components/ModalShell";
import ProductThumb from "../../products/components/ProductThumb";
import { priceText, productLabel, quantityUnit, sortSizes } from "../../products/utils/productOptions";

const chip = (on) =>
  `px-3 min-h-[44px] rounded-full border text-sm whitespace-nowrap ${on ? "bg-orange-700 border-orange-700 text-white" : "bg-white border-gray-300 text-gray-700 hover:bg-stone-100"}`;
const roundButton = "w-11 h-11 shrink-0 flex items-center justify-center rounded-full border border-gray-300 bg-white hover:bg-stone-100";

// The products step: tap a product (and its size), then - / + for how many.
//   data: { products, categories } or null while loading
//   text / onText: the search box; with nothing picked, this text is the order's product
const ProductTiles = ({ data, failed, sold, lines, onLines, text, onText, showPrice, inputRef, onEnter }) => {
  const [category, setCategory] = useState("");
  const [sizesOf, setSizesOf] = useState(null);

  const categories = data?.categories || [];
  const groups = useMemo(() => {
    const map = new Map();
    for (const p of data?.products || []) {
      const id = p.family || p._id;
      if (!map.has(id)) map.set(id, { id, name: p.name, images: p.images || [], categories: p.categories || [], sizes: [] });
      map.get(id).sizes.push(p);
    }
    const count = (g) => g.sizes.reduce((n, p) => n + (sold[p._id] || 0), 0);
    return [...map.values()]
      .map((g) => ({ ...g, sizes: sortSizes(g.sizes), sold: count(g) }))
      .sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name));
  }, [data, sold]);

  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  // a category also holds the products of its sub-categories
  const inside = category ? [category, ...categories.filter((c) => c.parent === category).map((c) => c._id)] : null;
  const shown = groups.filter((g) => {
    if (inside && !g.categories.some((id) => inside.includes(id))) return false;
    const all = `${g.name} ${g.sizes.map((p) => `${p.sizeLabel || ""} ${p.sku || ""}`).join(" ")}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
  const visible = shown.slice(0, 30);
  const open = visible.find((g) => g.id === sizesOf) || (words.length && visible.length === 1 && visible[0].sizes.length > 1 ? visible[0] : null);
  const used = categories.filter((c) => !c.parent && groups.some((g) => g.categories.includes(c._id) || categories.some((s) => s.parent === c._id && g.categories.includes(s._id))));

  const quantityOf = (id) => lines.find((l) => l.product._id === id);
  const add = (product) => {
    const line = quantityOf(product._id);
    onLines(
      line
        ? lines.map((l) => (l === line ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) } : l))
        : [...lines, { product, quantity: "1", note: "" }]
    );
    onText("");
  };
  const change = (line, patch) => onLines(lines.map((l) => (l === line ? { ...l, ...patch } : l)));
  const step = (line, by) => {
    const next = Math.round(((Number(line.quantity) || 0) + by) * 1000) / 1000;
    if (next <= 0) onLines(lines.filter((l) => l !== line));
    else change(line, { quantity: String(next) });
  };
  const inOrder = (g) => lines.filter((l) => (l.product.family || l.product._id) === g.id).reduce((n, l) => n + (Number(l.quantity) || 0), 0);

  // nothing searched or filtered: the things sold most come first, under their own heading
  const top = !words.length && !category ? visible.filter((g) => g.sold > 0).slice(0, 6) : [];
  const rest = visible.filter((g) => !top.includes(g));
  const sections = (top.length ? [["Most used", top], ["All products", rest]] : [["", visible]]).filter(([, list]) => list.length);

  const tile = (g) => {
            const count = inOrder(g);
            return (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => (g.sizes.length === 1 ? add(g.sizes[0]) : setSizesOf(sizesOf === g.id ? null : g.id))}
                  aria-expanded={g.sizes.length > 1 ? open?.id === g.id : undefined}
                  className={`w-full h-full min-h-[60px] text-left rounded-lg border p-2 flex items-center gap-2 ${count || open?.id === g.id ? "border-orange-600 bg-orange-50" : "border-gray-200 bg-white hover:bg-stone-100"}`}
                >
                  {g.images.length > 0 && <ProductThumb product={g} size="w-10 h-10" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 break-words">{g.name}</span>
                    <span className="block text-xs text-gray-600">
                      {g.sizes.length > 1 ? `${g.sizes.length} sizes` : [g.sizes[0].sizeLabel, showPrice ? priceText(g.sizes[0]) : ""].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  {count > 0 && <span className="min-w-6 h-6 px-1 rounded-full bg-orange-700 text-white text-xs flex items-center justify-center">{count}</span>}
                </button>
              </li>
            );
  };

  return (
    <div className="md:flex md:items-start md:gap-4">
    <div className="space-y-3 md:flex-1 md:min-w-0">
      <div className="relative">
        <Search size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          ref={inputRef}
          type="search"
          aria-label="Search your products"
          placeholder={data && !groups.length ? "Type the product name..." : "Search or type a product..."}
          value={text}
          maxLength={200}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            // empty box, or nothing listed: go on. Else take the first one found
            if (!text.trim() || !visible.length) onEnter();
            else if (visible[0].sizes.length === 1) add(visible[0].sizes[0]);
            else setSizesOf(visible[0].id);
          }}
          className={`${inputClass} pl-10 text-base sm:text-sm`}
        />
      </div>

      {!data && !failed && <p role="status" className="text-sm text-gray-600">Loading your products...</p>}
      {failed && <p role="alert" className="text-sm text-red-800">Your products could not be loaded. You can still type the product name.</p>}

      {used.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Categories">
          <button type="button" aria-pressed={!category} onClick={() => setCategory("")} className={chip(!category)}>All</button>
          {used.map((c) => (
            <button key={c._id} type="button" aria-pressed={category === c._id} onClick={() => setCategory(c._id)} className={chip(category === c._id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      {open && (
        <div role="group" aria-label={`Sizes of ${open.name}`} className="rounded-lg border border-orange-300 bg-orange-50 p-2">
          <p className="text-sm font-medium text-gray-800 mb-2">{open.name}: choose a size</p>
          <div className="flex flex-wrap gap-2">
            {open.sizes.map((p) => (
              <button key={p._id} type="button" onClick={() => add(p)} className={chip(Boolean(quantityOf(p._id)))}>
                {p.sizeLabel || "No size"}
                {showPrice && p.price !== undefined && p.price !== null ? `, ₹${p.price}` : ""}
                {quantityOf(p._id) ? ` × ${quantityOf(p._id).quantity}` : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {sections.map(([title, list]) => (
        <div key={title || "all"}>
          {title && <p className="mb-1 text-xs font-medium text-gray-600">{title}</p>}
          <ul aria-label={title || "Your products"} className="grid grid-cols-2 lg:grid-cols-3 gap-2">
            {list.map(tile)}
          </ul>
        </div>
      ))}
      {shown.length > visible.length && <p className="text-xs text-gray-600">{shown.length - visible.length} more: type to search.</p>}

      {words.length > 0 && data && !visible.length && (
        <p role="status" className="text-sm text-gray-700">
          {lines.length ? "Not in your products. It cannot be added next to listed products; clear the search." : <>Not in your products. <b className="break-all">{text.trim()}</b> will be used as typed.</>}
        </p>
      )}

    </div>
      {/* the order so far: beside the products on a wide screen, pinned under them on a phone */}
      <div className={`mt-3 md:mt-0 md:w-64 md:shrink-0 sticky bottom-0 md:bottom-auto md:top-0 max-h-40 md:max-h-[min(26rem,52vh)] overflow-y-auto md:pr-2 bg-white ${lines.length ? "border-t border-gray-200 pt-2 md:border-0 md:pt-0" : ""}`}>
      {!lines.length && <p className="hidden md:block rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-600">Tap a product to add it to the order.</p>}
      {lines.length > 0 && (
        <ul aria-label="Products in this order" className="space-y-2">
          {lines.map((line) => {
            const label = productLabel(line.product);
            const unit = quantityUnit(line.product.priceUnit);
            const sized = /\d\s*x\s*\d/i.test(line.product.sizeLabel || "");
            return (
              <li key={line.product._id} className="rounded-lg border border-stone-200 bg-stone-50 p-2">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <p className="min-w-0 flex-1 md:basis-full text-sm font-medium text-gray-900 break-words">{label}</p>
                  <button type="button" onClick={() => step(line, -1)} aria-label={`One less ${label}`} className={roundButton}><Minus size={16} /></button>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={line.quantity}
                    onChange={(e) => change(line, { quantity: e.target.value })}
                    aria-label={`Quantity of ${label}`}
                    className="w-14 text-center border border-gray-300 rounded py-2 text-base sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                  <button type="button" onClick={() => step(line, 1)} aria-label={`One more ${label}`} className={roundButton}><Plus size={16} /></button>
                </div>
                {unit && <p className="text-xs text-gray-600">Quantity in {unit}</p>}
                {sized && (
                  <div className="mt-1 flex gap-2">
                    {["Portrait", "Landscape"].map((word) => (
                      <button key={word} type="button" aria-pressed={line.note === word} onClick={() => change(line, { note: line.note === word ? "" : word })} className={chip(line.note === word)}>
                        {word}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </div>
  );
};

export default ProductTiles;
