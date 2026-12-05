import { can, isAdmin } from "./permissions";

test("an admin can do everything", () => {
  expect(can({ role: "admin" }, "managePrices")).toBe(true);
  expect(isAdmin({ role: "admin" })).toBe(true);
});

test("staff can do only what is switched on", () => {
  const staff = { role: "staff", permissions: { viewAmounts: true } };
  expect(can(staff, "viewAmounts")).toBe(true);
  expect(can(staff, "managePrices")).toBe(false);
  expect(isAdmin(staff)).toBe(false);
});

test("nobody logged in can do nothing", () => {
  expect(can(null, "viewAmounts")).toBe(false);
  expect(isAdmin(undefined)).toBe(false);
});
