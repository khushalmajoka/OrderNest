// Products, "from old orders", tidy sizes, pictures and the catalog, with
// records as older versions of the app saved them, and awkward input.
const { get, post, put, del, freshIp } = require("./helpers");
const { need, TEST_KEY, DEVELOPER } = require("../lib/env");

const jwt = need("jsonwebtoken");
const { ObjectId, Binary, Int32 } = need("mongodb");

const id = (n) => `eeeeeeeeeeeeeeeeeeeeee${String(n).padStart(2, "0")}`;
const [OWNER, DEV, SHOP, CAT, CAT2, P1, P2, P3, P4, IMG1, IMG2, FAM, SIZE] = [1, 2, 10, 20, 21, 30, 31, 32, 33, 40, 41, 50, 51].map(id);
const NOW = Math.floor(Date.now() / 1000);
const token = (userId) => jwt.sign({ userId, iat: NOW - 100 }, TEST_KEY, { expiresIn: "7d" });
const as = token(OWNER);
const oid = (hex) => new ObjectId(hex);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(30, 9)]);
const JPG = jpg.toString("base64");
const at = (day) => new Date(`2026-01-${day}T00:00:00Z`);

const world = {
  db: async (db) => {
    await db.collection("users").insertMany([
      { _id: oid(OWNER), name: "Owner", email: "owner@example.test", password: "x", role: "admin", emailVerified: true, shopId: oid(SHOP) },
      { _id: oid(DEV), name: "Dev", email: DEVELOPER, password: "x", role: "admin", emailVerified: true },
    ]);
    await db.collection("shops").insertOne({ _id: oid(SHOP), name: "Old Prints", phone: "9876543210", category: "Printing", owner: oid(OWNER), logo: "data:image/png;base64,AAAA" });
    await db.collection("categories").insertMany([
      { _id: oid(CAT), shop: oid(SHOP), name: "Frames", nameKey: "frames" },
      { _id: oid(CAT2), shop: oid(SHOP), name: "Gifts", nameKey: "gifts" },
    ]);
    // sizes saved before they lived inside products: no family, notes and pictures on the size
    const old = (_id, name, sizeLabel, extra) => ({ _id: oid(_id), shop: oid(SHOP), name, sizeLabel, nameKey: `${name.toLowerCase()}|${sizeLabel.toLowerCase()}`, ...extra });
    await db.collection("products").insertMany([
      old(P1, "Frame", "8 x 10 inch", { size: { kind: "dimensions", length: 8, breadth: 10, dimUnit: "inch" }, price: 200, notes: "Teak", category: oid(CAT), images: [oid(IMG1)], createdAt: at("01"), updatedAt: at("01") }),
      old(P2, "frame ", "12 x 18 inch", { size: { kind: "dimensions", length: 12, breadth: 18, dimUnit: "inch" }, priceUnit: "sq ft", notes: "Glass", images: [oid(IMG2)], createdAt: at("02"), updatedAt: at("02") }),
      old(P3, "Mug", "", { createdAt: at("03"), updatedAt: at("03") }),
      old(P4, "Poster", "18 x 12 inch", { size: { kind: "dimensions", length: 18, breadth: 12, dimUnit: "inch" }, price: 90, active: true, createdAt: at("04"), updatedAt: at("04") }),
    ]);
    await db.collection("productfamilies").insertOne({ _id: oid(FAM), shop: oid(SHOP), name: "Old Family", nameKey: "old family", createdAt: at("01"), updatedAt: at("01") });
    await db.collection("products").insertOne({ _id: oid(SIZE), shop: oid(SHOP), family: oid(FAM), name: "Old Family", nameKey: "old family|", createdAt: at("01"), updatedAt: at("01") });
    await db.collection("productimages").insertMany([IMG1, IMG2].map((_id, i) => ({ _id: oid(_id), shop: oid(SHOP), product: oid(i ? P2 : P1), contentType: "image/jpeg", full: new Binary(jpg), thumb: new Binary(jpg), createdAt: at("01"), updatedAt: at("01") })));
  },
};

const send = (name, method, path, body, status = 200) => method(name, path, body, { as, status });
const see = (name, query = "") => get(name, `/api/products${query}`, { as });
const family = (name, body, status = 201, extra = {}) => post(name, "/api/products/families", body, { as, status, ...extra });
const add = (name, body, status = 201) => send(name, post, "/api/products", body, status);
const size = (name, productId, body, status = 200) => send(name, put, `/api/products/${productId}`, body, status);

const old = {
  name: "seeded products: older records",
  steps: [
    freshIp(),
    world,
    see("grouped when first listed", "?archived=1"),
    see("search in notes of the product", "?search=glass"),
    see("search twice in the address", "?search=frame&search=glass"),
    see("limit of nonsense", "?limit=abc"),
    see("limit below 1", "?limit=-5"),
    get("see an old picture", `/api/products/images/${IMG2}`, { as }),
    get("tidy plan", "/api/products/tidy-sizes", { as }),
    send("tidy it", post, "/api/products/tidy-sizes", { ids: [P4] }),
    size("save an old size unchanged", SIZE, {}),
    size("save it again", SIZE, {}),
    send("tick the old family", put, `/api/products/families/${FAM}`, { inCatalog: true }),
    send("same again", put, `/api/products/families/${FAM}`, { inCatalog: true, name: "Old Family" }),
    send("capitals only", put, `/api/products/families/${FAM}`, { name: "OLD family" }),
    see("after", "?archived=1"),
  ],
};

const oldLinks = {
  name: "seeded products: an older record used before it was grouped",
  steps: [
    freshIp(),
    world,
    send("picture added through a size", post, `/api/products/${P2}/images`, { full: JPG, thumb: JPG }, 201),
    see("after"),
    freshIp(),
    { db: async (db) => db.collection("products").updateOne({ _id: oid(P3) }, { $unset: { family: 1 } }) },
    size("a size without a family is edited", P3, { price: 10, notes: "White", category: CAT2 }),
    del("delete a category", `/api/products/categories/${CAT}`, { as }),
    see("after delete", "?archived=1"),
  ],
};

const movedOld = {
  name: "seeded products: move and remove pictures of older records",
  steps: [
    freshIp(),
    world,
    del("remove a picture", `/api/products/images/${IMG1}`, { as }),
    see("after"),
  ],
};
const movedFirst = {
  name: "seeded products: move older records",
  steps: [freshIp(), world, send("move by size id", post, "/api/products/move", { ids: [P3, P1, P1], category: CAT2 }), see("after")],
};

const awkward = {
  name: "seeded products: awkward input",
  steps: [
    freshIp(),
    world,
    see("group first"),
    send("category: number as name", post, "/api/products/categories", { name: 2026 }, 201),
    send("category: long name with spaces", post, "/api/products/categories", { name: `  ${"ab ".repeat(40)}` }, 201),
    send("category: Hindi", post, "/api/products/categories", { name: "फोटो फ्रेम" }, 201),
    family("number as name", { name: 55, notes: 77 }),
    family("list as name", { name: ["a", "b"] }),
    family("Hindi name and size", { name: " फोटो  फ्रेम ", sizes: [{ size: { kind: "text", text: " बड़ा " }, price: "0" }] }),
    family("row is a list", { name: "List Row", sizes: [[]] }),
    family("row is text", { name: "Bad", sizes: ["x"] }, 400),
    family("numbers as text", { name: "Numbers", sizes: [{ size: { kind: "dimensions", length: "0x10", breadth: " 5.5555 ", height: "" }, price: "1e3" }, { size: { kind: "weight", weight: "2.0004", weightUnit: "ton" }, price: 10.005 }] }),
    family("unknown kind", { name: "Kind", sizes: [{ size: { kind: "volume" } }] }),
    family("size is text", { name: "Text Size", sizes: [{ size: "big" }] }),
    family("height of zero", { name: "H", sizes: [{ size: { kind: "dimensions", length: 1, breadth: 2, height: 0 } }] }, 400),
    family("weight too small", { name: "W", sizes: [{ size: { kind: "weight", weight: 0.0001 } }] }, 400),
    family("price too high", { name: "P", sizes: [{ price: 1000001 }] }, 400),
    family("price null", { name: "Null price", sizes: [{ price: null }] }),
    family("unit null", { name: "U", sizes: [{ priceUnit: null }] }, 400),
    family("weight and dimensions", {
      name: "Both",
      sizes: [{ size: { kind: "weight", weight: 1500, weightUnit: "g" }, priceUnit: "g", price: 0.1 }, { size: { kind: "dimensions", length: 3, breadth: 3, height: 3, dimUnit: "ft" }, priceUnit: "sq m" }],
      inCatalog: true,
      category: CAT,
    }, 201, { save: (b, c) => { c.both = b.family._id; c.bothSize = b.sizes[0]._id; } }),
    add("add: price text", { name: "Add One", price: " 12.345 " }),
    add("add: with notes of zero", { name: "Add Two", notes: 0 }),
    add("add: to the same product", { name: "ADD one", size: { kind: "text", text: "XL" } }),
    add("add: category unknown", { name: "Add Three", category: id(99) }, 400),
    add("add: family number", { family: 5, name: "x" }, 400),
    size("edit: name null keeps it", P3, { name: null, price: 5 }, 400),
    size("edit: empty name", P3, { name: "  " }, 400),
    size("edit: everything", P3, { name: "Big Mug", size: { kind: "weight", weight: 1 }, price: 99.999, priceUnit: "dozen", notes: "New", category: CAT, active: false }),
    size("edit: price null", P3, { price: null }),
    size("edit: category off", P3, { category: null, notes: "" }),
    send("move: numbers", post, "/api/products/move", { ids: [1] }, 400),
    send("move: unknown ids", post, "/api/products/move", { ids: [id(99)], category: CAT }),
    send("move: too many", post, "/api/products/move", { ids: Array.from({ length: 1001 }, (_, i) => i.toString(16).padStart(24, "0")) }, 400),
    send("catalog: phone is null", put, "/api/catalog-settings", { phone: null }, 400),
    send("catalog: nothing", put, "/api/catalog-settings", {}),
    send("catalog: switches as text", put, "/api/catalog-settings", { enabled: "yes", showPrices: 1 }),
    send("catalog: on with prices", put, "/api/catalog-settings", { enabled: true, showPrices: true, phone: "0141-2345678" }),
    send("catalog: show many", post, "/api/catalog-settings/products", { ids: [FAM, id(99)], show: true }),
    send("catalog: show: ids not text", post, "/api/catalog-settings/products", { ids: [5], show: true }, 400),
    get("catalog: settings", "/api/catalog-settings", { as, save: (b, c) => (c.link = b.token) }),
    freshIp(),
    get("catalog: public page", (c) => `/api/catalog/${c.link}`),
    // pictures read as leniently as the Node server reads them
    send("picture: spaces and no padding", post, `/api/products/${FAM}/images`, { full: `data:image/jpeg;base64,${JPG.replace(/=/g, "").replace(/(.{8})/g, "$1\n ")}`, thumb: `${JPG}AAAA` }, 201),
    send("picture: other letters", post, `/api/products/${FAM}/images`, { full: `${JPG}!`, thumb: JPG }, 400),
    send("picture: number", post, `/api/products/${FAM}/images`, { full: 5, thumb: JPG }, 400),
    send("picture: webp and png", post, `/api/products/${FAM}/images`, { full: Buffer.from("RIFF0000WEBPVP8 ....").toString("base64"), thumb: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString("base64") }, 201),
    send("order: ids not a list", put, `/api/products/${FAM}/images/order`, { ids: "x" }, 400),
    see("everything", "?archived=1&limit=500"),
    get("history", "/api/activity?kind=product&limit=100", { as }),
  ],
};

const ITEMS = [
  "Frame 12x18", "12 by 18 frame", "FRAMES (12-18)", "frame 18 x 12 inch", "5 12 18 frame", "frame 12 18", "12x18x2 box", "boxes 12x18x2",
  "Cake 1 kg", "cakes 1kg", "2 kg cake", "500 gms sweets", "sweets 500 g", "Resin 8×11 + Frame 4x6", "resin 8*11", "4 sachet", "sachet 4 pcs",
  "LED frame size 8x10", "led Frames 8 X 10 cm", "mdf-cutout 3x3 ft", "MDF Cutouts 3x3 feet", "photo of mug", "mug photo", "glass", "glasses", "lens",
  "candies", "cookies", "dress", "buses", "watches", "dishes", "keyring ka", "ke ring", "x", "12", "!!", "अ", "फोटो फ्रेम 8x10", "फोटो फ्रेम 10x8",
  "Album, big", "album / big", "A4 print", "a4 prints", "T-shirt", "t-shirts", "- banner -", "banner for and", "1.5 x 2.50 ft banner", "banner 2.5x1.5 ft",
  "Photo Stand", "photo-stand", "Photo", "photo_stand", "Photo (stand)", "10 pics photo", "Zebra", "apple", "Apple Juice", "apple_juice",
];

const suggestions = {
  name: "seeded products: suggestions from old orders",
  steps: [
    freshIp(),
    world,
    {
      db: async (db) => {
        const orders = ITEMS.flatMap((item, i) => [i, i + 1, i + 2].slice(0, 1 + (i % 3)).map((n, k) => ({ orderId: `o-${i}-${k}`, shop: oid(SHOP), item, total: [100, 100, "250", 0, 99.5, "abc"][n % 6] })));
        orders.push({ orderId: "with-lines", shop: oid(SHOP), item: "From The List", total: 5, lines: [{ product: oid(P1), quantity: new Int32(1) }] });
        orders.push({ orderId: "empty", shop: oid(SHOP), item: "" }, { orderId: "none", shop: oid(SHOP) }, { orderId: "num", shop: oid(SHOP), item: 4545 });
        await db.collection("orders").insertMany(orders);
      },
    },
    get("two or more", "/api/products/from-orders", { as }),
    get("all", "/api/products/from-orders?min=1", { as, save: (b, c) => (c.items = b.suggestions.slice(0, 20).map((s) => ({ name: s.name, size: s.size, price: s.usualPrice }))) }),
    post("add twenty of them", "/api/products/from-orders", (c) => ({ items: c.items }), { as, status: 201 }),
    get("what is left", "/api/products/from-orders?min=1", { as }),
    send("add: a bad one among them", post, "/api/products/from-orders", { items: [{ name: "Fine" }, { name: "x".repeat(150), price: -1 }] }, 400),
    send("add: text in the list", post, "/api/products/from-orders", { items: ["x"] }, 400),
    send("add: too many", post, "/api/products/from-orders", { items: Array(301).fill({ name: "a" }) }, 400),
    {
      db: async (db) => {
        const base = (name, length, breadth, extra) => ({ shop: oid(SHOP), name, size: { kind: "dimensions", length, breadth, dimUnit: "inch" }, sizeLabel: `${length} x ${breadth} inch`, priceUnit: "piece", active: true, nameKey: `${name.toLowerCase()}|${length} x ${breadth} inch`, ...extra });
        await db.collection("products").insertMany([
          base("banner x", 6, 3, { price: 40 }),
          base("Banner X", 3, 6, { active: false, nameKey: "banner x|3 x 6 inch" }),
          base("apple", 9, 2, {}),
          base("Apple_stand", 9, 2, {}),
          base("Apple stand", 9, 2, {}),
          base("Zed", 9, 2, { height: 1 }),
        ]);
      },
    },
    get("tidy plan", "/api/products/tidy-sizes", { as, save: (b, c) => (c.tidy = b.plan.map((p) => p._id)) }),
    post("tidy all", "/api/products/tidy-sizes", (c) => ({ ids: [...c.tidy, "nonsense"] }), { as }),
    send("tidy: not texts", post, "/api/products/tidy-sizes", { ids: [1] }, 400),
    see("after tidy", "?archived=1&limit=500"),
  ],
};

module.exports = [old, oldLinks, movedOld, movedFirst, awkward, suggestions];
