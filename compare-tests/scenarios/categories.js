// Several categories for a product, and categories inside categories.
const { get, post, put, del, onboard, addStaff } = require("./helpers");

const GHOST = "0123456789abcdef01234567";
const cat = (name, key, parent, extra = {}) =>
  post(`category ${name}`, "/api/products/categories", (c) => ({ name, ...(parent ? { parent: c[parent] } : {}) }), {
    as: "admin",
    status: 201,
    save: (b, c) => (c[key] = b.category._id),
    ...extra,
  });
const family = (name, key, body, extra = {}) =>
  post(name, "/api/products/families", body, { as: "admin", status: 201, save: (b, c) => (c[key] = b.family._id), ...extra });

module.exports = [
  {
    name: "several categories and sub-categories",
    steps: [
      ...onboard(),
      cat("Frames", "frames"),
      cat("Albums", "albums"),
      cat("Wooden", "wooden", "frames"),
      cat("Metal", "metal", "frames"),
      post("sub: name taken in another category", "/api/products/categories", (c) => ({ name: "wooden", parent: c.albums }), { as: "admin", status: 400 }),
      post("sub: inside a sub-category", "/api/products/categories", (c) => ({ name: "Deep", parent: c.wooden }), { as: "admin", status: 400 }),
      post("sub: unknown parent", "/api/products/categories", { name: "Lost", parent: GHOST }, { as: "admin", status: 400 }),
      post("sub: bad parent", "/api/products/categories", { name: "Lost", parent: "x" }, { as: "admin", status: 400 }),
      post("sub: parent of the wrong kind", "/api/products/categories", { name: "Lost", parent: 5 }, { as: "admin", status: 400 }),
      get("list", "/api/products", { as: "admin" }),

      put("move a category with sub-categories", (c) => `/api/products/categories/${c.frames}`, (c) => ({ parent: c.albums }), { as: "admin", status: 400 }),
      put("move inside itself", (c) => `/api/products/categories/${c.wooden}`, (c) => ({ parent: c.wooden }), { as: "admin", status: 400 }),
      put("move inside a sub-category", (c) => `/api/products/categories/${c.wooden}`, (c) => ({ parent: c.metal }), { as: "admin", status: 400 }),
      put("move unknown parent", (c) => `/api/products/categories/${c.wooden}`, { parent: GHOST }, { as: "admin", status: 400 }),
      put("move to Albums", (c) => `/api/products/categories/${c.wooden}`, (c) => ({ parent: c.albums }), { as: "admin" }),
      put("same name keeps the parent", (c) => `/api/products/categories/${c.wooden}`, { name: "Wooden" }, { as: "admin" }),
      put("rename keeps the parent", (c) => `/api/products/categories/${c.wooden}`, { name: "Timber" }, { as: "admin" }),
      put("rename and move", (c) => `/api/products/categories/${c.wooden}`, (c) => ({ name: "Wooden", parent: c.frames }), { as: "admin" }),
      put("back to the top", (c) => `/api/products/categories/${c.wooden}`, { parent: null }, { as: "admin" }),
      put("inside Frames again", (c) => `/api/products/categories/${c.wooden}`, (c) => ({ parent: c.frames }), { as: "admin" }),
      put("nothing to change", (c) => `/api/products/categories/${c.wooden}`, {}, { as: "admin", status: 400 }),

      family("product in three categories", "wood", (c) => ({ name: "Wood Frame", categories: [c.frames, c.wooden, c.albums], sizes: [{ price: 100 }] })),
      family("same category twice", "twice", (c) => ({ name: "Twice", categories: [c.frames, c.frames], sizes: [{}] })),
      post("unknown category", "/api/products/families", { name: "Bad 1", categories: [GHOST], sizes: [{}] }, { as: "admin", status: 400 }),
      post("categories not a list", "/api/products/families", { name: "Bad 2", categories: "x", sizes: [{}] }, { as: "admin", status: 400 }),
      post("list of the wrong kind", "/api/products/families", { name: "Bad 3", categories: [5], sizes: [{}] }, { as: "admin", status: 400 }),
      post("bad id in the list", "/api/products/families", { name: "Bad 4", categories: ["nope"], sizes: [{}] }, { as: "admin", status: 400 }),
      family("older way: one category", "old", (c) => ({ name: "Old Style", category: c.albums, sizes: [{}] })),
      family("no category", "plain", { name: "Plain", sizes: [{}] }),
      post("more than ten", "/api/products/families", async () => ({ name: "Too Many", categories: Array.from({ length: 11 }, () => GHOST), sizes: [{}] }), { as: "admin", status: 400 }),

      put("edit: only Wooden", (c) => `/api/products/families/${c.wood}`, (c) => ({ categories: [c.wooden] }), { as: "admin" }),
      put("edit: two, order kept", (c) => `/api/products/families/${c.wood}`, (c) => ({ categories: [c.metal, c.wooden] }), { as: "admin" }),
      put("edit: notes only", (c) => `/api/products/families/${c.wood}`, { notes: "Teak" }, { as: "admin" }),
      put("edit: unknown category", (c) => `/api/products/families/${c.wood}`, { categories: [GHOST] }, { as: "admin", status: 400 }),
      put("edit: none", (c) => `/api/products/families/${c.wood}`, { categories: [] }, { as: "admin" }),
      put("edit: cleared with null", (c) => `/api/products/families/${c.old}`, { category: null }, { as: "admin" }),
      put("edit: list again", (c) => `/api/products/families/${c.wood}`, (c) => ({ categories: [c.frames, c.wooden, c.albums] }), { as: "admin" }),
      get("list after edits", "/api/products", { as: "admin", save: (b, c) => (c.woodSize = b.products.find((p) => p.name === "Wood Frame")._id) }),
      put("edit a size: the product's categories", (c) => `/api/products/${c.woodSize}`, (c) => ({ categories: [c.albums, c.metal], price: 100 }), { as: "admin" }),
      post("add a size with categories", "/api/products", (c) => ({ name: "Wood Frame", size: { kind: "text", text: "Huge" }, price: 5, categories: [c.frames] }), { as: "admin", status: 201 }),

      post("move: replace", "/api/products/move", (c) => ({ ids: [c.wood, c.twice], category: c.wooden }), { as: "admin" }),
      post("move: add", "/api/products/move", (c) => ({ ids: [c.wood, c.plain], category: c.metal, mode: "add" }), { as: "admin" }),
      post("move: add again", "/api/products/move", (c) => ({ ids: [c.wood], category: c.metal, mode: "add" }), { as: "admin" }),
      post("move: add needs a category", "/api/products/move", (c) => ({ ids: [c.wood], category: null, mode: "add" }), { as: "admin", status: 400 }),
      post("move: add unknown category", "/api/products/move", (c) => ({ ids: [c.wood], category: GHOST, mode: "add" }), { as: "admin", status: 400 }),
      post("move: add by size id", "/api/products/move", (c) => ({ ids: [c.woodSize], category: c.albums, mode: "add" }), { as: "admin" }),
      post("move: replace with none", "/api/products/move", (c) => ({ ids: [c.plain], category: null }), { as: "admin" }),
      ...addStaff("keeper", "keeper", { manageProducts: true }),
      post("staff cannot add to a category", "/api/products/move", (c) => ({ ids: [c.wood], category: c.metal, mode: "add" }), { as: "keeper", status: 403 }),
      post("staff cannot make a sub-category", "/api/products/categories", (c) => ({ name: "Staffed", parent: c.frames }), { as: "keeper", status: 403 }),
      post("staff product ignores categories", "/api/products/families", (c) => ({ name: "Staff Prod", categories: [c.frames], sizes: [{}] }), { as: "keeper", status: 201 }),

      cat("Gifts", "gifts"),
      cat("Mugs", "mugs", "gifts"),
      cat("Unused", "unused"),
      family("a mug", "mug", (c) => ({ name: "Cat Mug", categories: [c.mugs, c.unused], sizes: [{ price: 5 }] })),
      put("catalog on", "/api/catalog-settings", { enabled: true }, { as: "admin", save: (b, c) => (c.link = b.token || c.link) }),
      post("show the mug", "/api/catalog-settings/products", (c) => ({ ids: [c.mug], show: true }), { as: "admin" }),
      get("public catalog", (c) => `/api/catalog/${c.link}`),

      del("delete a category with sub-categories", (c) => `/api/products/categories/${c.frames}`, { as: "admin" }),
      get("list after the delete", "/api/products", { as: "admin" }),
      del("delete Albums", (c) => `/api/products/categories/${c.albums}`, { as: "admin" }),
      del("delete Wooden", (c) => `/api/products/categories/${c.wooden}`, { as: "admin" }),
      del("delete Metal", (c) => `/api/products/categories/${c.metal}`, { as: "admin" }),
      get("list at the end", "/api/products", { as: "admin" }),
      get("history", "/api/activity?limit=100", { as: "admin" }),
    ],
  },
];
