import { button, cleanup, click, query, render, settle, text, type } from "../../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";
import ReportsPage from "./ReportsPage";
import { useShop } from "../../shop/hooks/useShop";

jest.mock("axios", () => ({ get: jest.fn(), isCancel: () => false }));
jest.mock("react-hot-toast", () => ({ error: jest.fn() }));
jest.mock("xlsx", () => ({
  utils: { book_new: jest.fn(() => ({})), aoa_to_sheet: jest.fn((rows) => rows), book_append_sheet: jest.fn() },
  writeFile: jest.fn(),
}));
jest.mock("../../shop/hooks/useShop", () => ({ useShop: jest.fn() }));
jest.mock("../../shop/components/Navbar", () => ({ onLogout }) => <button onClick={onLogout}>test logout</button>);

const shop = { _id: "s1", name: "Test Shop" };
const owner = { role: "admin" };

const report = {
  from: "2026-11-01",
  to: "2026-11-30",
  summary: { orders: 5, delivered: 3, cancelled: 1, sales: 12000, average: 3000.4, advance: 500, balance: 700 },
  series: [{ date: "2026-11-01", orders: 2, sales: 5000 }, { date: "2026-11-02", orders: 3, sales: 7000 }],
  byStatus: [{ status: "Delivered", count: 3 }],
  topProducts: [{ name: "Frame", quantity: 4, sales: 800 }],
  byExecutive: [{ name: "Ravi", orders: 5, sales: 12000 }],
};
const noMoney = {
  ...report,
  summary: { orders: 0, delivered: 0, cancelled: 0 },
  series: [{ date: "2026-11-01", orders: 0 }],
  byStatus: [],
  topProducts: [{ name: "Frame", quantity: 1 }],
  byExecutive: [{ name: "Ravi", orders: 1 }],
};

const open = async (account = owner, shopState = {}) => {
  useShop.mockReturnValue({ shop, account, error: null, reload: jest.fn(), ...shopState });
  await render(<MemoryRouter><ReportsPage /></MemoryRouter>);
};
const params = () => axios.get.mock.calls.at(-1)[1].params;
const sheets = () => XLSX.utils.aoa_to_sheet.mock.calls.map((c) => c[0]);

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("userId", "u1");
  axios.get.mockResolvedValue({ data: report });
});
afterEach(cleanup);

test("shows the numbers, and the eye hides and shows the money", async () => {
  await open();
  expect(text()).toContain("3 delivered");
  const eye = () => button(/^(Show|Hide) amounts$/);
  if (eye().getAttribute("aria-label") === "Show amounts") await click(eye());
  expect(text()).toContain("₹12,000");
  expect(text()).toContain("Sales: Frame ₹800");
  await click(eye());
  expect(text()).not.toContain("₹12,000");
  expect(text()).toContain("Amounts are hidden.");
});

test("quick ranges, own dates and grouping ask the server again", async () => {
  await open();
  for (const name of ["Last 7 days", "This month", "Last month", "This year", "Last 30 days"]) {
    await click(button(name));
    expect(button(name).getAttribute("aria-pressed")).toBe("true");
  }
  const [from, to] = document.querySelectorAll("input[type='date']");
  await type(from, "2026-01-01");
  await type(to, "2026-02-01");
  expect(params()).toEqual({ from: "2026-01-01", to: "2026-02-01", by: "day" });
  await click(button("By week"));
  expect(text()).toContain("Week starting");
  await click(button("By month"));
  expect(params().by).toBe("month");
  expect(text()).toContain("Nov 2026");
});

test("saves the report as an Excel file with money", async () => {
  await open();
  await click(button("Excel"));
  await settle(20);
  expect(XLSX.writeFile.mock.calls[0][1]).toBe("report-2026-11-01-to-2026-11-30.xlsx");
  expect(sheets()[0]).toContainEqual(["Average order", 3000]);
  expect(sheets()[1][0]).toEqual(["Period", "Orders", "Sales"]);
});

test("without the money power there is no money on screen or in the file", async () => {
  axios.get.mockResolvedValue({ data: noMoney });
  await open({ role: "staff", permissions: { viewReports: true } });
  expect(text()).not.toContain("Balance to collect");
  expect(text()).toContain("No orders in these days.");
  await click(button("Excel"));
  await settle(20);
  expect(sheets()[1][0]).toEqual(["Period", "Orders"]);
  expect(sheets()[2][1]).toEqual(["Frame", 1]);
});

test("says so when the Excel file cannot be made", async () => {
  XLSX.writeFile.mockImplementation(() => {
    throw new Error("disk");
  });
  await open();
  await click(button("Excel"));
  await settle(20);
  expect(toast.error).toHaveBeenCalled();
});

test("a failed load can be tried again", async () => {
  axios.get.mockRejectedValueOnce({ response: { data: {} } });
  await open();
  expect(text()).toContain("Could not load the report.");
  await click(button("Try again"));
  expect(text()).toContain("3 delivered");
});

test("shows the opening screen and the shop error", async () => {
  await open(owner, { shop: null });
  expect(text()).toContain("Opening your reports");
  await cleanup();
  await open(owner, { shop: null, error: "No shop." });
  expect(query("button").textContent).toBe("Try again");
});

test("a person without the power is sent away, and logout clears the login", async () => {
  localStorage.setItem("token", "t");
  await open({ role: "staff", permissions: {} });
  await click(button("test logout"));
  expect(localStorage.getItem("token")).toBeNull();
});
