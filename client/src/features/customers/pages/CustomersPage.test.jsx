import { button, cleanup, click, link, query, render, settle, submit, text, type } from "../../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import CustomersPage from "./CustomersPage";
import { useShop } from "../../shop/hooks/useShop";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn(), isCancel: () => false }));
jest.mock("react-hot-toast", () => ({ success: jest.fn(), error: jest.fn() }));
jest.mock("../../shop/hooks/useShop", () => ({ useShop: jest.fn() }));
jest.mock("../../shop/components/Navbar", () => ({ onLogout }) => <button onClick={onLogout}>test logout</button>);

const shop = { _id: "s1", name: "Test Shop" };
const owner = { role: "admin", name: "Owner" };
const staff = { role: "staff", permissions: { viewCustomers: true } };

const customers = {
  counts: { all: 3, cameBack: 1, away: 1, noName: 1 },
  matching: 3,
  hasMore: true,
  items: [
    { key: "a", name: "Asha", phone: "+91 98765 43210", tags: ["regular", "big", "other"], orders: 4, open: 1, lastOrderAt: "2026-11-01T10:00:00Z", total: 1500, balance: 200 },
    { key: "b", name: "", phone: "9000000000", tags: [], orders: 1, open: 0, canAddName: true },
    { key: "c", name: "Ravi", phone: "", orders: 2, open: 0, total: 0, balance: 0 },
  ],
};

const open = async (account = owner, shopState = {}) => {
  useShop.mockReturnValue({ shop, account, error: null, reload: jest.fn(), ...shopState });
  await render(<MemoryRouter><CustomersPage /></MemoryRouter>);
};
const params = () => axios.get.mock.calls.at(-1)[1].params;
const addName = async (name) => {
  await click(button("Add name"));
  await type(query("input[placeholder='Customer name']"), name);
  await submit(query("form"));
};

beforeEach(() => {
  jest.clearAllMocks();
  axios.get.mockResolvedValue({ data: customers });
});
afterEach(cleanup);

test("lists the customers with their labels, money and order links", async () => {
  await open();
  expect(text()).toContain("Asha");
  expect(text()).toContain("Regular");
  expect(text()).toContain("Total ₹1,500 · Balance ₹200");
  expect(text()).toContain("no name");
  expect(text()).toContain("3 customers");
  expect(link("Asha").getAttribute("href")).toBe("/shop/orders?search=9876543210");
});

test("filter, sort, search and paging ask the server again", async () => {
  await open();
  await click(button(/^Came back/));
  expect(params().filter).toBe("came_back");
  await type(query("select"), "spent");
  expect(params().sort).toBe("spent");
  await click(button("Next"));
  expect(params().page).toBe(2);
  await click(button("Previous"));
  expect(params().page).toBe(1);
  await type(query("input[type='search']"), " asha ");
  await settle(350);
  expect(params().search).toBe("asha");
  expect(text()).toContain("3 customers found");
});

test("staff without the money power see no amounts and no money sort", async () => {
  axios.get.mockResolvedValue({ data: { ...customers, matching: 1, items: [{ key: "a", name: "Asha", phone: "1", orders: 1, open: 0 }] } });
  await open(staff);
  expect(text()).not.toContain("Spent the most");
  expect(text()).not.toContain("Balance");
  expect(text()).toContain("1 customer");
});

test("an empty list says why it is empty", async () => {
  axios.get.mockResolvedValue({ data: { matching: 0, items: [] } });
  await open();
  expect(text()).toContain("No customers yet.");
  await click(button(/^Away/));
  expect(text()).toContain("No customer matches this.");
});

test("a failed load can be tried again", async () => {
  axios.get.mockRejectedValueOnce({ response: { data: { error: "Server busy." } } });
  await open();
  expect(text()).toContain("Server busy.");
  await click(button("Try again"));
  expect(text()).toContain("Asha");
});

test("shows the opening screen, and the shop error with a retry", async () => {
  await open(owner, { shop: null });
  expect(text()).toContain("Opening your customers");
  await cleanup();
  const reload = jest.fn();
  await open(owner, { shop: null, error: "Could not load your shop.", reload });
  await click(button("Try again"));
  expect(reload).toHaveBeenCalled();
});

test("a person without the power is sent away, and logout clears the login", async () => {
  localStorage.setItem("token", "t");
  await open({ role: "staff", permissions: {} });
  await click(button("test logout"));
  expect(localStorage.getItem("token")).toBeNull();
});

test("adding a name checks it, saves it and reloads", async () => {
  axios.post.mockResolvedValue({ data: { changed: 1 } });
  await open();
  await addName("   ");
  expect(toast.error).toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
  await click(button("Cancel"));
  const loads = axios.get.mock.calls.length;
  await addName("Meena");
  expect(axios.post.mock.calls[0][1]).toEqual({ phone: "9000000000", name: "Meena" });
  expect(toast.success).toHaveBeenCalledWith("Name added to 1 order.");
  expect(axios.get.mock.calls.length).toBeGreaterThan(loads);
});

test("a failed save shows the server's reason", async () => {
  axios.post.mockRejectedValue({ response: { data: { error: "Not allowed." } } });
  await open();
  await addName("Meena");
  expect(toast.error).toHaveBeenCalledWith("Not allowed.");
});

test("the shop's own name is asked about once before saving", async () => {
  const ownName = { response: { data: { code: "OWN_NAME", message: "That is your shop name." } } };
  axios.post.mockRejectedValueOnce(ownName).mockResolvedValue({ data: { changed: 2 } });
  window.confirm = jest.fn(() => true);
  await open();
  await addName("Meena");
  expect(axios.post.mock.calls[1][1].confirmOwnName).toBe(true);
  expect(toast.success).toHaveBeenCalledWith("Name added to 2 orders.");
});
