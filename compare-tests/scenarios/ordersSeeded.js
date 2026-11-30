// Orders, with records as older versions of the app saved them, awkward input,
// and the cases where Node and Java could easily drift apart: dates, number
// formats, sorting, order numbers and what staff may not see.
const { get, post, put, del, freshIp, day } = require("./helpers");
const { need, TEST_KEY, DEVELOPER } = require("../lib/env");

const jwt = need("jsonwebtoken");
const { ObjectId, Int32, Double } = need("mongodb");

const id = (n) => `ffffffffffffffffffffff${String(n).padStart(2, "0")}`;
const [OWNER, DEV, STAFF, BLIND, SHOP, OTHER_OWNER, OTHER, P1, P2, P3] = [1, 2, 3, 4, 10, 5, 11, 20, 21, 22].map(id);
const O = (n) => id(30 + n);
const NOW = Math.floor(Date.now() / 1000);
const token = (userId) => jwt.sign({ userId, iat: NOW - 100 }, TEST_KEY, { expiresIn: "7d" });
const oid = (hex) => new ObjectId(hex);
const at = (d) => new Date(`${d}T10:00:00Z`);
const plain = (d) => new Date(`${d}T00:00:00Z`);

const stamp = day(0).replace(/-/g, "");

const world = {
  db: async (db) => {
    await db.collection("users").insertMany([
      { _id: oid(OWNER), name: "Owner", email: "owner@example.test", password: "x", role: "admin", emailVerified: true, shopId: oid(SHOP) },
      { _id: oid(DEV), name: "Dev", email: DEVELOPER, password: "x", role: "admin", emailVerified: true },
      { _id: oid(OTHER_OWNER), name: "Other", email: "other@example.test", password: "x", role: "admin", emailVerified: true, shopId: oid(OTHER) },
      { _id: oid(STAFF), name: "कमल", username: "kamal", email: "kamal@staff.invalid", password: "x", role: "staff", shopId: oid(SHOP), active: true, permissions: { createOrders: true, editOrders: true, deleteOrders: true, viewAmounts: true } },
      { _id: oid(BLIND), name: "Blind", username: "blind", email: "blind@staff.invalid", password: "x", role: "staff", shopId: oid(SHOP), active: true, permissions: { createOrders: true, editOrders: true } },
    ]);
    await db.collection("shops").insertMany([
      { _id: oid(SHOP), name: "Old Prints", phone: "9876543210", category: "Printing", owner: oid(OWNER), needsReview: { days: new Int32(2) } },
      { _id: oid(OTHER), name: "Second", phone: "9000000000", category: "Printing", owner: oid(OTHER_OWNER) },
    ]);
    await db.collection("products").insertMany([
      { _id: oid(P1), shop: oid(SHOP), name: "Frame", sizeLabel: "8 x 10 inch", nameKey: "frame|8 x 10 inch", price: new Double(199.5), priceUnit: "piece", active: true },
      { _id: oid(P2), shop: oid(SHOP), name: "Mug", nameKey: "mug|" },
      { _id: oid(P3), shop: oid(SHOP), name: "Old Thing", sizeLabel: "", nameKey: "old thing|", price: new Int32(40), active: false },
    ]);
    const order = (n, extra) => ({ _id: oid(O(n)), shop: oid(SHOP), userId: oid(OWNER), orderId: `OLD-${n}`, createdAt: at(`2025-09-0${n}`), updatedAt: at(`2025-10-0${n}`), ...extra });
    await db.collection("orders").insertMany([
      // the first version of the app: very few fields
      order(1, { item: "Frame", total: new Int32(100), orderExecutive: "Ravi" }),
      order(2, { item: "item 10", customerName: "  na ", phone: "98765-43210", total: new Double(10.5), balance: new Double(10.5), status: "Pending", orderExecutive: "  ravi ", expectedDeliveryDate: plain("2025-09-15") }),
      order(3, { item: "item 9", customerName: "ना", phone: "+91 9876543210", total: "50", balance: "50", status: "Dispatched", orderExecutive: "Ravi", expectedDeliveryDate: plain("2025-09-20") }),
      order(4, { item: "Item 2", customerName: "नीता", phone: "", total: new Int32(0), status: "Order Received", orderExecutive: "निशा", expectedDeliveryDate: null }),
      order(5, { item: "x", customerName: "निशा", orderExecutive: "Ravi2", total: new Int32(5), advance: new Int32(1), balance: new Int32(4), status: "Order Received", note: "kept", lines: [{ product: oid(P3), name: "Old Thing", quantity: new Int32(2), unitPrice: new Int32(35) }, { product: oid(P2), quantity: new Double(1.25) }] }),
      order(6, { item: "y", customerName: "xx", total: new Int32(7), status: "Ready to Dispatch/Pick-Up", expectedDeliveryDate: plain("2025-12-01"), reviewSnoozedUntil: null, orderExecutive: "कमल" }),
      order(7, { item: "z", customerName: "रमा", total: new Int32(7), status: "Pending", expectedDeliveryDate: plain("2025-12-02"), orderExecutive: "राम" }),
      order(8, { item: "w", customerName: "राम कुमार", total: new Int32(7), status: "In Progress", expectedDeliveryDate: plain(day(30)), orderExecutive: "रमा" }),
      { _id: oid(O(20)), shop: oid(OTHER), orderId: "OLD-2", item: "other shop", phone: "9876543210", total: new Int32(1), createdAt: at("2026-01-01"), updatedAt: at("2026-01-01") },
      { _id: oid(O(21)), shop: oid(id(99)), orderId: "ORPHAN", item: "no shop", phone: "9876543210", total: new Int32(1), createdAt: at("2026-01-02"), updatedAt: at("2026-01-02") },
    ]);
  },
};

const owner = token(OWNER);
const staff = token(STAFF);
const blind = token(BLIND);
const send = (name, method, path, body, status = 200, as = owner) => method(name, path, body, { as, status });
const make = (name, body, status = 201, as = owner, extra = {}) => post(name, "/api/orders/create", body, { as, status, ...extra });
const change = (name, n, body, status = 200, as = owner) => send(name, put, `/api/orders/${O(n)}`, body, status, as);
const look = (name, path, as = owner, status = 200) => get(name, path, { as, status });
const shop = (suffix = "") => `/api/orders/shop/${SHOP}${suffix}`;
const upload = (name, orders, status = 201) => post(name, "/api/orders/bulk-upload", { orders }, { as: owner, status });
const history = look("history", "/api/activity?kind=order&limit=100");

const reading = {
  name: "seeded orders: reading old records",
  steps: [
    freshIp(),
    world,
    look("list", shop()),
    look("list without amounts", shop("?sortBy=balance&totalMax=1&hasBalance=1"), blind),
    ...["item", "customerName", "orderExecutive", "orderId", "phone", "status"].map((f) => look(`sort ${f}`, shop(`?sortBy=${f}&sortDir=asc`))),
    look("sort twice", shop("?sortBy=item&sortBy=total&sortDir=asc")),
    look("sortDir twice", shop("?sortDir=asc&sortDir=asc")),
    look("overdue twice", shop("?overdue=1&overdue=1")),
    look("status twice", shop("?status=Pending&status=Dispatched")),
    look("search twice", shop("?search=item&search=10")),
    look("page far away", shop("?page=999999999999")),
    look("page with letters", shop("?page=2abc&limit=2xyz")),
    look("search Hindi", shop(`?search=${encodeURIComponent("नी")}`)),
    look("search special", shop(`?search=${encodeURIComponent("(+*.$^|\\")}`)),
    look("30 February", shop("?createdFrom=2025-02-30&createdTo=2025-09-05")),
    look("31 September", shop("?deliveryFrom=2025-09-31&deliveryTo=2025-12-01")),
    look("day 32", shop("?deliveryFrom=2025-09-32"), owner, 400),
    look("amount in hex", shop("?totalMin=0x5&totalMax=1e2")),
    look("amount infinity", shop("?totalMin=Infinity"), owner, 400),
    look("order numbers", shop("?orderNoFrom=1.5")),
    look("name missing", shop("?nameMissing=true")),
    look("no phone", shop("?noPhone=1")),
    look("summary", shop("/summary")),
    look("summary without amounts", shop("/summary"), blind),
    look("changes", shop("/changes")),
    look("executives", shop("/executives")),
    look("review", "/api/orders/review"),
    look("review without amounts", "/api/orders/review", blind),
    look("export", shop("/export")),
    look("export 0x2", shop("/export?limit=0x2&sortBy=item")),
    look("export empty limit", shop("/export?limit=")),
    look("export spaces", shop("/export?limit=%20"), owner, 400),
    look("export zero", shop("/export?limit=0"), owner, 400),
    look("export two limits", shop("/export?limit=1&limit=2"), owner, 400),
    freshIp(),
    post("track in two shops", "/api/orders/track", { orderId: "old-2", phone: 9876543210 }),
    post("track a shop that is gone", "/api/orders/track", { orderId: "orphan", phone: "9876543210" }),
    post("track without status", "/api/orders/track", { orderId: "OLD-1", phone: "9876543210" }),
    post("track a list", "/api/orders/track", { orderId: ["OLD-2"], phone: ["98765", "43210"] }),
    post("track nothing", "/api/orders/track", {}, { status: 400 }),
  ],
};

const names = {
  name: "seeded orders: clean old names",
  steps: [
    freshIp(),
    world,
    look("name check", shop("/name-check")),
    send("clear some", post, shop("/clear-names"), { keys: ["  NA ", "XX", "ना", "रमा"] }),
    send("clear again", post, shop("/clear-names"), { keys: ["na"] }),
    send("clear: not text", post, shop("/clear-names"), { keys: [1] }, 400),
    look("list", shop("?sortBy=orderId&sortDir=asc")),
    history,
  ],
};

const closing = {
  name: "seeded orders: close old orders",
  steps: [
    freshIp(),
    world,
    look("check", shop(`/close-check?basis=delivery&before=2025-09-21&statuses=Pending&statuses=Dispatched&statuses=Order%20Received`)),
    look("check in one", shop(`/close-check?basis=delivery&before=2025-09-21&statuses=,Pending,,Pending,Dispatched,Order%20Received,`)),
    look("check: two bases", shop("/close-check?basis=created&basis=updated&before=2026-01-01&statuses=Pending"), owner, 400),
    send("close: statuses not text", post, shop("/close-orders"), { basis: "created", before: "2026-01-01", statuses: [1], newStatus: "Cancelled", expectedCount: 0 }, 400),
    send("close: paid null", post, shop("/close-orders"), { basis: "created", before: "2026-01-01", statuses: "Pending", newStatus: "Cancelled", markPaid: null, expectedCount: 0 }, 400),
    send("close: count as text", post, shop("/close-orders"), { basis: "created", before: "2026-01-01", statuses: "Pending", newStatus: "Cancelled", expectedCount: "2" }, 400),
    send("close one, September", post, shop("/close-orders"), { basis: "created", before: "2025-09-03", statuses: "Order Received,Pending", newStatus: "Delivered", markPaid: true, expectedCount: 1 }),
    send("cancel the rest, paid ignored", post, shop("/close-orders"), { basis: "updated", before: "2026-01-01", statuses: ["Pending", "Dispatched", "Order Received", "In Progress"], newStatus: "Cancelled", markPaid: true, expectedCount: 5 }),
    send("nothing left", post, shop("/close-orders"), { basis: "updated", before: "2026-01-01", statuses: ["Pending"], newStatus: "Cancelled", expectedCount: 0 }),
    look("list", shop("?sortBy=orderId&sortDir=asc")),
    history,
  ],
};

const writing = {
  name: "seeded orders: creating with awkward input",
  steps: [
    freshIp(),
    world,
    make("empty status takes a number then fails", { total: 1, status: "" }, 400),
    make("null status", { total: 1, status: null }, 400),
    make("nulls", { total: 1, item: null, customerName: null, phone: null, address: null, orderExecutive: null, expectedDeliveryDate: null }),
    make("booleans", { total: 1, item: true, customerName: "Asha", orderExecutive: false }),
    make("phone is true", { total: 1, phone: true }, 400),
    make("total is true", { total: true }, 400),
    make("total as list", { total: [5] }, 400),
    make("money text", { total: "₹ 1,00,000.50", advance: " 0x10 " }),
    make("date with time and zone", { total: 1, expectedDeliveryDate: "2026-11-20T10:15:30+05:30" }),
    make("date of 30 February", { total: 1, expectedDeliveryDate: "2026-02-30" }),
    make("date with month 13", { total: 1, expectedDeliveryDate: "2026-13-01" }, 400),
    make("date as number", { total: 1, expectedDeliveryDate: 1798675200000 }),
    make("two products", { total: 479, lines: [{ product: P1, quantity: "2", unitPrice: "199.5", note: "  Land   scape " }, { product: P2, quantity: 0.125 }] }),
    make("no price typed", { total: 1, lines: [{ product: P1, quantity: 1, unitPrice: "" }] }),
    make("staff without amounts: product price used", { total: 900, lines: [{ product: P1, quantity: 1, unitPrice: 1 }, { product: P2, quantity: 1, unitPrice: 1 }] }, 201, blind),
    make("empty product list", { total: 1, item: "typed", lines: [] }),
    make("lines null", { total: 1, lines: null }, 400),
    make("archived product", { total: 1, lines: [{ product: P3, quantity: 1 }] }, 400),
    make("product of nobody", { total: 1, lines: [{ product: id(77), quantity: 1 }] }, 400),
    make("quantity zero", { total: 1, lines: [{ product: P1, quantity: 0 }] }, 400),
    make("quantity 4 decimals", { total: 1, lines: [{ product: P1, quantity: 1.2345 }] }, 400),
    make("price below zero", { total: 1, lines: [{ product: P1, quantity: 1, unitPrice: -1 }] }, 400),
    make("long note", { total: 1, lines: [{ product: P1, quantity: 1, note: "n".repeat(41) }] }, 400),
    make("note is an object", { total: 1, lines: [{ product: P1, quantity: 1, note: {} }] }, 400),
    make("twenty one products", { total: 1, lines: Array(21).fill({ product: P1, quantity: 1 }) }, 400),
    make("long product text is cut", { total: 1, lines: Array(20).fill({ product: P1, quantity: 1 }) }),
    // the shop already has the next number: it is skipped
    {
      db: async (db) => {
        const s = await db.collection("shops").findOne({ _id: oid(SHOP) });
        const total = s.totalOrderCount;
        const today = s.dailyOrderCounts[stamp];
        await db.collection("orders").insertMany(
          [1, 2, 3].map((n) => ({ _id: oid(id(60 + n)), shop: oid(SHOP), orderId: `ORD-${stamp}-${total + n}-${today + n}`, item: "taken", total: new Int32(1), createdAt: at("2026-01-01"), updatedAt: at("2026-01-01") }))
        );
      },
    },
    make("skips numbers in use", { total: 1 }),
    upload("upload", [
      { item: "a", orderExecutive: "Ravi", status: "" },
      { item: 0.5, customerName: null, address: null, phone: 9876543210, total: 3, expectedDeliveryDate: "2026-09-05", lines: "ignored" },
      { item: "b", orderId: "  mine-1 ", customerName: 77 },
      { item: "c", orderId: 12345, address: true },
    ]),
    upload("upload: rows that are not rows", ["text", null, 5, { item: 0, orderId: "old-1" }], 400),
    upload("upload: typed id in older case", [{ item: "again", orderId: "MINE-1" }], 400),
    post("upload: not a list", "/api/orders/bulk-upload", { orders: "x" }, { as: owner, status: 400 }),
    look("list", shop("?sortBy=createdAt&sortDir=asc&limit=200")),
    history,
  ],
};

const editing = {
  name: "seeded orders: editing old records",
  steps: [
    freshIp(),
    world,
    change("old order, same values: defaults appear", 1, { total: 100 }),
    change("old name and executive left alone", 5, { total: 5, advance: 1, customerName: "निशा", orderExecutive: "Ravi2" }),
    change("old product kept though archived", 5, { total: 5, lines: [{ product: P3, quantity: 3 }, { product: P2, quantity: 1.25, note: "Portrait" }] }),
    change("staff without amounts keeps old prices", 5, { total: 1, lines: [{ product: P3, quantity: 1, unitPrice: 1 }, { product: P1, quantity: 1 }] }, 200, blind),
    change("products removed", 5, { total: 5, lines: [], item: "typed again" }),
    change("nulls", 2, { total: 10.5, customerName: null, item: null, phone: null, orderExecutive: null }),
    change("status empty", 2, { total: 1, status: "" }, 400),
    change("status null", 2, { total: 1, status: null }, 400),
    change("date removed from an order without one", 4, { total: 0, expectedDeliveryDate: null }),
    change("September delivery date", 7, { total: 7, expectedDeliveryDate: "2026-09-09", status: "Completed" }),
    change("text money in old order", 3, { total: "60", advance: "10" }),
    change("old text amount, staff without amounts", 6, { total: 999, advance: 999, status: "Dispatched" }, 200, blind),
    change("list as body", 7, [1], 400),
    change("order of another shop", 20, { total: 1 }, 404),
    change("not found with products", 55, { total: 1, lines: [{ product: P1, quantity: 1 }] }, 404),
    send("several old statuses", post, "/api/orders/bulk-status", { ids: [O(1), O(2), O(3), O(4), O(20)], status: "Delivered" }),
    send("one old order without status", post, "/api/orders/bulk-status", { ids: [O(8)], status: "Pending" }, 200, blind),
    send("staff with amounts", post, "/api/orders/bulk-status", { ids: [O(7)], status: "Dispatched" }, 200, staff),
    send("not yet", post, "/api/orders/review-snooze", { ids: [O(6), O(6), O(20)] }),
    look("review after", "/api/orders/review"),
    del("delete an old order", `/api/orders/${O(4)}`, { as: owner }),
    del("delete one without a name", `/api/orders/${O(1)}`, { as: staff }),
    post("developer inside the shop creates", "/api/orders/create", { total: 3, item: "by dev" }, { as: token(DEV), headers: { "x-dev-shop": SHOP }, status: 201 }),
    put("developer inside the shop edits", `/api/orders/${O(7)}`, { total: 8 }, { as: token(DEV), headers: { "x-dev-shop": SHOP } }),
    look("list", shop("?sortBy=orderId&sortDir=asc")),
    history,
  ],
};

const limits = {
  name: "seeded orders: tracking and export limits",
  steps: [
    freshIp(),
    world,
    ...Array.from({ length: 16 }, (_, i) => look(`export ${i + 1}`, shop("/export?limit=1"), owner, i < 15 ? 200 : 429)),
    ...Array.from({ length: 31 }, (_, i) => post(`track ${i + 1}`, "/api/orders/track", { orderId: "OLD-1", phone: "9876543210" }, { status: i < 30 ? 200 : 429 })),
  ],
};

module.exports = [reading, names, closing, writing, editing, limits];
