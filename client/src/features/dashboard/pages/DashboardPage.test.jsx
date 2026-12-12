import { button, cleanup, click, fire, key, link, query, render, text } from "../../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import DashboardPage from "./DashboardPage";
import { useShop } from "../../shop/hooks/useShop";

jest.mock("axios", () => ({ get: jest.fn(), isCancel: () => false }));
jest.mock("../../shop/hooks/useShop", () => ({ useShop: jest.fn() }));
jest.mock("../../shop/components/Navbar", () => ({ onLogout }) => <button onClick={onLogout}>test logout</button>);
jest.mock("../../whatsNew/WhatsNewModal", () => ({ onConfirm }) => <button onClick={onConfirm}>test whats new</button>);

const shop = { _id: "s1", name: "Test Shop" };
const owner = { role: "admin" };

const numbers = {
  days: 14,
  actions: { overdue: 2, untouched: 1, untouchedDays: 7, probablyDelivered: 1, late: 2, open: 9, balance: 4000, balanceOrders: 1 },
  today: { orders: 3, sales: 900 },
  yesterday: { orders: 1, sales: 400 },
  last7: { orders: 5, sales: 2000 },
  previous7: { orders: 8, sales: 3000 },
  perDay: [{ date: "2026-11-01", orders: 1, sales: 100 }, { date: "2026-11-02", orders: 0, sales: 0 }],
  byStatus: [{ status: "Ready", count: 2 }],
  topProducts: [{ name: "Mug", quantity: 3 }],
};

const open = async (account = owner, shopState = {}) => {
  useShop.mockReturnValue({ shop, account, error: null, reload: jest.fn(), ...shopState });
  await render(<MemoryRouter><DashboardPage /></MemoryRouter>);
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("userId", "u1");
  axios.get.mockResolvedValue({ data: numbers });
});
afterEach(cleanup);

test("shows the action cards and compares with earlier days", async () => {
  await open();
  expect(text()).toContain("delivery date passed");
  expect(text()).toContain("open, not changed for 7+ days");
  expect(text()).toContain("1 probably delivered, 2 late");
  expect(text()).toContain("from 1 order");
  expect(text()).toContain("2 more than yesterday");
  expect(text()).toContain("3 fewer than the 7 days before");
  expect(link("Full report")).toBeTruthy();
});

test("the eye hides and shows the money", async () => {
  await open();
  const eye = () => button(/^(Show|Hide) amounts$/);
  if (eye().getAttribute("aria-label") === "Show amounts") await click(eye());
  expect(text()).toContain("₹500 more than yesterday");
  await click(eye());
  expect(text()).toContain("amounts hidden");
  expect(text()).not.toContain("₹900");
});

test("all clear when nothing needs action, and equal days say same", async () => {
  axios.get.mockResolvedValue({
    data: {
      ...numbers,
      actions: { overdue: 0, untouched: 0, probablyDelivered: 0, late: 0, open: 0 },
      yesterday: numbers.today,
    },
  });
  await open({ role: "staff", permissions: {} });
  expect(text()).toContain("All clear.");
  expect(text()).toContain("same as yesterday");
  expect(text()).not.toContain("Sales today");
});

test("refresh asks the server again, and What's new is shown once", async () => {
  await open();
  await click(button("Refresh the numbers"));
  expect(axios.get).toHaveBeenCalledTimes(2);
  await click(button("test whats new"));
  expect(button("test whats new")).toBeUndefined();
});

test("a failed load can be tried again", async () => {
  axios.get.mockRejectedValueOnce({ response: { data: { error: "Server busy." } } });
  await open();
  expect(text()).toContain("Server busy.");
  await click(button("Try again"));
  expect(text()).toContain("Needs action");
});

test("shows the opening screen, the shop error, and logs out", async () => {
  await open(owner, { shop: null });
  expect(text()).toContain("Opening your dashboard");
  await cleanup();
  await open(owner, { shop: null, error: "No shop." });
  expect(text()).toContain("No shop.");
  await cleanup();
  localStorage.setItem("token", "t");
  await open();
  await click(button("test logout"));
  expect(localStorage.getItem("token")).toBeNull();
});

test("an (i) button opens its note and closes with a tap, Escape or a tap elsewhere", async () => {
  await open();
  const tip = () => button('What does "Open orders" mean?');
  const note = () => query("[role='note']");
  await click(tip());
  expect(note().textContent).toContain("not Delivered");
  await click(tip());
  expect(note()).toBeNull();
  await click(tip());
  await key(document, "Escape");
  expect(note()).toBeNull();
  await click(tip());
  await fire(note(), new Event("pointerdown", { bubbles: true }));
  expect(note()).toBeTruthy();
  await fire(document.body, new Event("pointerdown", { bubbles: true }));
  expect(note()).toBeNull();

  // a mouse pointing at it shows the note, and moving away hides it
  const pointer = (type) => {
    const event = new Event(type, { bubbles: true });
    event.pointerType = "mouse";
    return event;
  };
  await fire(tip(), pointer("pointerover"));
  expect(note()).toBeTruthy();
  await fire(tip(), pointer("pointerout"));
  expect(note()).toBeNull();
});

test("the boxes can be moved and widened, and the choice is remembered", async () => {
  const ids = () => [...document.querySelectorAll("[data-block]")].map((el) => el.dataset.block);
  await open();
  expect(ids()).toEqual(["needs", "numbers", "perDay", "salesPerDay", "status", "products"]);
  await click(query('button[aria-label="Arrange the dashboard"]'));
  await click(query('button[aria-label="Move Orders by status up"]'));
  await click(query('button[aria-label="Make Orders by status full width"]'));
  expect(ids()).toEqual(["needs", "numbers", "perDay", "status", "salesPerDay", "products"]);
  await click(button("Done"));
  await cleanup();
  await open();
  expect(ids()[3]).toBe("status");
  expect(query('[data-block="status"]').className).toContain("lg:col-span-2");
});
