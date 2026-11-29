// Shop settings and staff, with records written straight into the database,
// including shops and staff as older versions of the app saved them.
const { get, post, put, del, freshIp } = require("./helpers");
const { need, TEST_KEY, DEVELOPER } = require("../lib/env");

const jwt = need("jsonwebtoken");
const bcrypt = need("bcryptjs");
const { ObjectId } = need("mongodb");

const id = (n) => `dddddddddddddddddddddd${String(n).padStart(2, "0")}`;
const [OLD, FULL, NOSHOP, DEV, S_OLD, S_ODD, S_NEW, ORPHAN] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [SHOP_OLD, SHOP_FULL, GONE] = [20, 21, 99].map(id);
const NOW = Math.floor(Date.now() / 1000);
const token = (userId) => jwt.sign({ userId, iat: NOW - 100 }, TEST_KEY, { expiresIn: "7d" });
const oid = (hex) => new ObjectId(hex);

const PASS = "pass-word-1";
const HASH = bcrypt.hashSync(PASS, 10);

const owner = (_id, name, email, extra = {}) => ({ _id: oid(_id), name, email, password: HASH, role: "admin", emailVerified: true, __v: 0, ...extra });
const staffer = (_id, username, shop, extra = {}) => ({ _id: oid(_id), name: username, email: `${username}@staff.invalid`, username, password: HASH, role: "staff", shopId: oid(shop), ...extra });

const world = {
  db: async (db) => {
    await db.collection("users").insertMany([
      // as the first version of the app saved an account: no role, no defaults
      { _id: oid(OLD), name: "Old Owner", email: "old@example.test", password: HASH, shopId: oid(SHOP_OLD) },
      owner(FULL, "Asha", "asha@example.test", { shopId: oid(SHOP_FULL) }),
      owner(NOSHOP, "New", "new@example.test"),
      owner(DEV, "Dev", DEVELOPER),
      staffer(S_OLD, "oldstaff", SHOP_OLD),
      staffer(S_ODD, "oddstaff", SHOP_OLD, {
        permissions: { createOrders: true, editOrders: 1 },
        active: true,
        passwordChange: { status: "approved", approvedUntil: new Date("2026-01-01"), requestedAt: new Date("2025-12-31") },
      }),
      staffer(S_NEW, "newstaff", SHOP_FULL, { passwordChange: { status: "requested", requestedAt: new Date("2026-10-01") } }),
      staffer(ORPHAN, "orphan", GONE),
    ]);
    await db.collection("shops").insertMany([
      { _id: oid(SHOP_OLD), name: "Old Prints", phone: "9876543210", category: "Printing", owner: oid(OLD), catalog: { enabled: true, token: "secret-link-token" } },
      {
        _id: oid(SHOP_FULL), name: "Asha Prints", phone: "9876543210", category: "Printing", owner: oid(FULL), address: "",
        isSetupComplete: true, totalOrderCount: 12, dailyOrderCounts: { "20261001": 3 }, statusColors: {}, needsReview: {},
        whatsappMessages: { en: {} }, slipFields: { logo: false }, hiddenStatuses: [], somethingOld: "kept", __v: 0,
      },
    ]);
  },
};

const who = { old: OLD, full: FULL, noshop: NOSHOP, dev: DEV, sold: S_OLD, sodd: S_ODD, snew: S_NEW, orphan: ORPHAN };
const as = (name) => token(who[name]);
const shopOf = (name, person, status = 200, extra = {}) => get(name, `/api/shop/${who[person]}`, { as: as(person), status, ...extra });
const set = (name, what, body, person = "old", status = 200, extra = {}) => put(name, `/api/shop/settings/${what}`, body, { as: as(person), status, ...extra });
const profile = { name: "Old Prints", phone: "9876543210", category: "Printing" };

const shops = {
  name: "seeded shop and staff: settings",
  steps: [
    freshIp(),
    world,
    shopOf("old shop of an old account", "old"),
    shopOf("full shop with empty groups", "full"),
    shopOf("old staff sees the shop", "sold"),
    shopOf("staff with odd powers", "sodd"),
    shopOf("staff of a shop that is gone", "orphan", 404),
    shopOf("owner without a shop", "noshop", 404),
    get("not your id", `/api/shop/${FULL}`, { as: as("old"), status: 403 }),
    get("not an id", "/api/shop/abc", { as: as("old"), status: 403 }),
    get("trailing slash", `/api/shop/${OLD}/`, { as: as("old") }),
    get("no login", `/api/shop/${OLD}`, { status: 401 }),

    set("colours on an old shop", "status-colors", { statusColors: { Delivered: { color: "green", enabled: false } } }),
    set("colours: choice is text", "status-colors", { statusColors: { Pending: "yellow" } }, "old", 400),
    set("colours: choice is null", "status-colors", { statusColors: { Pending: null } }, "old", 400),
    set("colours: list", "status-colors", { statusColors: [] }, "old", 400),
    set("colours: null switch", "status-colors", { statusColors: {}, master: null }, "old", 400),
    set("colours: all switches off", "status-colors", { statusColors: {}, master: false, row: false, strip: false }),
    set("colours: switches kept", "status-colors", { statusColors: {} }),
    shopOf("empty colours are not shown", "old"),
    set("statuses: not texts", "statuses", { hiddenStatuses: [1] }, "old", 400),
    set("statuses: unknown", "statuses", { hiddenStatuses: ["Pending", "Nope"] }, "old", 400),
    set("whatsapp question: none", "whatsapp-prompt", { statuses: [] }),
    set("columns: only the id", "table-columns", { columns: [] }),
    set("columns: all", "table-columns", { columns: ["updatedAt", "createdAt", "address", "orderId"] }),
    set("slip: fields is a list", "slip", { fields: [] }, "old", 400),
    set("slip: note is null", "slip", { fields: {}, note: null }, "old", 400),
    set("slip: note is a number", "slip", { fields: {}, note: 5 }, "old", 400),
    set("slip: 200 with spaces", "slip", { fields: { amount: true, logo: true }, note: `  ${"x".repeat(196)}  ` }),
    set("slip: Hindi note", "slip", { fields: {}, note: " धन्यवाद \n" }),
    set("messages: a language that is a text", "whatsapp-messages", { messages: { en: "x" } }, "old", 400),
    set("messages: unknown status", "whatsapp-messages", { messages: { en: { Nope: "x" } } }, "old", 400),
    set("messages: not text", "whatsapp-messages", { messages: { en: { Pending: 5 } } }, "old", 400),
    set("messages: empty tag", "whatsapp-messages", { messages: { en: { Pending: "a {} b" } } }, "old", 400),
    set("messages: braces inside braces", "whatsapp-messages", { messages: { en: { Pending: "{{name}} }" } } }),
    set("messages: nothing but empty", "whatsapp-messages", { messages: { en: { Pending: " " }, hi: {} } }),
    set("messages: several", "whatsapp-messages", { messages: { hinglish: { Delivered: "Dhanyavaad {name}", Pending: "{orderId} {status} {link} {shop}" } } }),
    set("profile: missing everything", "profile", {}, "old", 400),
    set("profile: name is a number", "profile", { ...profile, name: 5 }, "old", 400),
    set("profile: long name", "profile", { ...profile, name: "x".repeat(101) }, "old", 400),
    set("profile: short phone", "profile", { ...profile, phone: "12345" }, "old", 400),
    set("profile: phone with brackets", "profile", { ...profile, phone: " +91 (141) 234-5678 " }),
    set("profile: two pluses", "profile", { ...profile, phone: "++919876543210" }, "old", 400),
    set("profile: Hindi digits", "profile", { ...profile, phone: "९८७६५४३२१०" }, "old", 400),
    set("profile: long category", "profile", { ...profile, category: "x".repeat(61) }, "old", 400),
    set("profile: address is a number", "profile", { ...profile, address: 1 }, "old", 400),
    set("profile: long address", "profile", { ...profile, address: "x".repeat(301) }, "old", 400),
    set("profile: null address and logo", "profile", { ...profile, address: null, logo: null }),
    set("profile: logo is a number", "profile", { ...profile, logo: 1 }, "old", 400),
    set("profile: svg logo", "profile", { ...profile, logo: "data:image/svg+xml;base64,AAAA" }, "old", 400),
    set("profile: huge logo", "profile", { ...profile, logo: `data:image/png;base64,${"A".repeat(310 * 1024)}` }, "old", 400),
    set("profile: big logo that fits", "profile", { ...profile, name: "आशा प्रिंट्स", logo: `data:image/jpeg;base64,${"A".repeat(100000)}` }),
    set("profile: extra fields are ignored", "profile", { ...profile, owner: FULL, totalOrderCount: 999, catalog: null }),
    set("needs review: 60", "needs-review", { enabled: true, days: 60 }),
    set("needs review: 61", "needs-review", { enabled: true, days: 61 }, "old", 400),
    set("needs review: 0", "needs-review", { enabled: true, days: 0 }, "old", 400),
    set("needs review: text days", "needs-review", { enabled: true, days: "5" }, "old", 400),
    set("needs review: nothing sent", "needs-review", {}, "old", 400),
    { ...set("needs review: 7.0", "needs-review", undefined), rawBody: '{"enabled":true,"days":7.0}' },
    set("picture note: on", "share-picture", { productNote: true }),
    set("owner without a shop", "share-picture", { productNote: true }, "noshop", 404),
    set("owner without a shop, bad input", "share-picture", {}, "noshop", 400),
    set("staff may not", "share-picture", { productNote: true }, "sold", 403),
    post("setup: already has one (old account)", "/api/shop/setup", profile, { as: as("old"), status: 400 }),
    post("setup: by staff", "/api/shop/setup", profile, { as: as("sold"), status: 403 }),
    post("setup: zero as name", "/api/shop/setup", { ...profile, name: 0 }, { as: as("noshop"), status: 400 }),
    post("setup: number as name", "/api/shop/setup", { ...profile, name: 7 }, { as: as("noshop"), status: 400 }),
    post("setup: with empty logo", "/api/shop/setup", { ...profile, logo: "", address: " Road " }, { as: as("noshop"), status: 201 }),
    shopOf("the new shop", "noshop"),
    shopOf("old shop at the end", "old"),
  ],
};

const rav = (suffix = "") => `/api/staff/${S_OLD}${suffix}`;
const add = (name, body, status = 201, person = "old") => post(name, "/api/staff", body, { as: as(person), status });
const person = (username, extra = {}) => ({ name: "Meena", username, password: PASS, ...extra });
const mine = (name, path, body, from, status = 200) => post(name, `/api/staff/me/${path}`, body, { as: as(from), status });

const staff = {
  name: "seeded shop and staff: staff",
  steps: [
    freshIp(),
    world,
    get("list with old staff", "/api/staff", { as: as("old") }),
    get("list with trailing slash", "/api/staff/", { as: as("old") }),
    get("owner without a shop", "/api/staff", { as: as("noshop"), status: 404 }),
    get("staff may not list", "/api/staff", { as: as("sold"), status: 403 }),
    put("old staff: nothing to change", rav(), {}, { as: as("old") }),
    put("old staff: the same name", rav(), { name: "oldstaff" }, { as: as("old") }),
    put("old staff: one power", rav(), { permissions: { shareSlip: "yes", viewAmounts: 0 } }, { as: as("old") }),
    put("odd powers made clean", `/api/staff/${S_ODD}`, { permissions: { createOrders: true, editOrders: true } }, { as: as("old") }),
    put("powers as text", rav(), { permissions: "all" }, { as: as("old") }),
    put("powers null", rav(), { permissions: null }, { as: as("old"), status: 500 }),
    put("name null", rav(), { name: null }, { as: as("old"), status: 400 }),
    put("active null", rav(), { active: null }, { as: as("old"), status: 400 }),
    put("good name, bad active: nothing saved", rav(), { name: "Changed", active: "no" }, { as: as("old"), status: 400 }),
    put("everything at once", rav(), { name: " Ravi ", active: false, permissions: { manageProducts: true } }, { as: as("old") }),
    put("an owner is not staff", `/api/staff/${OLD}`, { name: "x" }, { as: as("old"), status: 404 }),
    put("staff of another shop", `/api/staff/${S_NEW}`, { name: "x" }, { as: as("old"), status: 404 }),
    put("not an id", "/api/staff/abc/password", { password: "x" }, { as: as("old"), status: 400 }),
    put("not an id, good password", "/api/staff/abc/password", { password: "long-enough-1" }, { as: as("old"), status: 400 }),
    put("password: number", rav("/password"), { password: 123456789 }, { as: as("old"), status: 400 }),
    put("password: 73", rav("/password"), { password: "x".repeat(73) }, { as: as("old"), status: 400 }),
    put("password set, old staff", rav("/password"), { password: "x".repeat(72) }, { as: as("old") }),
    put("password set ends a request", `/api/staff/${S_NEW}/password`, { password: "next-password-2" }, { as: as("full") }),

    add("username too short", person("ab"), 400),
    add("username too long", person("a".repeat(31)), 400),
    add("username with Hindi", person("रवि123"), 400),
    add("username number", person(12345), 400),
    add("name of spaces", person("meena", { name: "   " }), 400),
    add("username of an owner shop's staff", person("NewStaff"), 400),
    add("made-up email already used", person("old"), 201),
    add("powers null", person("meena", { permissions: null }), 500),
    add("no powers sent", person("meena")),
    add("powers as list", person("sunil", { permissions: [true] })),
    add("owner without a shop", person("someone"), 404, "noshop"),
    get("list again", "/api/staff", { as: as("old") }),

    post("approve: nothing asked", rav("/password-request/approve"), {}, { as: as("old"), status: 400 }),
    mine("ask: old staff", "password-request", {}, "sodd"),
    post("approve", `/api/staff/${S_ODD}/password-request/approve`, {}, { as: as("old") }),
    mine("change after approval", "password", { currentPassword: PASS, newPassword: "next-password-2" }, "sodd"),
    mine("owner may not ask", "password-request", {}, "old", 403),
    mine("owner may not change", "password", {}, "old", 403),
    mine("staff of a gone shop asks", "password-request", {}, "orphan"),
    del("remove", rav(), { as: as("old") }),
    del("remove: not an id", "/api/staff/abc", { as: as("old"), status: 400 }),
    get("history", "/api/activity?kind=staff&limit=100", { as: as("old") }),
    get("history of the other shop", "/api/activity?kind=staff", { as: as("full") }),
  ],
};

const full = {
  name: "seeded shop and staff: twenty staff at most",
  steps: [
    freshIp(),
    world,
    { db: (db) => db.collection("users").insertMany(Array.from({ length: 18 }, (_, i) => staffer(id(40 + i), `extra${i}`, SHOP_OLD))) },
    add("one too many", person("meena"), 400),
    del("make room", rav(), { as: as("old") }),
    add("now it fits", person("meena")),
    add("full again", person("sunil"), 400),
  ],
};

const guesses = {
  name: "seeded shop and staff: guessing the current password",
  steps: [
    freshIp(),
    world,
    { db: (db) => db.collection("users").updateOne({ _id: oid(S_OLD) }, { $set: { passwordChange: { status: "approved", approvedUntil: new Date(Date.now() + 3600000) } } }) },
    ...Array.from({ length: 10 }, (_, i) => mine(`wrong ${i + 1}`, "password", { currentPassword: "no-no-no-no", newPassword: "next-password-2" }, "sold", 400)),
    mine("stopped", "password", { currentPassword: PASS, newPassword: "next-password-2" }, "sold", 429),
    freshIp(),
    mine("another address may", "password", { currentPassword: PASS, newPassword: "next-password-2" }, "sold"),
  ],
};

const dev = (shop) => ({ "x-dev-shop": shop });
const developer = {
  name: "seeded shop and staff: developer inside a shop",
  steps: [
    freshIp(),
    world,
    get("sees that shop", `/api/shop/${DEV}`, { as: as("dev"), headers: dev(SHOP_OLD) }),
    set("changes a setting", "share-picture", { productNote: false }, "dev", 200, { headers: dev(SHOP_OLD) }),
    post("adds staff", "/api/staff", person("helper"), { as: as("dev"), headers: dev(SHOP_OLD), status: 201 }),
    put("changes staff", rav(), { active: false }, { as: as("dev"), headers: dev(SHOP_OLD) }),
    post("cannot ask as staff", "/api/staff/me/password-request", {}, { as: as("dev"), headers: dev(SHOP_OLD), status: 403 }),
    post("cannot set up again", "/api/shop/setup", profile, { as: as("dev"), headers: dev(SHOP_OLD), status: 400 }),
    get("shop that is gone", `/api/shop/${DEV}`, { as: as("dev"), headers: dev(GONE), status: 404 }),
    set("the header does nothing for others", "share-picture", { productNote: true }, "full", 200, { headers: dev(SHOP_OLD) }),
    get("history says developer", "/api/activity", { as: as("old") }),
  ],
};

module.exports = [shops, staff, full, guesses, developer];
