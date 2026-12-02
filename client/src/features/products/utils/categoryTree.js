// A category can sit inside one other category (one level only). A product can be in
// several categories. These helpers keep the screens (Products, product form, catalog)
// reading them the same way.

// The categories of a product (ids). "category" is the older single one.
export const categoriesOf = (product) =>
  product?.categories?.length ? product.categories : product?.category ? [product.category] : [];

// Display order: a category, then the ones inside it. "label" is the full name ("Frames › Wooden"),
// "depth" is 0 or 1. A category whose parent is unknown is shown as a top-level one.
export const orderCategories = (categories) => {
  const ids = new Set(categories.map((c) => c._id));
  const inside = (c) => Boolean(c.parent) && ids.has(c.parent);
  const list = [];
  categories
    .filter((c) => !inside(c))
    .forEach((top) => {
      list.push({ ...top, parent: undefined, label: top.name, depth: 0 });
      categories
        .filter((c) => inside(c) && c.parent === top._id)
        .forEach((sub) => list.push({ ...sub, label: `${top.name} › ${sub.name}`, depth: 1 }));
    });
  return list;
};

// A top-level category and everything inside it (a chip for it shows all of them)
export const withSubCategories = (ordered, id) => new Set([id, ...ordered.filter((c) => c.parent === id).map((c) => c._id)]);
