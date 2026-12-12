// "New order": one question at a time, and it opens with the N key
import { click, cleanup, render, button, settle, query, type, submit } from "./dom";
import axios from "axios";
import QuickOrder from "../features/orders/components/QuickOrder";
import NewOrder from "../features/orders/components/NewOrder";
import { customerFrom, soldCounts, openNewOrder } from "../features/orders/utils/newOrder";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn(), isCancel: () => false }));
jest.mock("react-hot-toast", () => ({ success: jest.fn(), error: jest.fn() }));
jest.mock("../common/components/ExecutivePicker", () => function Picker({ value, onChange }) {
  const { useEffect } = require("react");
  useEffect(() => {
    if (!value) onChange("Owner");
  });
  return null;
});
jest.mock("../common/components/CreateOrderModal", () => () => <p>the full form</p>);
jest.mock("@mui/x-date-pickers/AdapterDateFns", () => ({ AdapterDateFns: class {} }));
jest.mock("@mui/x-date-pickers/LocalizationProvider", () => ({ LocalizationProvider: ({ children }) => children }));

const toast = require("react-hot-toast");

const products = [
  { _id: "p1", family: "f1", name: "Frame", sizeLabel: "8 x 10", price: 300, categories: ["c1"] },
  { _id: "p2", family: "f1", name: "Frame", sizeLabel: "12 x 18", price: 700, categories: ["c1"] },
  { _id: "p3", family: "f2", name: "Mug", price: 250, categories: [] },
];
const earlier = [
  { _id: "o1", phone: "9876543210", customerName: "Asha", address: "12 MG Road", createdAt: "2026-12-01", balance: 100, status: "Delivered", item: "Mug", lines: [{ product: "p3", name: "Mug", quantity: 2 }] },
];
let found;

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.setItem("token", "t");
  found = [];
  axios.get.mockImplementation((url, options) =>
    Promise.resolve({ data: url.includes("/products") ? { products, categories: [{ _id: "c1", name: "Frames" }] } : { orders: options?.params?.search ? found : [] } })
  );
  axios.post.mockImplementation((url, body) => Promise.resolve({ data: { order: { ...body, orderId: "A-1", _id: "n" } } }));
});
afterEach(async () => {
  await cleanup();
  await settle(20);
});

const text = () => document.body.textContent;
const next = () => submit(query("form"));
const open = async () => {
  const onCreated = jest.fn();
  await render(<QuickOrder shop={{ _id: "s1", name: "Shop" }} onClose={jest.fn()} onCreated={onCreated} onFullForm={jest.fn()} />);
  await settle(20);
  return onCreated;
};
const phone = async (number) => {
  await type(query('input[type="tel"]'), number);
  await settle(20);
};

test("a new customer: phone, name, products, delivery, money, then create", async () => {
  const onCreated = await open();
  await next();
  expect(toast.error).toHaveBeenCalledWith("Please enter a 10-digit mobile number.");
  await phone("+91 98765 00000");
  expect(text()).toContain("New customer.");
  await next();
  expect(text()).toContain("Step 2 of 6");
  await click(button("Skip"));
  await next();
  expect(toast.error).toHaveBeenLastCalledWith("Please tap a product, or type its name.");
  await click(button(/^Frame2 sizes/));
  await click(button(/^12 x 18/));
  await click(button("One more Frame (12 x 18)"));
  await click(button("Landscape"));
  await next();
  await click(button("We deliver"));
  await type(query("textarea"), "5 Park Street");
  await next();
  expect(query('input[type="number"]').value).toBe("1400");
  await click(button("Half"));
  await next();
  await click(button("Tomorrow"));
  await next();
  await settle(20);
  const body = axios.post.mock.calls[0][1];
  expect(body).toMatchObject({ phone: "9876500000", customerName: "", item: "Frame (12 x 18)", total: "1400", advance: "700", address: "5 Park Street", orderExecutive: "Owner" });
  expect(body.lines).toEqual([{ product: "p2", quantity: 2, note: "Landscape", unitPrice: 700 }]);
  expect(body.expectedDeliveryDate).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(onCreated).toHaveBeenCalled();
  expect(text()).toContain("A-1");
  expect(query('a[target="_blank"]').href).toContain("wa.me/919876500000");
  await click(button("New order"));
  expect(text()).toContain("Step 1 of");
});

test("a returning customer: the name is not asked, and the last order can be repeated", async () => {
  found = earlier;
  await open();
  await phone("9876543210");
  expect(text()).toContain("Asha");
  expect(text()).toContain("₹100 still due");
  expect(text()).toContain("Step 1 of 5");
  await click(button("Same order again"));
  expect(query('[aria-label="Quantity of Mug"]').value).toBe("2");
  await next();
  await click(button("We deliver"));
  expect(button("12 MG Road").getAttribute("aria-pressed")).toBe("true");
  await next();
  expect(query('input[type="number"]').value).toBe("500");
  await click(button("Full"));
  await next();
  await next();
  await settle(20);
  expect(axios.post.mock.calls[0][1]).toMatchObject({ customerName: "Asha", address: "12 MG Road", advance: "500", item: "Mug" });
});

test("a product that is not listed is used as typed, and the total is typed", async () => {
  await open();
  await phone("9876500001");
  await next();
  await next();
  await type(query('input[type="search"]'), "Wooden tray");
  await next();
  await next();
  await next();
  expect(toast.error).toHaveBeenLastCalledWith("Please enter the total amount.");
  await type(query('input[type="number"]'), "450");
  await next();
  await click(button("Change total"));
  expect(text()).toContain("Still to collect");
});

test("N opens New order, but not while typing", async () => {
  const account = { role: "admin", name: "Owner" };
  await render(
    <>
      <input aria-label="box" />
      <NewOrder shop={{ _id: "s1" }} account={account} />
    </>
  );
  const press = async (target) => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }));
    await settle(30);
  };
  await press(query('[aria-label="box"]'));
  expect(query('[role="dialog"]')).toBeNull();
  await press(document.body);
  expect(text()).toContain("Customer's phone number");
  await click(button("Full form"));
  await settle(30);
  expect(text()).toContain("the full form");
});

test("the + button and the bar's button open it; staff without the right see neither", async () => {
  await render(<NewOrder shop={{ _id: "s1" }} account={{ role: "staff", permissions: [] }} />);
  expect(button("New order")).toBeFalsy();
  await cleanup();
  await render(<NewOrder shop={{ _id: "s1" }} account={{ role: "admin" }} />);
  openNewOrder();
  await settle(30);
  expect(query('[role="dialog"]')).toBeTruthy();
});

test("what earlier orders tell about a number", () => {
  expect(customerFrom(earlier, "9999999999")).toBeNull();
  expect(customerFrom(earlier, "9876543210")).toMatchObject({ name: "Asha", count: 1, addresses: ["12 MG Road"], due: 100 });
  expect(soldCounts(earlier)).toEqual({ p3: 1 });
});

test("the phone's Back button goes back one step", async () => {
  await open();
  await phone("9876500002");
  await next();
  expect(text()).toContain("Step 2 of");
  window.history.back();
  await settle(50);
  expect(text()).toContain("Step 1 of");
});

test("clicking a choice leaves the cursor where it was, so Enter still means Next", async () => {
  await open();
  await phone("9876500003");
  await next();
  await next();
  const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  button(/^Mug/).dispatchEvent(press);
  expect(press.defaultPrevented).toBe(true);
});

test("the window fits the part of the screen above the keyboard", async () => {
  window.visualViewport = { height: 420, offsetTop: 0, addEventListener: jest.fn(), removeEventListener: jest.fn() };
  await open();
  expect(query('[role="presentation"]').style.height).toBe("420px");
  delete window.visualViewport;
});
