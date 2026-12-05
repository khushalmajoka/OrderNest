import { findSimilar, isArchived } from "./similarProducts";

const families = [
  { _id: "1", name: "Wooden Frame", sizes: [{ active: true }] },
  { _id: "2", name: "Metal Frames", sizes: [{ active: true }] },
  { _id: "3", name: "Coffee Mug", sizes: [{ active: false }] },
];

test("the same name is found, ignoring case and spaces", () => {
  expect(findSimilar("  wooden   frame ", families).same._id).toBe("1");
});

test("similar names are listed, plural and one typing slip included", () => {
  const { same, similar } = findSimilar("Wooden Framez", families);
  expect(same).toBeNull();
  expect(similar.map((f) => f._id)).toEqual(["1", "2"]);
});

test("the product being edited is not compared with itself", () => {
  expect(findSimilar("Wooden Frame", families, "1").same).toBeNull();
});

test("a very short text finds nothing", () => {
  expect(findSimilar("w", families)).toEqual({ same: null, similar: [] });
});

test("archived means every size is switched off", () => {
  expect(isArchived(families[2])).toBe(true);
  expect(isArchived(families[0])).toBe(false);
  expect(isArchived({ sizes: [] })).toBe(false);
});
