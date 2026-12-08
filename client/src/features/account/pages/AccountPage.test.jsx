import { button, cleanup, click, render, text } from "../../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import AccountPage from "./AccountPage";
import { useShop } from "../../shop/hooks/useShop";

jest.mock("axios", () => ({ get: jest.fn(), isCancel: () => false }));
jest.mock("../../shop/hooks/useShop", () => ({ useShop: jest.fn() }));
jest.mock("../../shop/components/Navbar", () => ({ onLogout }) => <button onClick={onLogout}>test logout</button>);
jest.mock("../../shop/components/MyPasswordCard", () => () => <p>test staff password</p>);
jest.mock("../../shop/components/ChangeEmailCard", () => () => <p>test change email</p>);
jest.mock("../../shop/components/ChangePasswordCard", () => () => <p>test change password</p>);

const shop = { name: "Test Shop" };
const owner = { role: "admin", name: "Asha", email: "asha@example.invalid" };
const staff = { role: "staff", name: "Ravi", username: "ravi1", permissions: { createOrders: true } };

const open = async (account, shopState = {}) => {
  useShop.mockReturnValue({ shop, account, error: null, reload: jest.fn(), ...shopState });
  await render(<MemoryRouter><AccountPage /></MemoryRouter>);
};

beforeEach(() => {
  jest.clearAllMocks();
  axios.get.mockResolvedValue({ data: { items: [{ text: "Made order 12", createdAt: "2026-12-01T10:00:00Z" }] } });
});
afterEach(cleanup);

test("the owner sees their details, login cards and recent activity", async () => {
  await open(owner);
  expect(text()).toContain("Owner (admin)");
  expect(text()).toContain("asha@example.invalid");
  expect(text()).toContain("test change email");
  expect(text()).toContain("Made order 12");
});

test("staff see what they may and may not do, and can log out", async () => {
  axios.get.mockResolvedValue({ data: { items: [] } });
  localStorage.setItem("token", "t");
  await open(staff);
  expect(text()).toContain("ravi1");
  expect(text()).toContain("Create orders: yes");
  expect(text()).toContain("Delete orders: no");
  expect(text()).toContain("test staff password");
  expect(text()).toContain("Nothing yet.");
  await click(button("test logout"));
  expect(localStorage.getItem("token")).toBeNull();
});

test("the developer inside a shop cannot change the login", async () => {
  await open({ ...owner, devMode: true });
  expect(text()).toContain("cannot be changed from here");
  expect(text()).not.toContain("What I did lately");
});

test("a failed activity load is said plainly", async () => {
  axios.get.mockRejectedValue(new Error("down"));
  await open(owner);
  expect(text()).toContain("Could not load your recent activity.");
});

test("shows the opening screen and the shop error", async () => {
  await open(null, { shop: null });
  expect(text()).toContain("Opening your account");
  await cleanup();
  const reload = jest.fn();
  await open(null, { shop: null, error: "No shop.", reload });
  await click(button("Try again"));
  expect(reload).toHaveBeenCalled();
});
