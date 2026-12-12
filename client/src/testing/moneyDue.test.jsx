// "Delivered" with money still due asks whether it was collected
import { click, cleanup, render, button, settle, key } from "./dom";
import axios from "axios";
import { useStatusMoves } from "../features/orders/hooks/useStatusMoves";
import { useInlineEdit } from "../features/orders/hooks/useInlineEdit";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn(), isCancel: () => false }));
jest.mock("../features/orders/components/WhatsAppFollowUp", () => () => null);
jest.mock("react-hot-toast", () => {
  const toast = jest.fn();
  toast.success = jest.fn();
  toast.error = jest.fn();
  toast.dismiss = jest.fn();
  return toast;
});
const toast = require("react-hot-toast");

const order = { _id: "o1", orderId: "A1", status: "Dispatched", total: 500, advance: 250, item: "Mug", orderExecutive: "Ravi" };
const account = { role: "admin" };

let api;
const Harness = ({ onChanged, onSaved }) => {
  const moves = useStatusMoves({ shop: {}, account, onChanged });
  const inline = useInlineEdit({ orders: [order], canSeeAmounts: true, onSaved, askMoney: moves.askMoney });
  api = { moves, inline };
  return moves.followUpUI;
};

const start = async () => {
  const onChanged = jest.fn();
  const onSaved = jest.fn();
  await render(<Harness onChanged={onChanged} onSaved={onSaved} />);
  return { onChanged, onSaved };
};
const move = async () => {
  let result;
  await require("react").act(async () => {
    result = api.moves.moveMany([order], () => "Delivered");
  });
  return { result }; // wrapped, so it is not waited for yet
};

beforeEach(() => {
  jest.clearAllMocks();
  axios.post.mockImplementation((url, { status }) => Promise.resolve({ data: { orders: [{ ...order, status, previousStatus: order.status }] } }));
  axios.put.mockImplementation((url, body) => Promise.resolve({ data: { order: { ...order, status: "Delivered", ...body } } }));
});
afterEach(async () => {
  await cleanup();
  await settle(20);
});

test("Cancel and Escape change nothing", async () => {
  await start();
  let { result } = await move();
  expect(document.body.textContent).toContain("₹250 is still due");
  await click(button("Cancel"));
  expect(await result).toBeNull();
  await settle(20);
  ({ result } = await move());
  await key(document.body, "Escape");
  expect(await result).toBeNull();
  expect(axios.post).not.toHaveBeenCalled();
});

test("Not yet: only the status changes", async () => {
  await start();
  const { result } = await move();
  await click(button("Not yet, still mark Delivered"));
  await result;
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(axios.put).not.toHaveBeenCalled();
});

test("Yes, collected: fully paid, and Undo puts the money back", async () => {
  const { onChanged } = await start();
  const { result } = await move();
  await click(button("Yes, collected"));
  const changed = await result;
  expect(axios.put.mock.calls[0][1]).toEqual({ total: 500, advance: 500 });
  expect(changed[0].previousAdvance).toBe(250);
  expect(onChanged.mock.calls.at(-1)[0][0].previousAdvance).toBeUndefined();
  // the Undo button of the message
  const message = toast.mock.calls.at(-1)[0]({ id: "t" });
  const undo = [].concat(message.props.children).find((c) => c?.props?.children === "Undo");
  await require("react").act(async () => undo.props.onClick());
  await settle(20);
  expect(axios.put.mock.calls.at(-1)[1]).toEqual({ total: 500, advance: 250 });
});

test("choosing Delivered while editing asks too", async () => {
  const { onSaved } = await start();
  const { act } = require("react");
  await act(async () => api.inline.start(order));
  await act(async () => api.inline.set("status", "Delivered"));
  let saving;
  await act(async () => {
    saving = api.inline.save();
  });
  await click(button("Yes, collected"));
  await act(async () => saving);
  expect(axios.put.mock.calls[0][1].advance).toBe("500");
  expect(onSaved).toHaveBeenCalled();
});
