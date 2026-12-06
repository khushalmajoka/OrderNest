// The categories of a product (family), as ids in text form. The first one is the main one.
// New products keep a list ("categories") and, for an older server, the first one in "category".
// A product made before the list existed has only "category".
exports.catsOf = (family) =>
  (family?.categories?.length ? family.categories : family?.category ? [family.category] : []).map(String);
