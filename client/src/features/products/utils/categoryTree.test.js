import { categoriesOf, orderCategories, withSubCategories } from "./categoryTree";

test("a product's categories come from the list, or from the older single one", () => {
  expect(categoriesOf({ categories: ["a", "b"], category: "z" })).toEqual(["a", "b"]);
  expect(categoriesOf({ category: "z" })).toEqual(["z"]);
  expect(categoriesOf({})).toEqual([]);
  expect(categoriesOf(null)).toEqual([]);
});

const list = [
  { _id: "w", name: "Wooden", parent: "f" },
  { _id: "f", name: "Frames" },
  { _id: "m", name: "Mugs" },
  { _id: "lost", name: "Lost", parent: "gone" },
];

test("a category is followed by the ones inside it, with full labels", () => {
  const ordered = orderCategories(list);
  expect(ordered.map((c) => c.label)).toEqual(["Frames", "Frames › Wooden", "Mugs", "Lost"]);
  expect(ordered.map((c) => c.depth)).toEqual([0, 1, 0, 0]);
});

test("a chip for a top category covers what is inside it", () => {
  const ordered = orderCategories(list);
  expect([...withSubCategories(ordered, "f")].sort()).toEqual(["f", "w"]);
  expect([...withSubCategories(ordered, "m")]).toEqual(["m"]);
});
