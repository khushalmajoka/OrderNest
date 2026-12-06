// Product categories: made, renamed, moved, deleted and filled by the admin only.
// A category can sit inside one other category (one level only, e.g. Frames > Wooden).
// A product can be in several categories. A category never changes an order, and
// deleting one never deletes a product.
const mongoose = require("mongoose");
const Category = require("../models/Category");
const Product = require("../models/Product");
const Family = require("../models/ProductFamily");
const { catsOf } = require("../utils/familyCategories");
const { ensureFamiliesForShop } = require("../utils/productFamilies");
const { logActivity } = require("../utils/activity");

const MAX_CATEGORIES = 100;
const MAX_MOVE = 1000;
const MAX_PRODUCT_CATEGORIES = 10;

const cleanName = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
const keyOf = (name) => name.toLowerCase();
const isId = (id) => mongoose.Types.ObjectId.isValid(id);

const shown = (id, name, parent) => ({ _id: id, name, ...(parent ? { parent } : {}) });

// Is this a good place (the category it sits inside) for a category? "category" is null for a new one.
// Returns { error } or { value: id | null, name }.
const checkParent = async (req, category, sent) => {
  if (sent === null || sent === undefined || sent === "") return { value: null };
  const bad = { error: "Please choose a valid category to put it inside." };
  if (typeof sent !== "string" || !isId(sent)) return bad;
  const parent = await Category.findOne({ _id: sent, shop: req.shop._id }).select("name parent").lean();
  if (!parent) return bad;
  if (category && String(parent._id) === String(category._id)) return { error: "A category cannot be inside itself." };
  if (parent.parent) return { error: "A sub-category cannot have its own sub-categories." };
  if (category && (await Category.exists({ shop: req.shop._id, parent: category._id }))) {
    return { error: "This category has sub-categories, so it cannot go inside another one." };
  }
  return { value: parent._id, name: parent.name };
};

// POST /api/products/categories   { name, parent? }
exports.createCategory = async (req, res, next) => {
  try {
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ message: "Please enter the category name." });
    if ((await Category.countDocuments({ shop: req.shop._id })) >= MAX_CATEGORIES) {
      return res.status(400).json({ message: `A shop can have up to ${MAX_CATEGORIES} categories.` });
    }
    const parent = await checkParent(req, null, req.body?.parent);
    if (parent.error) return res.status(400).json({ message: parent.error });
    let category;
    try {
      category = await Category.create({ shop: req.shop._id, name, nameKey: keyOf(name), ...(parent.value ? { parent: parent.value } : {}) });
    } catch (err) {
      if (err.code === 11000) return res.status(400).json({ message: "A category with this name already exists." });
      throw err;
    }
    logActivity(req, {
      kind: "product",
      action: "category.create",
      targetLabel: name,
      summary: parent.value ? `Added category ${name} inside ${parent.name}` : `Added category ${name}`,
    });
    res.status(201).json({ category: shown(category._id, category.name, category.parent) });
  } catch (error) {
    return next(error);
  }
};

// PUT /api/products/categories/:id   { name?, parent? }   (parent: an id, or null for the top level)
exports.renameCategory = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Category not found" });
    const category = await Category.findOne({ _id: req.params.id, shop: req.shop._id });
    if (!category) return res.status(404).json({ message: "Category not found" });
    const sentName = req.body?.name;
    const name = sentName === undefined ? category.name : cleanName(sentName);
    if (!name || (sentName === undefined && !(req.body && "parent" in req.body))) return res.status(400).json({ message: "Please enter the category name." });
    const moving = req.body && "parent" in req.body;
    const parent = moving ? await checkParent(req, category, req.body.parent) : { value: category.parent || null };
    if (parent.error) return res.status(400).json({ message: parent.error });
    const nameChanged = name !== category.name;
    const parentChanged = String(parent.value || "") !== String(category.parent || "");
    if (!nameChanged && !parentChanged) {
      return res.status(200).json({ category: shown(category._id, name, category.parent), changed: false });
    }
    if (nameChanged) {
      const dup = await Category.findOne({ shop: req.shop._id, nameKey: keyOf(name), _id: { $ne: category._id } });
      if (dup) return res.status(400).json({ message: "A category with this name already exists." });
    }
    const old = category.name;
    const oldParent = category.parent ? await Category.findById(category.parent).select("name").lean() : null;
    category.name = name;
    category.nameKey = keyOf(name);
    category.parent = parent.value || undefined;
    await category.save();
    if (nameChanged) {
      logActivity(req, {
        kind: "product",
        action: "category.rename",
        targetLabel: name,
        summary: `Renamed category ${old} to ${name}`,
        changes: [{ field: "Name", from: old, to: name }],
      });
    }
    if (parentChanged) {
      logActivity(req, {
        kind: "product",
        action: "category.parent",
        targetLabel: name,
        summary: parent.value ? `Put category ${name} inside ${parent.name}` : `Made category ${name} a top-level category`,
        changes: [{ field: "Inside", from: oldParent?.name || "(top level)", to: parent.name || "(top level)" }],
      });
    }
    res.status(200).json({ category: shown(category._id, name, category.parent), changed: true });
  } catch (error) {
    return next(error);
  }
};

// writes the categories of products: the list, and the first of them in "category" (older servers)
const saveLists = (items) =>
  items.length
    ? Family.collection.bulkWrite(
        items.map(({ id, list }) => ({
          updateOne: {
            filter: { _id: id },
            update: list.length
              ? { $set: { categories: list.map((c) => new mongoose.Types.ObjectId(c)), category: new mongoose.Types.ObjectId(list[0]) } }
              : { $set: { categories: [] }, $unset: { category: "" } },
          },
        }))
      )
    : null;

// DELETE /api/products/categories/:id
// Its products stay (taken out of it); its sub-categories become top-level categories.
exports.deleteCategory = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Category not found" });
    const category = await Category.findOne({ _id: req.params.id, shop: req.shop._id });
    if (!category) return res.status(404).json({ message: "Category not found" });
    await ensureFamiliesForShop(req.shop._id); // products made the old way join their product first
    const id = String(category._id);
    const inIt = await Family.find({ shop: req.shop._id, $or: [{ category: category._id }, { categories: category._id }] })
      .select("category categories")
      .lean();
    await saveLists(inIt.map((f) => ({ id: f._id, list: catsOf(f).filter((c) => c !== id) })));
    // the old place of the category (before products had sizes inside them)
    await Product.updateMany({ shop: req.shop._id, category: category._id }, { $unset: { category: 1 } }, { timestamps: false });
    await Category.updateMany({ shop: req.shop._id, parent: category._id }, { $unset: { parent: 1 } }, { timestamps: false });
    await category.deleteOne();
    const n = inIt.length;
    logActivity(req, {
      kind: "product",
      action: "category.delete",
      targetLabel: category.name,
      summary: `Deleted category ${category.name} (${n} product${n === 1 ? "" : "s"} taken out of it)`,
    });
    res.status(200).json({ deleted: true, productsMoved: n });
  } catch (error) {
    return next(error);
  }
};

// POST /api/products/move   { ids: [productId...], category: categoryId | null, mode?: "replace" | "add" }
// replace (the default): the product is in that category only (null = in none).
// add: the category is added to the ones the product already has.
exports.moveProducts = async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(String))] : [];
    if (!ids.length) return res.status(400).json({ message: "Please choose at least one product." });
    if (ids.length > MAX_MOVE || !ids.every(isId)) return res.status(400).json({ message: "These products cannot be moved." });
    const add = req.body.mode === "add";

    let target = null;
    if (req.body.category !== null && req.body.category !== undefined && req.body.category !== "") {
      if (!isId(req.body.category)) return res.status(400).json({ message: "Please choose a category." });
      target = await Category.findOne({ _id: req.body.category, shop: req.shop._id });
      if (!target) return res.status(400).json({ message: "Please choose a category." });
    }
    if (add && !target) return res.status(400).json({ message: "Please choose a category." });
    // The ids are products (families); the id of a size also works (its product is moved).
    // Only this shop's products are touched; "updatedAt" is left alone.
    const sizes = await Product.find({ shop: req.shop._id, _id: { $in: ids } }).select("family").lean();
    if (sizes.some((p) => !p.family)) await ensureFamiliesForShop(req.shop._id);
    const sizeFamilies = sizes.some((p) => !p.family)
      ? (await Product.find({ shop: req.shop._id, _id: { $in: ids } }).select("family").lean()).map((p) => p.family)
      : sizes.map((p) => p.family);
    const familyIds = [...new Set([...ids, ...sizeFamilies.filter(Boolean).map(String)])];
    const families = await Family.find({ shop: req.shop._id, _id: { $in: familyIds } }).select("category categories").lean();
    const targetId = target ? String(target._id) : null;
    const tooMany = [];
    const items = families.map((f) => {
      const have = catsOf(f);
      let list;
      if (!add) list = targetId ? [targetId] : [];
      else list = have.includes(targetId) ? have : [...have, targetId];
      if (list.length > MAX_PRODUCT_CATEGORIES) tooMany.push(f._id);
      return { id: f._id, list };
    });
    if (tooMany.length) return res.status(400).json({ message: `A product can be in up to ${MAX_PRODUCT_CATEGORIES} categories.` });
    await saveLists(items);
    const n = families.length;
    if (n) {
      const where = target ? target.name : "Uncategorized";
      logActivity(req, {
        kind: "product",
        action: "category.move",
        targetLabel: where,
        summary: add ? `Added ${n} product${n === 1 ? "" : "s"} to ${where}` : `Moved ${n} product${n === 1 ? "" : "s"} to ${where}`,
      });
    }
    res.status(200).json({ moved: n });
  } catch (error) {
    return next(error);
  }
};
