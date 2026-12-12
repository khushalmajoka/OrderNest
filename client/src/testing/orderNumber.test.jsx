// The Order number box: a shop's paper slip numbers
import { button, cleanup, click, fire, query, render, settle, type } from "./dom";
import axios from "axios";
import OrderNumberField, { useOrderNumber } from "../features/orders/components/OrderNumberField";
import NextOrderNumberCard from "../features/shop/components/NextOrderNumberCard";

jest.mock("axios", () => ({ get: jest.fn(), put: jest.fn(), isCancel: () => false }));
// the date library cannot be read by the test runner
jest.mock("../common/utils/dateUtils", () => ({ toDateString: () => "2026-12-12" }));
jest.mock("../common/components/ModalShell", () => ({ inputClass: "" }));
jest.mock("react-hot-toast", () => ({ success: jest.fn(), error: jest.fn() }));

let order;
const Host = () => {
  order = useOrderNumber();
  return <OrderNumberField order={order} />;
};

beforeEach(() => axios.get.mockResolvedValue({ data: { next: 600 } }));
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

const box = () => query('input[placeholder="Automatic"]');
// the number is locked until "Change" is pressed
const unlock = async () => click(button("Change"));

test("left alone it sends nothing; a higher number is sent as it is", async () => {
  await render(<Host />);
  await settle(10);
  expect(box()).toBeFalsy();
  expect(document.body.textContent).toContain("600");
  await unlock();
  expect(box().value).toBe("600");
  expect(order.fields()).toEqual({});
  await type(box(), "650");
  expect(order.fields()).toEqual({ orderNumber: 650 });
  expect(order.problem()).toBe("");
  expect(document.body.textContent).toContain("numbered from 651");
  await click(button(/Keep the usual number/));
  expect(order.fields()).toEqual({});
});

test("a lower number asks for the day and status, unless it is today's", async () => {
  await render(<Host />);
  await settle(10);
  await unlock();
  await type(box(), "487");
  expect(order.problem()).toContain("choose the day");
  await type(query('input[type="date"]'), "2026-01-05");
  expect(order.problem()).toBe("");
  expect(order.fields()).toEqual({ orderNumber: 487, orderDate: "2026-01-05", status: "Delivered" });
  await click(query('input[type="checkbox"]'));
  expect(order.fields()).toEqual({ orderNumber: 487 });
});

test("a big jump is confirmed twice", async () => {
  window.confirm = jest.fn(() => true);
  await render(<Host />);
  await settle(10);
  await unlock();
  await type(box(), "47000");
  expect(order.confirm()).toBe(true);
  expect(window.confirm).toHaveBeenCalledTimes(2);
  window.confirm = jest.fn(() => false);
  expect(order.confirm()).toBe(false);
});

test("the owner sets the next number", async () => {
  axios.put.mockResolvedValue({});
  await render(<NextOrderNumberCard />);
  await settle(10);
  await type(query('input[aria-label="Next order number"]'), "640");
  await fire(query("form"), new Event("submit", { bubbles: true, cancelable: true }));
  await settle(10);
  expect(axios.put.mock.calls[0][1]).toEqual({ next: 640 });
  expect(button("Save").disabled).toBe(true);
});
