import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Store, Truck } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell, { inputClass } from "../../../common/components/ModalShell";
import ExecutivePicker from "../../../common/components/ExecutivePicker";
import SavedLabel from "../../../common/components/SavedLabel";
import ProductTiles from "./ProductTiles";
import OrderNumberField, { useOrderNumber } from "./OrderNumberField";
import { customerFrom, recentCustomers, soldCounts } from "../utils/newOrder";
import { rupees } from "../utils/money";
import { getErrorMessage } from "../../../common/utils/api";
import { toDateString } from "../../../common/utils/dateUtils";
import { cleanPhone } from "../../../common/utils/phone";
import { nameProblem, isOwnNameAnswer, confirmOwnName } from "../../../common/utils/customerName";
import { buildMessage, getLastLanguage, whatsappLink } from "../../../common/utils/whatsapp";
import { linesTotal, productLabel, orderLineTexts } from "../../products/utils/productOptions";
import { helperCheer } from "../../helper/signals";

const TITLES = {
  phone: "Customer's phone number",
  name: "Customer's name",
  products: "What do they want?",
  delivery: "Pick-up or delivery?",
  money: "Money",
  finish: "Delivery date, then create",
};

const chip = (on) =>
  `px-4 min-h-[44px] rounded-full border text-sm ${on ? "bg-orange-700 border-orange-700 text-white" : "bg-white border-gray-300 text-gray-700 hover:bg-stone-100"}`;

const dayFromToday = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
};
const DATES = [["Today", 0], ["Tomorrow", 1], ["In 3 days", 3], ["In 1 week", 7]];

// more than any screen: the product step takes all the height it may
const ALL = 1200;
// how wide the window is on a computer: the steps with more in them are wider
const WIDTHS = { products: "sm:max-w-4xl", finish: "sm:max-w-3xl" };

const auth = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const api = (path) => `${process.env.REACT_APP_BASE_URL}${path}`;

// Create an order one question at a time: phone first (a known number fills the
// rest), then products, delivery, money and date. Enter goes to the next step.
const QuickOrder = ({ shop, defaultExecutive = "", canSeePrices = true, onClose, onCreated, onFullForm, orderNumber }) => {
  const [current, setCurrent] = useState("phone");
  const [phone, setPhone] = useState("");
  // null = not looked up, "loading", "new", or what earlier orders tell
  const [customer, setCustomer] = useState(null);
  const [name, setName] = useState("");
  const [askName, setAskName] = useState(false);
  const [data, setData] = useState(null);
  const [productsFailed, setProductsFailed] = useState(false);
  const [sold, setSold] = useState({});
  const [recent, setRecent] = useState([]);
  const [lines, setLines] = useState([]);
  const [text, setText] = useState("");
  const [delivery, setDelivery] = useState("pickup");
  const [address, setAddress] = useState("");
  const [ownTotal, setOwnTotal] = useState(null); // null = price x quantity
  const [advance, setAdvance] = useState("");
  const [date, setDate] = useState("");
  const [executive, setExecutive] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [made, setMade] = useState(null);
  const number = useOrderNumber(orderNumber);
  const mainBox = useRef(null);
  const nextButton = useRef(null);
  const body = useRef(null);
  // the height of the step's content, so the window grows and shrinks smoothly
  const inside = useRef(null);
  const [height, setHeight] = useState(null);
  useEffect(() => {
    if (!inside.current || typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(() => setHeight(inside.current.offsetHeight + 8));
    watch.observe(inside.current);
    return () => watch.disconnect();
  }, [made]);

  const shopId = shop._id;
  const known = customer && typeof customer === "object" ? customer : null;
  const sum = canSeePrices ? linesTotal(lines) : "";
  const total = ownTotal ?? sum;
  const due = Math.max(0, (Number(total) || 0) - (Number(advance) || 0));
  const productText = lines.length ? lines.map((l) => `${productLabel(l.product)} × ${l.quantity}`).join(", ") : text.trim();
  const steps = ["phone", ...(known?.name && !askName ? [] : ["name"]), "products", "delivery", "money", "finish"];
  const at = Math.max(0, steps.indexOf(current));
  const dirty = !made && (number.touched || notes !== "" || phone !== "" || name !== "" || lines.length > 0 || text.trim() !== "");

  useEffect(() => {
    const controller = new AbortController();
    const get = (path, params) => axios.get(api(path), { headers: auth(), params, signal: controller.signal });
    get("/api/products")
      .then((res) => setData({ products: res.data.products || [], categories: res.data.categories || [] }))
      .catch((err) => {
        if (axios.isCancel(err)) return;
        setData({ products: [], categories: [] });
        setProductsFailed(true);
      });
    get(`/api/orders/shop/${shopId}`, { limit: 100 })
      .then((res) => {
        setSold(soldCounts(res.data.orders));
        setRecent(recentCustomers(res.data.orders));
      })
      .catch(() => {}); // only the suggestions depend on it
    return () => controller.abort();
  }, [shopId]);

  // a full number: see what earlier orders know about it
  useEffect(() => {
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setCustomer(null);
      return undefined;
    }
    const controller = new AbortController();
    setCustomer("loading");
    axios
      .get(api(`/api/orders/shop/${shopId}`), { headers: auth(), params: { search: phone, limit: 50 }, signal: controller.signal })
      .then((res) => setCustomer(customerFrom(res.data.orders, phone) || "new"))
      .catch((err) => {
        if (!axios.isCancel(err)) setCustomer("new"); // no lookup: carry on as usual
      });
    return () => controller.abort();
  }, [phone, shopId]);

  // the cursor goes where the next key press is wanted (after the window has
  // taken the focus itself). Not on a phone's product step: the keyboard would
  // cover the products.
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    const timer = setTimeout(() => {
      const fine = window.matchMedia?.("(pointer: fine)").matches;
      const box = current === "products" && !fine ? null : mainBox.current;
      (box || nextButton.current)?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [current, made]);

  // someone else may have made an order meanwhile: ask for the number again
  const { refresh } = number;
  useEffect(() => {
    if (current === "finish") refresh();
  }, [current, refresh]);

  const problem = () => {
    if (current === "phone" && !/^[6-9]\d{9}$/.test(phone)) return "Please enter a 10-digit mobile number.";
    if (current === "name") return nameProblem(name);
    if (current === "products") {
      if (!lines.length && !text.trim()) return "Please tap a product, or type its name.";
      if (lines.length && text.trim()) return "Clear the search box first.";
      if (lines.some((l) => !(Number(l.quantity) > 0))) return "Please enter a quantity (more than 0).";
    }
    if (current === "money") {
      if (total === "" || !(Number(total) >= 0)) return "Please enter the total amount.";
      if (Number(advance || 0) > Number(total)) return "The advance is more than the total.";
    }
    return "";
  };

  const back = () => {
    if (made || saving || at === 0) return false;
    setCurrent(steps[at - 1]);
    return true;
  };

  // earlier name is used unless the person asks to type another
  const finalName = name.trim() || (askName ? "" : known?.name || "");

  const create = async () => {
    setSaving(true);
    const order = {
      item: (lines.length ? lines.map((l) => productLabel(l.product)).join(", ") : text.trim()).slice(0, 200),
      customerName: finalName,
      phone,
      address: delivery === "deliver" ? address.trim() : "",
      total,
      advance,
      orderExecutive: executive,
      notes: notes.trim(),
      status: "Order Received",
      expectedDeliveryDate: date,
      ...number.fields(),
      ...(lines.length
        ? {
            lines: lines.map((l) => ({
              product: l.product._id,
              quantity: Number(l.quantity),
              ...(l.note ? { note: l.note } : {}),
              ...(canSeePrices && l.product.price !== undefined && l.product.price !== null ? { unitPrice: l.product.price } : {}),
            })),
          }
        : {}),
    };
    const send = (extra = {}) => axios.post(api("/api/orders/create"), { ...extra, ...order }, { headers: auth() });
    try {
      let res;
      try {
        res = await send();
      } catch (error) {
        if (!isOwnNameAnswer(error) || !confirmOwnName(error)) throw error;
        res = await send({ confirmOwnName: true });
      }
      toast.success("Order created successfully!");
      helperCheer();
      setMade(res.data.order);
      onCreated(res.data.order);
    } catch (error) {
      console.error("Order creation failed:", error);
      if (!isOwnNameAnswer(error)) toast.error(getErrorMessage(error, "Failed to create order. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const submit = (e) => {
    e?.preventDefault();
    if (saving || made || (current === "phone" && customer === "loading")) return;
    const wrong = problem();
    if (wrong) return void toast.error(wrong);
    if (at === steps.length - 1) {
      if (!executive) return void toast.error("Please choose the order executive.");
      if (number.problem()) return void toast.error(number.problem());
      if (!number.confirm()) return undefined;
      return void create();
    }
    setCurrent(steps[at + 1]);
  };

  const again = () => {
    setMade(null);
    setCurrent("phone");
    setPhone("");
    setName("");
    setAskName(false);
    setLines([]);
    setText("");
    setDelivery("pickup");
    setAddress("");
    setOwnTotal(null);
    setAdvance("");
    setDate("");
    setNotes("");
    number.reset();
  };

  // the same products as the last order, as they are sold today
  const repeat = () => {
    const found = (known.last.lines || [])
      .map((l) => ({ product: data?.products.find((p) => p._id === l.product), quantity: String(l.quantity), note: l.note || "" }))
      .filter((l) => l.product);
    if (!found.length) return setText(String(known.last.item || "").slice(0, 200));
    setLines(found);
    setText("");
  };

  if (made) {
    return (
      <ModalShell title="Order created" dirty={false} onClose={onClose} onSubmit={(e) => e.preventDefault()} frame>
        <div className="min-h-0 overflow-y-auto flex flex-col gap-4 w-full max-w-sm mx-auto">
        <div role="status" className="text-center py-2">
          <p className="text-lg font-semibold text-green-800"><SavedLabel>{made.orderId}</SavedLabel></p>
          <p className="text-sm text-gray-700 mt-1">{made.item}</p>
        </div>
        <a
          href={whatsappLink(made.phone, buildMessage({ shop, order: made, language: getLastLanguage() }))}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center min-h-[44px] rounded-md bg-green-700 text-white hover:bg-green-800"
        >
          Send on WhatsApp
        </a>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" ref={nextButton} onClick={again} className="min-h-[44px] rounded-md bg-orange-700 text-white hover:bg-orange-800">New order</button>
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-md border hover:bg-gray-100">Done</button>
        </div>
        </div>
      </ModalShell>
    );
  }

  const last = at === steps.length - 1;
  // A click on a choice (a product, a size, +, Half, Tomorrow) must not move the
  // keyboard to that button: Enter would then press it again instead of Next
  const keepCursor = (e) => {
    if (e.target.closest("button")) e.preventDefault();
  };
  const skippable = current === "name" || current === "delivery";
  const soFar = [
    ["Customer", [finalName, phone].filter(Boolean).join(", ")],
    ["Products", productText],
  ].filter(([, value]) => value);
  const summary = [
    ["phone", "Customer", [finalName, phone].filter(Boolean).join(", ")],
    ["products", "Products", productText],
    ["delivery", "Delivery", delivery === "deliver" ? address.trim() || "Delivery (no address)" : "Pick-up"],
    ["money", "Total", `${rupees(Number(total) || 0)}, advance ${rupees(Number(advance) || 0)}, due ${rupees(due)}`],
  ];

  return (
    <ModalShell title={orderNumber ? `Order ${orderNumber}` : "New order"} dirty={dirty} onClose={onClose} onSubmit={submit} stepBack={back} frame width={WIDTHS[current]}>
      <div className="shrink-0">
        <div role="progressbar" aria-label="Steps done" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} className="flex gap-1">
          {steps.map((s, i) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-orange-600" : "bg-gray-200"}`} />
          ))}
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <h3 className="font-semibold text-gray-900">{TITLES[current]}</h3>
          <span className="text-xs text-gray-600 whitespace-nowrap">Step {at + 1} of {steps.length}</span>
        </div>
      </div>

      <div ref={body} onMouseDown={keepCursor} style={{ height: current === "products" ? ALL : height ?? undefined }}
        className="min-h-0 overflow-y-auto -mx-4 sm:-mx-6 px-4 sm:px-6 py-1 transition-[height] duration-300 ease-out motion-reduce:transition-none">
      <div ref={inside}>
      <div className={current === "products" || current === "finish" ? "" : "w-full max-w-lg mx-auto space-y-3"}>
      {current === "phone" && (
        <div className="space-y-3">
          <input
            ref={mainBox}
            type="tel"
            inputMode="numeric"
            aria-label="WhatsApp / Phone"
            placeholder="10-digit number"
            value={phone}
            onChange={(e) => {
              setPhone(cleanPhone(e.target.value));
              setName("");
              setAskName(false);
            }}
            className={`${inputClass} text-2xl tracking-wide text-center`}
          />
          {!phone && recent.length > 0 && (
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Or pick a recent customer</p>
              <ul aria-label="Recent customers" className="space-y-2">
                {recent.map((c) => (
                  <li key={c.phone}>
                    <button type="button" onClick={() => setPhone(c.phone)} className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-lg border border-stone-200 px-3 text-left text-sm hover:bg-stone-100">
                      <span className="min-w-0 truncate font-medium text-gray-900">{c.name || "Name not known"}</span>
                      <span className="shrink-0 text-gray-600">{c.phone}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {customer === "loading" && <p role="status" className="text-sm text-gray-600">Looking for earlier orders...</p>}
          {customer === "new" && <p role="status" className="text-sm text-gray-600">New customer.</p>}
          {known && (
            <div role="status" className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm space-y-1">
              <p className="font-semibold text-gray-900">{known.name || "Name not known"}</p>
              <p className="text-gray-700">{known.count} earlier {known.count === 1 ? "order" : "orders"}{known.due > 0 ? `, ${rupees(known.due)} still due` : ""}</p>
              <ul className="text-gray-700">
                {(orderLineTexts(known.last).length ? orderLineTexts(known.last).map((l) => `${l.label} × ${l.qty}`) : [known.last.item]).map((t) => (
                  <li key={t}>Last: {t}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => { repeat(); setCurrent("products"); }} disabled={!data} className={chip(false)}>Same order again</button>
                {known.name && (
                  <button type="button" onClick={() => { setAskName(true); setName(known.name); setCurrent("name"); }} className={chip(false)}>Change name</button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {current === "name" && (
        <input ref={mainBox} type="text" aria-label="Customer name" placeholder="e.g. Asha Verma" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} className={`${inputClass} text-lg`} />
      )}

      {current === "products" && (
        <ProductTiles data={data} failed={productsFailed} sold={sold} lines={lines} onLines={setLines} text={text} onText={setText} showPrice={canSeePrices} inputRef={mainBox} onEnter={() => submit()} />
      )}

      {current === "delivery" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[["pickup", "Customer picks up", Store], ["deliver", "We deliver", Truck]].map(([key, label, Icon]) => (
              <button key={key} type="button" aria-pressed={delivery === key} onClick={() => {
                  setDelivery(key);
                  // their last address is the likely one
                  if (key === "deliver" && !address && known?.addresses.length) setAddress(known.addresses[0]);
                }}
                className={`flex flex-col items-center justify-center gap-2 min-h-[96px] rounded-xl border text-sm ${delivery === key ? "bg-orange-700 border-orange-700 text-white" : "bg-white border-gray-300 text-gray-700 hover:bg-stone-100"}`}>
                <Icon size={26} aria-hidden="true" />{label}</button>
            ))}
          </div>
          {delivery === "deliver" && (
            <>
              {known?.addresses.map((a) => (
                <button key={a} type="button" aria-pressed={address === a} onClick={() => setAddress(a)} className={`block w-full text-left rounded-lg border px-3 py-2 text-sm ${address === a ? "border-orange-600 bg-orange-50" : "border-gray-300 hover:bg-stone-100"}`}>
                  {a}
                </button>
              ))}
              <textarea aria-label="Delivery address" placeholder={known?.addresses.length ? "Or type a new address" : "Address (optional)"} value={known?.addresses.includes(address) ? "" : address} rows={2} maxLength={500} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
            </>
          )}
        </div>
      )}

      {current === "money" && (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-gray-700">
            Total amount (₹)
            <input ref={mainBox} type="number" inputMode="decimal" min={0} step="any" value={total} onChange={(e) => setOwnTotal(e.target.value)} className={`${inputClass} mt-1 text-2xl`} />
          </label>
          {sum !== "" && ownTotal !== null && ownTotal !== sum && (
            <button type="button" onClick={() => setOwnTotal(null)} className="text-sm text-orange-800 underline">Use the product prices: ₹{sum}</button>
          )}
          <div>
            <label htmlFor="quick-advance" className="block text-sm font-medium text-gray-700 mb-1">Advance paid (₹)</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {[["None", ""], ["Half", String(Math.round((Number(total) || 0) / 2))], ["Full", String(total)]].map(([label, value]) => (
                <button key={label} type="button" aria-pressed={advance === value} disabled={label !== "None" && !(Number(total) > 0)} onClick={() => setAdvance(value)} className={chip(advance === value)}>{label}</button>
              ))}
            </div>
            <input id="quick-advance" type="number" inputMode="decimal" min={0} step="any" placeholder="0" value={advance} onChange={(e) => setAdvance(e.target.value)} className={`${inputClass} text-lg`} />
          </div>
          <p className="text-sm text-gray-700">Still to collect: <b>{rupees(due)}</b></p>
        </div>
      )}

      {(current === "delivery" || current === "money") && soFar.length > 0 && (
        <dl aria-label="The order so far" className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2 text-sm space-y-1">
          {soFar.map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <dt className="w-20 shrink-0 text-gray-600">{label}</dt>
              <dd className="min-w-0 flex-1 text-gray-900 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* stays loaded from the start, so the name is already chosen at the last step */}
      <div className={last ? "grid gap-4 md:grid-cols-2 md:items-start md:gap-x-6" : "hidden"}>
        <div className="md:col-span-2">
          <OrderNumberField order={number} />
        </div>
        <div className="space-y-4 min-w-0">
        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">Expected delivery date <span className="font-normal text-gray-500">(optional)</span></p>
          <div className="flex flex-wrap gap-2 mb-2">
            <button type="button" aria-pressed={!date} onClick={() => setDate("")} className={chip(!date)}>No date</button>
            {DATES.map(([label, days]) => (
              <button key={label} type="button" aria-pressed={date === dayFromToday(days)} onClick={() => setDate(dayFromToday(days))} className={chip(date === dayFromToday(days))}>{label}</button>
            ))}
          </div>
          <input type="date" aria-label="Pick another date" min={dayFromToday(0)} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </div>
        <label className="block text-sm font-medium text-gray-700">
          Notes <span className="font-normal text-gray-500">(optional, only your shop sees them)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} className={`${inputClass} mt-2 font-normal md:h-32`} />
        </label>
        </div>
        <div className="space-y-4 min-w-0">
        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">Order executive</p>
          <ExecutivePicker shopId={shopId} value={executive} preferred={defaultExecutive} onChange={setExecutive} />
        </div>
        <dl className="rounded-lg border border-stone-200 divide-y divide-stone-100 text-sm">
          {summary.map(([step, label, value]) => (
            <div key={step} className="flex items-start gap-2 px-3 py-2">
              <dt className="w-20 shrink-0 text-gray-600">{label}</dt>
              <dd className="min-w-0 flex-1 text-gray-900 break-words">{value}</dd>
              <button type="button" onClick={() => setCurrent(step)} aria-label={`Change ${label.toLowerCase()}`} className="text-orange-800 underline">Change</button>
            </div>
          ))}
        </dl>
        </div>
      </div>

      </div>
      </div>
      </div>

      <div className="shrink-0 border-t border-gray-100 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 px-4 sm:px-6 py-3 flex items-center gap-2">
        {at > 0 && <button type="button" onClick={back} className="px-4 min-h-[44px] rounded-md border hover:bg-gray-100">Back</button>}
        {at === 0 && <button type="button" onClick={onFullForm} className="min-h-[44px] text-sm text-gray-600 underline">Full form</button>}
        <span className="flex-1" />
        {skippable && (
          <button
            type="button"
            onClick={() => {
              if (current === "name") setName("");
              else {
                setDelivery("pickup");
                setAddress("");
              }
              setCurrent(steps[at + 1]);
            }}
            className="px-4 min-h-[44px] rounded-md text-gray-700 hover:bg-gray-100"
          >
            Skip
          </button>
        )}
        <button
          type="submit"
          ref={nextButton}
          disabled={saving || (current === "phone" && customer === "loading")}
          className="px-6 min-h-[44px] rounded-md bg-orange-700 text-white font-medium hover:bg-orange-800 disabled:opacity-60"
        >
          {saving ? "Creating..." : last ? "Create order" : "Next"}
        </button>
      </div>
    </ModalShell>
  );
};

export default QuickOrder;
