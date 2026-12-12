// Opening "New order" from anywhere, and telling the page under it that one was made
export const OPEN_NEW_ORDER = "ordernest:new-order";
export const ORDER_CREATED = "ordernest:order-created";

// preset.number: a paper slip number to fill in (a click event has none)
export const openNewOrder = (preset) => window.dispatchEvent(new CustomEvent(OPEN_NEW_ORDER, { detail: preset?.number }));
export const announceOrder = (order) => window.dispatchEvent(new CustomEvent(ORDER_CREATED, { detail: order }));

export const lastTen = (phone) => String(phone || "").replace(/\D/g, "").slice(-10);

// What we already know about a phone number, from its earlier orders
export const customerFrom = (orders, phone) => {
  const own = (orders || [])
    .filter((o) => lastTen(o.phone) === phone)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  if (!own.length) return null;
  const addresses = [...new Set(own.map((o) => String(o.address || "").trim()).filter(Boolean))].slice(0, 3);
  return {
    name: own.map((o) => String(o.customerName || "").trim()).find(Boolean) || "",
    count: own.length,
    last: own[0],
    addresses,
    due: own.reduce((sum, o) => sum + (o.status === "Cancelled" ? 0 : Number(o.balance) || 0), 0),
  };
};

// The last few customers (the list comes newest first), one row per number
export const recentCustomers = (orders, most = 4) => {
  const seen = new Map();
  for (const o of orders || []) {
    const phone = lastTen(o.phone);
    if (!/^[6-9]\d{9}$/.test(phone)) continue;
    const name = String(o.customerName || "").trim();
    if (!seen.has(phone)) seen.set(phone, { phone, name });
    else if (!seen.get(phone).name) seen.get(phone).name = name;
  }
  return [...seen.values()].slice(0, most);
};

// { productId: how many recent orders had it }, to show the most sold first
export const soldCounts = (orders) => {
  const counts = {};
  for (const order of orders || []) {
    for (const line of order.lines || []) {
      if (line.product) counts[line.product] = (counts[line.product] || 0) + 1;
    }
  }
  return counts;
};
