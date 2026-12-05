import { cleanName, nameProblem, isOwnNameAnswer, confirmOwnName } from "./customerName";

test("spaces are tidied", () => {
  expect(cleanName("  Asha   Rao ")).toBe("Asha Rao");
  expect(cleanName(null)).toBe("");
});

test("an empty name is fine", () => {
  expect(nameProblem("")).toBeNull();
  expect(nameProblem("   ")).toBeNull();
});

test("a real name is fine, in any language", () => {
  expect(nameProblem("Asha Rao")).toBeNull();
  expect(nameProblem("आशा राव")).toBeNull();
  expect(nameProblem("D'Souza-Smith")).toBeNull();
});

test("digits and signs are refused", () => {
  expect(nameProblem("Asha 2")).toMatch(/only have letters/);
});

test("placeholders and one-letter names are refused", () => {
  expect(nameProblem("NA")).toMatch(/real name/);
  expect(nameProblem("n/a")).toMatch(/real name/);
  expect(nameProblem("pata nahi")).toMatch(/real name/);
  expect(nameProblem("A")).toMatch(/real name/);
  expect(nameProblem("xxxx")).toMatch(/real name/);
});

test("the own-name answer is recognised and asks once", () => {
  const error = { response: { data: { code: "OWN_NAME", message: "Same as the owner." } } };
  expect(isOwnNameAnswer(error)).toBe(true);
  expect(isOwnNameAnswer({ response: { data: { code: "OTHER" } } })).toBe(false);
  expect(isOwnNameAnswer(undefined)).toBe(false);
  const ask = jest.spyOn(window, "confirm").mockReturnValue(true);
  expect(confirmOwnName(error)).toBe(true);
  expect(ask.mock.calls[0][0]).toContain("Same as the owner.");
  ask.mockRestore();
});
