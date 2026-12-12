import { cleanPhone } from "./phone";

test.each([
  ["+91 98765 43210", "9876543210"],
  ["+91-98765-43210", "9876543210"],
  ["919876543210", "9876543210"],
  ["0091 98765 43210", "9876543210"],
  ["098765 43210", "9876543210"],
  ["091 98765 43210", "9876543210"],
  ["98765 43210", "9876543210"],
  // a real number that starts with 91 stays as it is
  ["9198765432", "9198765432"],
  // one digit too many while typing: dropped, as before
  ["98765432105", "9876543210"],
  ["91987654321", "9198765432"],
  // still being typed
  ["98765", "98765"],
  ["", ""],
])("%s is kept as %s", (typed, kept) => {
  expect(cleanPhone(typed)).toBe(kept);
});
