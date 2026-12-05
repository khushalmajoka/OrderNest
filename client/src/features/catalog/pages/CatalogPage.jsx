import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Heart, Image as ImageIcon, MessageCircle, Phone, Search, X } from "lucide-react";
import LoadingScreen from "../../../common/components/LoadingScreen";
import { getShopLogo } from "../../../common/utils/utils";
import { whatsappLink, whatsappNumber } from "../../../common/utils/whatsapp";
import { sortSizes } from "../../products/utils/productOptions";
import { categoriesOf, orderCategories } from "../../products/utils/categoryTree";
import SiteFooter from "../../info/components/SiteFooter";

// The customer catalog (no login). It only ever gets what the server sends for
// this secret link: shop name, logo, phone and the products ticked for it.
// Plain fetch on purpose: nothing about any shop login is sent.
const API = process.env.REACT_APP_BASE_URL;
const imageUrl = (token, id, size) => `${API}/api/catalog/${token}/images/${id}?size=${size}`;

const priceText = (s) =>
  s.price === undefined ? "" : `₹${Number(s.price).toLocaleString("en-IN")}${s.priceUnit && s.priceUnit !== "piece" ? ` per ${s.priceUnit}` : ""}`;

// favourites are kept on the customer's own phone
const favKey = (token) => `catalogFavourites:${token}`;
const readFavourites = (token) => {
  try {
    const list = JSON.parse(localStorage.getItem(favKey(token)));
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
};

// who is looking: a random id and what the visitor typed, kept on the visitor's own phone
const visitorKey = (token) => `catalogVisitor:${token}`;
const readVisitor = (token) => {
  try {
    const saved = JSON.parse(localStorage.getItem(visitorKey(token)));
    if (saved && typeof saved.id === "string") return saved;
  } catch {
    /* no saved visitor */
  }
  const id = (window.crypto?.randomUUID?.() || `v-${Date.now()}-${Array.from(window.crypto?.getRandomValues?.(new Uint8Array(6)) || [], (b) => b.toString(16)).join("")}`).slice(0, 64);
  return { id, name: "", phone: "", pincode: "", answered: false };
};
const saveVisitor = (token, visitor) => {
  try {
    localStorage.setItem(visitorKey(token), JSON.stringify(visitor));
  } catch {
    /* private window: kept until the page is closed */
  }
};
// tell the shop; never stops the visitor if it fails
const sendVisit = (token, visitor, extra) =>
  fetch(`${API}/api/catalog/${encodeURIComponent(token)}/visit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitorId: visitor.id, ...extra }),
    keepalive: true,
  });

const contact = (v) => ({ name: v.name, phone: v.phone, pincode: v.pincode });

const message = (shopName, names, visitor) => {
  const who = [visitor?.name && `My name is ${visitor.name}.`, visitor?.phone && `My number is ${visitor.phone}.`].filter(Boolean).join(" ");
  const base = names.length
    ? `Hello ${shopName}, I saw your catalog and I am interested in:\n${names.map((n) => `• ${n}`).join("\n")}\nPlease tell me more.`
    : `Hello ${shopName}, I saw your catalog and I have a question.`;
  return who ? `${base}\n${who}` : base;
};

// A customer asks for the price of one product
const enquiry = (shopName, productName, visitor) => {
  const who = [visitor?.name && `My name is ${visitor.name}.`, visitor?.phone && `My number is ${visitor.phone}.`].filter(Boolean).join(" ");
  const base = `Hello ${shopName}, I saw your catalog. What is the price of ${productName}?`;
  return who ? `${base}\n${who}` : base;
};

// What the shop asked for at the top of the catalog: name, phone, pincode (each "optional" or "required")
const VisitorCard = ({ ask, visitor, onSave, onSkip, canSkip, shopName }) => {
  const [form, setForm] = useState({ name: visitor.name, phone: visitor.phone, pincode: visitor.pincode });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fields = [
    { key: "name", label: "Your name", type: "text", mode: "text", auto: "name", max: 100 },
    { key: "phone", label: "Phone number", type: "tel", mode: "numeric", auto: "tel", max: 15 },
    { key: "pincode", label: "Pincode (6 digits)", type: "text", mode: "numeric", auto: "postal-code", max: 6 },
  ].filter((f) => ask[f.key] && ask[f.key] !== "off");

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const clean = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      pincode: form.pincode.trim(),
    };
    for (const f of fields) {
      if (ask[f.key] === "required" && !clean[f.key]) return setError(`Please fill in: ${f.label.toLowerCase()}.`);
    }
    if (clean.phone && clean.phone.replace(/\D/g, "").length < 10) return setError("Please type a 10-digit phone number.");
    if (clean.pincode && !/^[1-9]\d{5}$/.test(clean.pincode)) return setError("A pincode has 6 digits.");
    setError("");
    setSaving(true);
    try {
      const res = await onSave(clean);
      if (res) setError(res);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-xl border border-stone-200 shadow-sm p-4 space-y-3 max-w-lg mx-auto" aria-label="About you">
      <h2 className="font-semibold text-stone-900">Welcome to {shopName}</h2>
      <p className="text-sm text-stone-600">Please tell the shop a little about you.</p>
      {fields.map((f) => (
        <label key={f.key} className="block">
          <span className="block text-sm text-stone-700 mb-1">
            {f.label}
            {ask[f.key] === "optional" && <span className="text-stone-500"> (optional)</span>}
          </span>
          <input
            type={f.type}
            inputMode={f.mode}
            autoComplete={f.auto}
            maxLength={f.max}
            value={form[f.key]}
            onChange={(e) => setForm({ ...form, [f.key]: f.key === "name" ? e.target.value : e.target.value.replace(/[^\d+\s-]/g, "") })}
            className="w-full border border-stone-300 rounded-lg px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </label>
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="flex-1 px-4 py-2.5 min-h-[44px] rounded-lg bg-orange-700 text-white font-medium disabled:opacity-60">
          {saving ? "Saving..." : "Continue"}
        </button>
        {canSkip && (
          <button type="button" onClick={onSkip} className="px-4 py-2.5 min-h-[44px] rounded-lg border border-stone-300 text-stone-800">
            Skip
          </button>
        )}
      </div>
    </form>
  );
};

const Viewer = ({ token, product, onClose }) => {
  const [at, setAt] = useState(0);
  const count = product.images.length;
  const go = (step) => setAt((i) => (i + step + count) % count);

  useEffect(() => {
    const previous = document.body.style.overflow;
    const returnTo = document.activeElement;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      returnTo?.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setAt((i) => (i + 1) % count);
      if (e.key === "ArrowLeft") setAt((i) => (i - 1 + count) % count);
      if (e.key === "Tab") {
        // Tab stays inside the window
        const items = [...document.querySelectorAll("[data-viewer] button")];
        const next = (items.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        e.preventDefault();
        items[next]?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [count, onClose]);

  const round = "flex items-center justify-center w-12 h-12 rounded-full bg-black/60 text-white hover:bg-black/80";
  return (
    <div data-viewer role="dialog" aria-modal="true" aria-label={`Pictures of ${product.name}`} className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 text-white">
        <p className="font-medium break-words">{product.name}</p>
        <button type="button" autoFocus onClick={onClose} aria-label="Close pictures" className={round}>
          <X size={22} />
        </button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center py-3">
        <img src={imageUrl(token, product.images[at], "full")} alt={`${product.name} (${at + 1} of ${count})`} className="max-w-full max-h-full object-contain" onClick={(e) => e.stopPropagation()} />
      </div>
      {count > 1 && (
        <div role="presentation" className="flex items-center justify-center gap-6 text-white" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => go(-1)} aria-label="Previous picture" className={round}>
            <ChevronLeft size={24} />
          </button>
          <span className="text-sm">{at + 1} of {count}</span>
          <button type="button" onClick={() => go(1)} aria-label="Next picture" className={round}>
            <ChevronRight size={24} />
          </button>
        </div>
      )}
    </div>
  );
};

// "₹100" or "₹100 - ₹220" (the lowest and the highest price of the sizes)
const priceRange = (sizes) => {
  const prices = sizes.map((s) => s.price).filter((x) => x !== undefined && x !== null);
  if (!prices.length) return "";
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const money = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
  return low === high ? money(low) : `${money(low)} - ${money(high)}`;
};

const Card = ({ token, product, favourite, onFavourite, onOpen, enquireHref }) => {
  const [allSizes, setAllSizes] = useState(false);
  const sizes = product.sizes;
  const onlyNoSize = sizes.length === 1 && !sizes[0].sizeLabel;
  const shown = allSizes ? sizes : sizes.slice(0, 4);
  const main = product.images[0];
  const range = priceRange(sizes);
  return (
    <li className="bg-white rounded-xl border border-stone-200 shadow-sm overflow-hidden flex flex-col transition-shadow hover:shadow-md" aria-label={product.name}>
      <div className="relative">
        {main ? (
          <button type="button" onClick={onOpen} aria-label={`See pictures of ${product.name}`} className="block w-full aspect-[4/3] bg-stone-100">
            <img src={imageUrl(token, main, "thumb")} alt="" loading="lazy" className="w-full h-full object-cover" />
          </button>
        ) : (
          <div className="w-full aspect-[4/3] bg-stone-100 flex items-center justify-center text-stone-400">
            <ImageIcon size={28} aria-hidden="true" />
          </div>
        )}
        <button
          type="button"
          onClick={onFavourite}
          aria-pressed={favourite}
          aria-label={`Favourite ${product.name}`}
          className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center"
        >
          <span className="w-8 h-8 rounded-full bg-white/95 shadow flex items-center justify-center">
            <Heart size={18} className={favourite ? "fill-red-600 text-red-600" : "text-stone-600"} />
          </span>
        </button>
        {product.images.length > 1 && (
          <span className="absolute bottom-1.5 left-1.5 text-[11px] rounded-full bg-black/60 text-white px-2 py-0.5">{product.images.length} pictures</span>
        )}
      </div>
      <div className="p-2.5 sm:p-3 space-y-1">
        <h3 className="text-sm font-semibold text-stone-900 break-words leading-snug">{product.name}</h3>
        {onlyNoSize ? (
          range && <p className="text-sm font-semibold text-orange-800">{range}</p>
        ) : (
          <>
            {range && sizes.length > 1 && <p className="text-sm font-semibold text-orange-800">{range}</p>}
            <ul aria-label={`Sizes of ${product.name}`} className="text-xs text-stone-700 divide-y divide-stone-100">
              {shown.map((s) => (
                <li key={s._id} className="flex flex-wrap justify-between gap-x-2 py-0.5">
                  <span>{s.sizeLabel || "Standard"}</span>
                  {priceText(s) && <span className="font-medium text-stone-900">{priceText(s)}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        {!onlyNoSize && sizes.length > 4 && (
          <button type="button" onClick={() => setAllSizes(!allSizes)} aria-expanded={allSizes} className="text-xs text-orange-800 underline py-1.5 min-h-[32px]">
            {allSizes ? "Show fewer sizes" : `Show all ${sizes.length} sizes`}
          </button>
        )}
        {product.priceHidden && enquireHref && (
          <a
            href={enquireHref}
            target={enquireHref.startsWith("http") ? "_blank" : undefined}
            rel="noopener noreferrer"
            aria-label={`Enquire now about the price of ${product.name}`}
            className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-lg border border-orange-700 text-orange-800 text-xs font-medium hover:bg-orange-50"
          >
            Price on request: Enquire now
          </a>
        )}
        {product.deliveryOnlyHere && <p className="text-[11px] text-amber-800">Local delivery only</p>}
        {product.notes && <p className="text-xs text-stone-600 break-words">{product.notes}</p>}
      </div>
    </li>
  );
};

const CatalogPage = () => {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState(null); // "gone" | "error"
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all"); // "all" | "fav" | "none" | a category id
  const [favourites, setFavourites] = useState(() => readFavourites(token));
  const [viewing, setViewing] = useState(null);
  const [visitor, setVisitor] = useState(() => readVisitor(token));
  const [changing, setChanging] = useState(false);
  const opened = useRef(false);
  const pin = /^[1-9]\d{5}$/.test(visitor.pincode) ? visitor.pincode : "";

  // search engines are asked not to list a private link
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    let alive = true;
    setProblem(null);
    setSlow(false);
    const timer = setTimeout(() => alive && setSlow(true), 5000);
    fetch(`${API}/api/catalog/${encodeURIComponent(token)}${pin ? `?pin=${pin}` : ""}`)
      .then(async (res) => {
        if (res.status === 404) return alive && setProblem("gone");
        if (!res.ok) throw new Error("failed");
        const body = await res.json();
        body.products = body.products.map((p) => ({ ...p, sizes: sortSizes(p.sizes) }));
        if (alive) setData(body);
      })
      .catch(() => alive && setProblem("error"))
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [token, attempt, pin]);

  // the shop is told once per opening of the catalog
  useEffect(() => {
    if (data?.catalogAsk && !opened.current) {
      opened.current = true;
      sendVisit(token, visitor, { event: "open", ...(visitor.answered ? contact(visitor) : {}) }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (data) document.title = `${data.shop.name} - Catalog`;
  }, [data]);

  const toggle = (id) => {
    const next = new Set(favourites);
    const liking = !next.has(id);
    liking ? next.add(id) : next.delete(id);
    if (data?.catalogAsk) sendVisit(token, visitor, { event: liking ? "like" : "unlike", product: id }).catch(() => {});
    setFavourites(next);
    try {
      localStorage.setItem(favKey(token), JSON.stringify([...next]));
    } catch {
      /* private window: kept until the page is closed */
    }
  };

  const liked = useMemo(() => (data?.products || []).filter((p) => favourites.has(p._id)), [data, favourites]);

  const ordered = useMemo(() => orderCategories(data?.categories || []), [data]);

  const groups = useMemo(() => {
    if (!data) return [];
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = data.products.filter((p) => {
      const text = `${p.name} ${p.notes} ${p.sizes.map((s) => s.sizeLabel).join(" ")}`.toLowerCase();
      return words.every((w) => text.includes(w)) && (filter !== "fav" || favourites.has(p._id));
    });
    const known = new Set(ordered.map((c) => c._id));
    // a product shows in each of its categories; choosing a category also shows the ones inside it
    return [
      ...ordered.map((c) => ({ id: c._id, parent: c.parent, name: c.label, items: found.filter((p) => categoriesOf(p).includes(c._id)) })),
      { id: "none", name: ordered.length ? "Other" : "Products", items: found.filter((p) => !categoriesOf(p).some((id) => known.has(id))) },
    ].filter((g) => g.items.length && (filter === "all" || filter === "fav" || filter === g.id || filter === g.parent));
  }, [data, ordered, search, filter, favourites]);

  const ask = data?.catalogAsk;
  const requiredMissing = Boolean(ask) && Object.keys(ask).some((k) => ask[k] === "required" && !visitor[k]);
  const hasAsk = Boolean(ask) && Object.values(ask).some((v) => v !== "off");
  const needCard = hasAsk && (requiredMissing || (!visitor.answered && !visitor.skipped) || changing);

  // returns an error text, or nothing when saved
  const saveAbout = async (clean) => {
    try {
      const res = await sendVisit(token, visitor, { ...clean });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return body.message || "Could not save. Please try again.";
      }
    } catch {
      return "Could not save. Check your internet and try again.";
    }
    const next = { ...visitor, ...clean, answered: true, skipped: false };
    saveVisitor(token, next);
    setVisitor(next);
    setChanging(false);
  };
  const skipAbout = () => {
    const next = { ...visitor, skipped: true };
    saveVisitor(token, next);
    setVisitor(next);
    setChanging(false);
  };
  const openPictures = (p) => {
    setViewing(p);
    if (hasAsk) sendVisit(token, visitor, { event: "view", product: p._id }).catch(() => {});
  };

  if (problem) {
    return (
      <main className="theme-light min-h-screen bg-stone-50 font-poppins flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-bold text-stone-900">{problem === "gone" ? "This catalog is not available" : "Could not open the catalog"}</h1>
        <p className="text-stone-700">
          {problem === "gone" ? "Please ask the shop for a new link." : "Check your internet and try again."}
        </p>
        {problem === "error" && (
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="px-5 py-3 rounded-lg bg-orange-700 text-white font-medium">
            Try again
          </button>
        )}
      </main>
    );
  }
  if (!data) return <LoadingScreen message={slow ? "Still opening. The first time can take up to a minute" : "Opening the catalog"} />;

  const { shop } = data;
  const dial = shop.phone.replace(/[^\d+]/g, "");
  const hasWhatsApp = Boolean(whatsappNumber(shop.phone));
  const chips = [
    { id: "all", name: "All" },
    ...ordered.map((c) => ({ _id: c._id, name: c.label })),
    ...(ordered.length && data.products.some((p) => !categoriesOf(p).some((id) => ordered.some((c) => c._id === id))) ? [{ _id: "none", name: "Other" }] : []),
    { id: "fav", name: `Favourites (${liked.length})` },
  ];

  return (
    <div className="theme-light min-h-screen bg-stone-50 font-poppins pb-28">
      <header className="bg-white border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex items-center gap-3">
          <img src={getShopLogo(shop)} alt="" className="w-11 h-11 rounded-full border border-stone-300 object-cover shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-stone-900 break-words leading-tight">{shop.name}</h1>
            <a href={`tel:${dial}`} className="text-sm text-orange-800 underline">{shop.phone}</a>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 pb-4 space-y-4">
        {needCard ? (
          <div className="pt-4">
            <VisitorCard
              ask={ask}
              visitor={visitor}
              shopName={shop.name}
              onSave={saveAbout}
              onSkip={skipAbout}
              canSkip={!requiredMissing}
            />
          </div>
        ) : data.products.length === 0 ? (
          <p className="text-center text-stone-700 py-10">No products to show yet. Please ask the shop.</p>
        ) : (
          <>
            {hasAsk && (visitor.answered || visitor.pincode) && (
              <p className="text-xs text-stone-600 pt-2">
                {[visitor.name && `Hi ${visitor.name}`, visitor.pincode && `Pincode ${visitor.pincode}`].filter(Boolean).join(" · ")}{" "}
                <button type="button" onClick={() => setChanging(true)} className="underline text-orange-800">
                  Change
                </button>
              </p>
            )}
            {data.hiddenByPincode > 0 && (
              <p role="status" className="text-sm rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
                Some products are not delivered to your pincode, so they are not shown here.
              </p>
            )}
            {/* the search and the choices stay at the top while scrolling */}
            <div className="sticky top-0 z-30 -mx-3 sm:-mx-6 px-3 sm:px-6 pt-3 pb-2 bg-stone-50/95 backdrop-blur space-y-2 border-b border-stone-200">
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products"
                aria-label="Search products"
                className="w-full border border-stone-300 rounded-lg pl-10 pr-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>
            <div role="group" aria-label="Show" className="flex gap-2 overflow-x-auto pb-1 -mb-1 [scrollbar-width:thin]">
              {chips.map((c) => {
                const id = c.id || c._id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    aria-pressed={filter === id}
                    className={`shrink-0 px-4 py-2 min-h-[40px] rounded-full text-sm border whitespace-nowrap ${filter === id ? "bg-orange-700 border-orange-700 text-white" : "bg-white border-stone-300 text-stone-700"}`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
            </div>
            {!data.showPrices && <p className="text-sm text-stone-600">Ask us for prices.</p>}
            {groups.length === 0 ? (
              <p className="text-center text-stone-700 py-10">
                {filter === "fav" && !liked.length ? "No favourites yet. Tap the heart on a product." : "Nothing found."}
              </p>
            ) : (
              groups.map((g) => (
                <section key={g.id} aria-label={g.name} className="space-y-2">
                  <h2 className="flex items-center gap-2 font-semibold text-stone-800">
                    <span className="w-1 h-5 rounded bg-orange-600" aria-hidden="true" />
                    {g.name}
                    <span className="text-xs font-normal text-stone-500">{g.items.length}</span>
                  </h2>
                  <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-4 items-start">
                    {g.items.map((p) => (
                      <Card key={p._id} token={token} product={p} favourite={favourites.has(p._id)} onFavourite={() => toggle(p._id)} onOpen={() => openPictures(p)} enquireHref={hasWhatsApp ? whatsappLink(shop.phone, enquiry(shop.name, p.name, visitor)) : `tel:${dial}`} />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </>
        )}
      </main>

      <div className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-stone-200 shadow-lg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-md mx-auto flex gap-3">
          {hasWhatsApp && (
            <a
              href={whatsappLink(shop.phone, message(shop.name, liked.map((p) => p.name), visitor))}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-[2] flex items-center justify-center gap-2 min-h-[48px] rounded-lg bg-green-700 text-white font-medium text-center"
            >
              <MessageCircle size={20} aria-hidden="true" />
              Ask on WhatsApp{liked.length ? ` (${liked.length})` : ""}
            </a>
          )}
          <a href={`tel:${dial}`} className="flex-1 flex items-center justify-center gap-2 min-h-[48px] rounded-lg border border-stone-300 text-stone-800 font-medium">
            <Phone size={20} aria-hidden="true" /> Call
          </a>
        </div>
      </div>

      <SiteFooter className="mt-8 pb-24" />
      {viewing && <Viewer token={token} product={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
};

export default CatalogPage;
