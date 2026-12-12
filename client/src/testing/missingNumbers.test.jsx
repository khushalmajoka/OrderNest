// Order numbers that were jumped over
import { button, cleanup, click, query, render, settle, type } from "./dom";
import axios from "axios";
import NextOrderNumberCard from "../features/shop/components/NextOrderNumberCard";
import MissingNumbers from "../features/orders/components/MissingNumbers";
import { OPEN_NEW_ORDER } from "../features/orders/utils/newOrder";

jest.mock("axios", () => ({ get: jest.fn(), put: jest.fn(), isCancel: () => false }));
jest.mock("react-hot-toast", () => ({ success: jest.fn(), error: jest.fn() }));
// the window frame needs the date library, which the test runner cannot read
jest.mock("../common/components/ModalShell", () => ({ children }) => <div>{children}</div>);

afterEach(cleanup);

test("lists the numbers, opens a new order with one, and marks one unused", async () => {
  axios.get.mockResolvedValue({ data: { count: 2, numbers: [4492, 4493] } });
  axios.put.mockResolvedValue({ data: { count: 0, numbers: [] } });
  const opened = jest.fn();
  window.addEventListener(OPEN_NEW_ORDER, (e) => opened(e.detail));
  await render(<MissingNumbers account={{ role: "admin" }} />);
  await settle(10);
  expect(document.body.textContent).toContain("2 order numbers have no order yet");
  await click(button("Check them"));
  await click(query('button[aria-label="Add order 4492"]'));
  await settle(150);
  expect(opened).toHaveBeenCalledWith(4492);
  await click(button("Check them"));
  await click(query('button[aria-label="4493 was not used"]'));
  await settle(10);
  expect(axios.put.mock.calls[0][1]).toEqual({ unused: 4493 });
  expect(document.body.textContent).not.toContain("have no order yet");
});

test("the owner can look further back from Settings", async () => {
  axios.get.mockResolvedValue({ data: { next: 5001 } });
  axios.put.mockResolvedValue({ data: { count: 3 } });
  await render(<NextOrderNumberCard />);
  await settle(10);
  await type(query('input[aria-label="Look for missing numbers from"]'), "4492");
  await click(button("Check from here"));
  await settle(10);
  expect(axios.put.mock.calls.at(-1)[1]).toEqual({ from: 4492 });
});
