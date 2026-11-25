import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { ChevronDown, ChevronRight, FolderCog, History, LayoutGrid, List, Plus, Search, Share2 } from "lucide-react";
import Navbar from "../../shop/components/Navbar";
import LoadingScreen from "../../../common/components/LoadingScreen";
import { Bar, SkeletonRegion } from "../../../common/components/Skeleton";
import { useShop } from "../../shop/hooks/useShop";
import { getErrorMessage } from "../../../common/utils/api";
import { can } from "../../../common/utils/permissions";
import { clearSession } from "../../whatsNew/whatsNewStorage";
import ProductFormModal from "../components/ProductFormModal";
import BuildFromOrdersDialog from "../components/BuildFromOrdersDialog";
import TidySizesDialog from "../components/TidySizesDialog";
import SimilarProductsDialog from "../components/SimilarProductsDialog";
import CategoriesDialog from "../components/CategoriesDialog";
import { categoriesOf, orderCategories, withSubCategories } from "../utils/categoryTree";
import ProductItem from "../components/ProductItem";
import { resolveSkuShow } from "../../../common/utils/skuSettings";
import { sortSizes } from "../utils/productOptions";
import PictureViewer from "../components/PictureViewer";
import ShareCatalogDialog from "../components/ShareCatalogDialog";

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

// The shop's products: add, edit, archive. For the admin, and for staff the
// admin gave "Manage products". Old orders are never changed by anything here.
const ProductsPage = () => {
  const navigate = useNavigate();
  const { shop, account, error, reload } = useShop();
  const allowed = can(account, "manageProducts");
  const canSetPrice = can(account, "viewAmounts");
  const skuShow = resolveSkuShow(shop);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [products, setProducts] = useState(null); // the products, each with its sizes (null = loading)
  const [loadError, setLoadError] = useState(null);
  const [editing, setEditing] = useState(null); // null | "new" | a product
  const [copying, setCopying] = useState(null); // a product to make a copy of
  const [busyId, setBusyId] = useState(null);
  const [showBuild, setShowBuild] = useState(false);
  const [tidyPlan, setTidyPlan] = useState([]); // products whose size is written the other way round
  const [showTidy, setShowTidy] = useState(false);
  const [showNames, setShowNames] = useState(false);
  // categories: made and filled by the admin only
  const [categories, setCategories] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [filterCat, setFilterCat] = useState("all"); // "all" | "none" | a category id
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Set());
  const [moveTo, setMoveTo] = useState("");
  const [moving, setMoving] = useState(false);
  const [showCats, setShowCats] = useState(false);
  const [viewing, setViewing] = useState(null); // the product whose pictures are shown big
  const [showShare, setShowShare] = useState(false); // the "Share catalog" window
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem("productsView") === "cards" ? "cards" : "list";
    } catch {
      return "list";
    }
  });
  const chooseView = (v) => {
    setView(v);
    try {
      localStorage.setItem("productsView", v);
    } catch {
      /* storage blocked: it just is not remembered */
    }
  };

  useEffect(() => {
    if (account && !allowed) void navigate("/shop/dashboard"); // not for this person
  }, [account, allowed, navigate]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await axios.get(`${process.env.REACT_APP_BASE_URL}/api/products`, {
        headers: headers(),
        params: { search: search || undefined, archived: showArchived ? 1 : undefined, limit: 500 },
      });
      // the sizes belong to their product: one entry per product, with its sizes inside
      const byId = new Map((res.data.families || []).map((f) => [f._id, { ...f, sizes: [] }]));
      res.data.products.forEach((size) => byId.get(size.family)?.sizes.push(size));
      const list = [...byId.values()]
        .filter((f) => f.sizes.length)
        .map((f) => ({ ...f, sizes: sortSizes(f.sizes) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setProducts(list);
      setCategories(res.data.categories || []);
      setIsAdmin(Boolean(res.data.canManageCategories));
      // forget ticks of products that are not in the list any more
      setSelected((old) => new Set([...old].filter((id) => list.some((p) => p._id === id))));
    } catch (err) {
      setLoadError(getErrorMessage(err, "Could not load the products."));
    }
  }, [search, showArchived]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  // Products with a size written the other way round (10 x 8): offered to be fixed
  const loadTidy = useCallback(async () => {
    try {
      const res = await axios.get(`${process.env.REACT_APP_BASE_URL}/api/products/tidy-sizes`, { headers: headers() });
      setTidyPlan(res.data.plan || []);
    } catch {
      setTidyPlan([]); // not important: the page works without it
    }
  }, []);
  useEffect(() => {
    if (allowed) void loadTidy();
  }, [allowed, loadTidy]);

  const setActive = async (product, active) => {
    setBusyId(product._id);
    try {
      await axios.put(`${process.env.REACT_APP_BASE_URL}/api/products/families/${product._id}`, { active }, { headers: headers() });
      toast.success(active ? "Product restored." : "Product archived.");
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the product."));
    } finally {
      setBusyId(null);
    }
  };

  const ordered = useMemo(() => orderCategories(categories), [categories]);

  // how many products are in each category (a product in two categories counts in both);
  // "in:id" is a top-level category with everything inside it
  const counts = useMemo(() => {
    const c = { none: 0 };
    const known = new Set(ordered.map((x) => x._id));
    (products || []).forEach((p) => {
      const mine = categoriesOf(p).filter((id) => known.has(id));
      if (!mine.length) c.none += 1;
      mine.forEach((id) => {
        c[id] = (c[id] || 0) + 1;
      });
    });
    ordered
      .filter((x) => x.depth === 0)
      .forEach((top) => {
        const ids = withSubCategories(ordered, top._id);
        c[`in:${top._id}`] = (products || []).filter((p) => categoriesOf(p).some((id) => ids.has(id))).length;
      });
    return c;
  }, [products, ordered]);

  // the groups shown: each category (a sub-category right after its category), then Uncategorized
  // (empty groups only when nothing is searched). A product shows in each of its categories.
  const groups = useMemo(() => {
    if (!products) return [];
    const known = new Set(ordered.map((x) => x._id));
    const all = [
      ...ordered.map((c) => ({ id: c._id, parent: c.parent, name: c.label, items: products.filter((p) => categoriesOf(p).includes(c._id)) })),
      { id: "none", name: "Uncategorized", items: products.filter((p) => !categoriesOf(p).some((id) => known.has(id))) },
    ];
    return all.filter(
      (g) => (filterCat === "all" || filterCat === g.id || filterCat === g.parent) && (g.items.length > 0 || (!search && isAdmin && g.id !== "none"))
    );
  }, [products, ordered, filterCat, search, isAdmin]);

  const toggleSelect = (id) =>
    setSelected((old) => {
      const next = new Set(old);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleGroup = (items) =>
    setSelected((old) => {
      const next = new Set(old);
      const all = items.every((p) => next.has(p._id));
      items.forEach((p) => (all ? next.delete(p._id) : next.add(p._id)));
      return next;
    });
  const toggleCollapsed = (id) =>
    setCollapsed((old) => {
      const next = new Set(old);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  // mode "replace": the products are in that category only; "add": it is added to the ones they have
  const moveSelected = async (mode = "replace") => {
    if (!selected.size || moving) return;
    setMoving(true);
    try {
      const res = await axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/products/move`,
        { ids: [...selected], category: moveTo === "none" ? null : moveTo, ...(mode === "add" ? { mode } : {}) },
        { headers: headers() }
      );
      toast.success(`${mode === "add" ? "Added" : "Moved"} ${res.data.moved} ${res.data.moved === 1 ? "product" : "products"}.`);
      setSelected(new Set());
      setMoveTo("");
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not move the products."));
    } finally {
      setMoving(false);
    }
  };

  const showSelected = async (show) => {
    if (!selected.size || moving) return;
    setMoving(true);
    try {
      const res = await axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/catalog-settings/products`,
        { ids: [...selected], show },
        { headers: headers() }
      );
      const n = res.data.changed;
      toast.success(n ? `${n} ${n === 1 ? "product" : "products"} ${show ? "added to" : "removed from"} the catalog.` : "Nothing to change.");
      setSelected(new Set());
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the catalog."));
    } finally {
      setMoving(false);
    }
  };

  const priceSelected = async (hidden) => {
    if (!selected.size || moving) return;
    setMoving(true);
    try {
      const res = await axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/catalog-settings/price`,
        { ids: [...selected], hidden },
        { headers: headers() }
      );
      const n = res.data.changed;
      toast.success(n ? `${n} ${n === 1 ? "product" : "products"}: catalog price ${hidden ? "hidden" : "shown"}.` : "Nothing to change.");
      setSelected(new Set());
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the catalog price."));
    } finally {
      setMoving(false);
    }
  };

  const deliverySelected = async (onlyHere) => {
    if (!selected.size || moving) return;
    setMoving(true);
    try {
      const res = await axios.post(
        `${process.env.REACT_APP_BASE_URL}/api/catalog-settings/delivery`,
        { ids: [...selected], onlyHere },
        { headers: headers() }
      );
      const n = res.data.changed;
      toast.success(n ? `${n} ${n === 1 ? "product" : "products"} now ${onlyHere ? "deliver only to your area" : "deliver everywhere"}.` : "Nothing to change.");
      setSelected(new Set());
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the delivery."));
    } finally {
      setMoving(false);
    }
  };

  const handleLogout = () => {
    clearSession();
    void navigate("/shop");
  };

  if (!shop && error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-stone-50 font-poppins px-4 text-center">
        <p className="text-gray-700">{error}</p>
        <button onClick={reload} className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800">
          Try again
        </button>
      </div>
    );
  }
  if (!shop || !allowed) return <LoadingScreen message="Opening your products" />;

  return (
    <div className="min-h-screen bg-stone-50 font-poppins">
      <Navbar shop={shop} account={account} onLogout={handleLogout} />

      <main id="main" tabIndex={-1} className={`scroll-mt-24 outline-none p-4 md:p-8 mx-auto ${view === "cards" ? "max-w-5xl" : "max-w-3xl"}`}>
        {/* The title and "Add product" on one line, the other buttons together below. */}
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h1 className="order-1 mr-auto text-2xl font-bold text-stone-900 flex items-center gap-2">
            Products
          </h1>
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="order-2 flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-lg bg-orange-700 text-white font-medium hover:bg-orange-800"
          >
            <Plus size={18} /> Add product
          </button>
          <div className="order-2 basis-full h-0" aria-hidden="true" />
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowCats(true)}
              className="order-3 md:flex-none justify-center flex items-center gap-1.5 px-3 md:px-4 py-2 min-h-[44px] rounded-lg border border-stone-300 text-stone-800 font-medium hover:bg-stone-100"
            >
              <FolderCog size={18} /> Categories
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNames(true)}
            className="order-3 flex-1 md:flex-none justify-center flex items-center gap-1.5 px-3 md:px-4 py-2 min-h-[44px] whitespace-nowrap rounded-lg border border-stone-300 text-stone-800 font-medium hover:bg-stone-100"
          >
            <Search size={18} /> Find duplicates
          </button>
          <button
            type="button"
            onClick={() => setShowBuild(true)}
            className="order-3 flex-1 md:flex-none justify-center flex items-center gap-1.5 px-3 md:px-4 py-2 min-h-[44px] whitespace-nowrap rounded-lg border border-stone-300 text-stone-800 font-medium hover:bg-stone-100"
          >
            <History size={18} /> <span><span className="md:hidden">From old orders</span><span className="hidden md:inline">Build from old orders</span></span>
          </button>
          <button
            type="button"
            onClick={() => setShowShare(true)}
            className="order-3 flex-1 md:flex-none justify-center flex items-center gap-1.5 px-3 md:px-4 py-2 min-h-[44px] whitespace-nowrap rounded-lg border border-stone-300 text-stone-800 font-medium hover:bg-stone-100"
          >
            <Share2 size={18} /> Share catalog
          </button>
        </div>
        {tidyPlan.length > 0 && (
          <div role="region" aria-label="Sizes to fix" className="mb-3 flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-sm text-gray-800 flex-1">
              {tidyPlan.length} {tidyPlan.length === 1 ? "product has" : "products have"} a size written the other way round (like 18 x 12).
              8 x 10 and 10 x 8 are one size, so they should be written the same way.
            </p>
            <button type="button" onClick={() => setShowTidy(true)} className="px-4 py-2 min-h-[44px] rounded-lg bg-orange-700 text-white text-sm font-medium hover:bg-orange-800">
              Review and fix
            </button>
          </div>
        )}
        <p className="text-sm text-gray-600 mb-4">
          Your list of products. In Create order you pick from it, and its price fills in.
          Changing a product never changes an old order.
        </p>

        <div className="flex flex-wrap items-center gap-3 mb-4">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search products..."
            aria-label="Search products"
            className="flex-1 min-w-[200px] border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="w-4 h-4 accent-orange-500" />
            Show archived
          </label>
          <div role="group" aria-label="How to show the products" className="flex rounded-lg border border-gray-300 overflow-hidden bg-white">
            {[["list", "List", List], ["cards", "Cards", LayoutGrid]].map(([v, text, Icon]) => (
              <button
                key={v}
                type="button"
                onClick={() => chooseView(v)}
                aria-pressed={view === v}
                className={`flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-sm ${view === v ? "bg-orange-700 text-white" : "text-gray-700 hover:bg-stone-100"}`}
              >
                <Icon size={16} /> {text}
              </button>
            ))}
          </div>
        </div>

        {(categories.length > 0 || counts.none < (products || []).length) && products && (
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2 mb-4">
            {[
              { id: "all", name: "All", n: products.length },
              ...ordered.map((c) => ({ id: c._id, name: c.label, n: (c.depth === 0 ? counts[`in:${c._id}`] : counts[c._id]) || 0 })),
              { id: "none", name: "Uncategorized", n: counts.none },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilterCat(chip.id)}
                aria-pressed={filterCat === chip.id}
                className={`px-3 py-1.5 min-h-[36px] rounded-full text-sm border ${
                  filterCat === chip.id ? "bg-orange-700 border-orange-700 text-white" : "bg-white border-gray-300 text-gray-700 hover:bg-stone-100"
                }`}
              >
                {chip.name} <span className={filterCat === chip.id ? "text-orange-100" : "text-gray-500"}>{chip.n}</span>
              </button>
            ))}
          </div>
        )}

        {loadError ? (
          <div className="text-center py-8">
            <p className="text-gray-700 mb-3">{loadError}</p>
            <button onClick={load} className="px-5 py-2 rounded-lg bg-orange-700 text-white hover:bg-orange-800">
              Try again
            </button>
          </div>
        ) : !products ? (
          <SkeletonRegion label="Loading the products" className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-lg border border-stone-200 p-4 space-y-2">
                <Bar className="h-4 w-1/2" />
                <Bar className="h-3 w-1/3" />
              </div>
            ))}
          </SkeletonRegion>
        ) : products.length === 0 ? (
          <div className="bg-white rounded-lg border border-stone-200 p-6 text-center text-sm text-gray-600">
            {search
              ? "No product matches your search."
              : "No products yet. Press \"Add product\" to add the first one."}
          </div>
        ) : (
          <div className="space-y-5">
            {isAdmin && categories.length === 0 && (
              <p className="text-sm rounded-lg bg-white border border-stone-200 px-3 py-2 text-gray-700">
                Tip: press <strong>Categories</strong> to make your own groups (like Frames or Albums). Then tick products and move them into a group.
              </p>
            )}
            {groups.map((g) => {
              const open = !collapsed.has(g.id);
              const allTicked = g.items.length > 0 && g.items.every((p) => selected.has(p._id));
              const showHeading = categories.length > 0;
              return (
                <section key={g.id} aria-label={`${g.name} products`}>
                  {showHeading && (
                    <div className="flex items-center gap-2 mb-2">
                      {isAdmin && g.items.length > 0 && (
                        <label className="tick-hit"><input
                          type="checkbox"
                          checked={allTicked}
                          onChange={() => toggleGroup(g.items)}
                          aria-label={`Tick all products in ${g.name}`}
                          className="w-5 h-5 accent-orange-500 shrink-0"
                        /></label>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleCollapsed(g.id)}
                        aria-expanded={open}
                        className="flex items-center gap-1.5 text-left font-semibold text-gray-800 min-h-[36px]"
                      >
                        {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                        {g.name}
                        <span className="text-sm font-normal text-gray-500">({g.items.length})</span>
                      </button>
                    </div>
                  )}
                  {open && g.items.length === 0 && (
                    <p className="text-sm text-gray-500 bg-white rounded-lg border border-dashed border-stone-200 p-3">
                      No products here yet. Tick products below and use "Move to".
                    </p>
                  )}
                  {open && g.items.length > 0 && (
                    <ul
                      className={view === "cards" ? "grid grid-cols-2 md:grid-cols-3 gap-3" : "space-y-2"}
                      aria-label={showHeading ? g.name : "Products"}
                    >
                      {g.items.map((p) => (
                        <ProductItem
                          key={p._id}
                          p={p}
                          view={view}
                          isAdmin={isAdmin}
                          selected={selected.has(p._id)}
                          onToggle={() => toggleSelect(p._id)}
                          onEdit={() => setEditing(p)}
                          onCopy={() => setCopying(p)}
                          showSku={skuShow.products}
                          onArchive={() => setActive(p, p.sizes.every((s) => s.active === false))}
                          busy={busyId === p._id}
                          onPictures={() => setViewing(p)}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {isAdmin && selected.size > 0 && (
        <div role="region" aria-label="Move the ticked products" className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-stone-200 shadow-lg p-3">
          <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-gray-800 mr-auto">
              {selected.size} {selected.size === 1 ? "product" : "products"} ticked
            </span>

            <select
              value={moveTo}
              onChange={(e) => setMoveTo(e.target.value)}
              aria-label="Move to category"
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
            >
              <option value="">Move to...</option>
              {ordered.map((c) => (
                <option key={c._id} value={c._id}>{c.label}</option>
              ))}
              <option value="none">Uncategorized</option>
            </select>
            <button
              type="button"
              onClick={() => moveSelected("replace")}
              disabled={!moveTo || moving}
              title="The products will be in this category only"
              className="px-4 py-2 min-h-[40px] rounded-lg bg-orange-700 text-white text-sm font-medium hover:bg-orange-800 disabled:bg-orange-300"
            >
              {moving ? "Moving..." : "Move"}
            </button>
            <button
              type="button"
              onClick={() => moveSelected("add")}
              disabled={!moveTo || moveTo === "none" || moving}
              title="Keep the categories they already have and add this one"
              className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100 disabled:opacity-50"
            >
              Also add
            </button>
            <button type="button" onClick={() => showSelected(true)} disabled={moving} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Show in catalog
            </button>
            <button type="button" onClick={() => showSelected(false)} disabled={moving} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Hide from catalog
            </button>
            <button type="button" onClick={() => deliverySelected(true)} disabled={moving} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Only my delivery area
            </button>
            <button type="button" onClick={() => deliverySelected(false)} disabled={moving} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Delivers everywhere
            </button>
            <button type="button" onClick={() => priceSelected(true)} disabled={moving} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Hide price in catalog
            </button>
            <button type="button" onClick={() => priceSelected(false)} disabled={moving} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Show price in catalog
            </button>
            <button type="button" onClick={() => setSelected(new Set())} className="px-3 py-2 min-h-[40px] rounded-lg border border-gray-300 text-sm hover:bg-gray-100">
              Clear
            </button>
          </div>
        </div>
      )}
      {selected.size > 0 && <div className="h-40 md:h-20" aria-hidden="true" />}
      {showShare && <ShareCatalogDialog shopName={shop.name} onClose={() => setShowShare(false)} />}
      {showCats && (
        <CategoriesDialog
          categories={ordered}
          counts={counts}
          onClose={() => setShowCats(false)}
          onChanged={load}
        />
      )}
      {viewing && <PictureViewer product={products?.find((x) => x._id === viewing._id) || viewing} onClose={() => setViewing(null)} />}
      {showNames && (
        <SimilarProductsDialog
          onClose={() => setShowNames(false)}
          onEdit={(familyId) => {
            const found = products?.find((x) => x._id === familyId);
            if (found) {
              setShowNames(false);
              setEditing(found);
            }
          }}
        />
      )}
      {showBuild && <BuildFromOrdersDialog onClose={() => setShowBuild(false)} onAdded={() => { void load(); void loadTidy(); }} />}
      {showTidy && (
        <TidySizesDialog
          plan={tidyPlan}
          canSeePrices={canSetPrice}
          onClose={() => setShowTidy(false)}
          onDone={() => {
            void load();
            void loadTidy();
          }}
        />
      )}

      {copying && (
        <ProductFormModal
          copyOf={copying}
          canSetPrice={canSetPrice}
          categories={categories}
          canSetCategory={isAdmin}
          consistentNames={shop?.consistentNames !== false}
          onPicturesChanged={load}
          onClose={() => setCopying(null)}
          onSaved={() => {
            setCopying(null);
            void load();
          }}
        />
      )}

      {editing && (
        <ProductFormModal
          family={editing === "new" ? null : editing}
          sizes={editing === "new" ? [] : editing.sizes}
          canSetPrice={canSetPrice}
          categories={categories}
          canSetCategory={isAdmin}
          consistentNames={shop?.consistentNames !== false}
          onPicturesChanged={load}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
};

export default ProductsPage;
