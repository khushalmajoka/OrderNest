// "Payment received": the app does the adding
import { click, cleanup, render, button, settle, query, type, key, submit } from "./dom";
import axios from "axios";
import PaymentDialog from "../features/orders/components/PaymentDialog";
import { canTakePayment } from "../features/orders/utils/money";

jest.mock("axios", () => ({ put: jest.fn(), isCancel: () => false }));
jest.mock("react-hot-toast", () => {
  const toast = jest.fn();
  toast.success = jest.fn();
  toast.error = jest.fn();
  toast.dismiss = jest.fn();
  return toast;
});
const toast = require("react-hot-toast");
const { act } = require("react");

const order = { _id: "o1", orderId: "A1", status: "Ready", total: 500, advance: 250 };

beforeEach(() => {
  jest.clearAllMocks();
  axios.put.mockImplementation((url, body) => Promise.resolve({ data: { order: { ...order, ...body } } }));
});
afterEach(async () => {
  await cleanup();
  await settle(20);
});

const open = async () => {
  const onSaved = jest.fn();
  const onClose = jest.fn();
  await render(<PaymentDialog order={order} onSaved={onSaved} onClose={onClose} />);
  return { onSaved, onClose };
};
const undoButton = () => {
  const message = toast.mock.calls.at(-1)[0]({ id: "t" });
  return [].concat(message.props.children).find((c) => c?.props?.children === "Undo");
};

test("a part payment is added to what was paid, and Undo takes it back", async () => {
  const { onSaved, onClose } = await open();
  await type(query("input[type=number]"), "100");
  await submit(query("form"));
  expect(axios.put.mock.calls[0][1]).toEqual({ total: 500, advance: 350 });
  expect(onSaved).toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
  await act(async () => undoButton().props.onClick());
  expect(axios.put.mock.calls[1][1]).toEqual({ total: 500, advance: 250 });
});

test("Full amount pays the rest", async () => {
  await open();
  await click(button(/^Full amount/));
  expect(axios.put.mock.calls[0][1]).toEqual({ total: 500, advance: 500 });
});

test("more than what is due cannot be saved", async () => {
  await open();
  await type(query("input[type=number]"), "300");
  expect(document.body.textContent).toContain("more than the ₹250 due");
  await submit(query("form"));
  expect(axios.put).not.toHaveBeenCalled();
});

test("a failed save or undo says so; Escape and tapping outside close", async () => {
  const { onSaved, onClose } = await open();
  axios.put.mockRejectedValueOnce(new Error("offline"));
  await click(button(/^Full amount/));
  expect(toast.error).toHaveBeenCalledTimes(1);
  expect(onSaved).not.toHaveBeenCalled();
  await click(button(/^Full amount/));
  axios.put.mockRejectedValueOnce(new Error("offline"));
  await act(async () => undoButton().props.onClick());
  expect(toast.error).toHaveBeenCalledTimes(2);
  onClose.mockClear();
  await key(document.body, "Escape");
  await act(async () => {
    query("[role=presentation]").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  });
  expect(onClose).toHaveBeenCalledTimes(2);
});

test("not offered for paid or cancelled orders", () => {
  expect(canTakePayment(order)).toBe(true);
  expect(canTakePayment({ ...order, advance: 500 })).toBe(false);
  expect(canTakePayment({ ...order, status: "Cancelled" })).toBe(false);
});
