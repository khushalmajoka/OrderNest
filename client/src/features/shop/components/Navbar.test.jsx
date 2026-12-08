import { button, cleanup, click, fire, key, link, query, render, settle, text } from "../../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import Navbar from "./Navbar";
import { preloadPage, preloadWhenIdle } from "../../../common/utils/pages";

jest.mock("../../../common/utils/pages", () => ({ preloadPage: jest.fn(), preloadWhenIdle: jest.fn(() => () => {}) }));
jest.mock("./SideDrawer", () => ({ isOpen, onClose }) => (isOpen ? <button onClick={onClose}>test drawer</button> : null));
jest.mock("./LogoutDialog", () => ({ onStay }) => <button onClick={onStay}>test stay</button>);
jest.mock("./DevBanner", () => () => <p>test dev banner</p>);

const owner = { role: "admin", name: "asha", isDeveloper: true, devMode: true };

const open = async (account = owner, at = "/shop/dashboard") => {
  await render(
    <MemoryRouter initialEntries={[at]}>
      <Navbar shop={{ name: "Test Shop" }} account={account} onLogout={jest.fn()} />
    </MemoryRouter>
  );
};
const menu = () => query("[role='menu']");
const items = () => [...document.querySelectorAll("[role='menuitem']")];
const press = (name) => key(document.activeElement, name);

beforeEach(() => jest.clearAllMocks());
afterEach(cleanup);

test("shows the owner's pages and prepares them in the background", async () => {
  await open();
  expect(text()).toContain("test dev banner");
  expect(link("Orders")).toBeTruthy();
  expect(link("Dashboard").getAttribute("aria-current")).toBe("page");
  expect(preloadWhenIdle.mock.calls[0][0]).toContain("/shop/staff");
  await fire(link("Orders"), new Event("focusin", { bubbles: true }));
  expect(preloadPage).toHaveBeenCalledWith("/shop/orders");
});

test("staff see no Manage menu", async () => {
  await open({ role: "staff", name: "" });
  expect(button("Manage")).toBeUndefined();
  expect(link("Customers")).toBeUndefined();
});

test("clicking another page says it is opening", async () => {
  await open();
  await click(link("Orders"));
  await settle();
  expect(link("Orders").getAttribute("aria-current")).toBe("page");
});

test("the Manage menu works with the keyboard", async () => {
  await open();
  const manage = button("Manage");
  manage.focus();
  await press("ArrowDown");
  expect(document.activeElement).toBe(items()[0]);
  await press("ArrowDown");
  expect(document.activeElement).toBe(items()[1]);
  await press("ArrowUp");
  await press("ArrowUp");
  expect(document.activeElement).toBe(items().at(-1));
  await press("Escape");
  expect(menu()).toBeNull();
  expect(document.activeElement).toBe(manage);
  await click(manage);
  await press("Tab");
  expect(menu()).toBeNull();
});

test("a tap outside or on a page closes the menu", async () => {
  await open();
  await click(button("Manage"));
  await fire(document.body, new Event("pointerdown", { bubbles: true }));
  expect(menu()).toBeNull();
  await click(button("Manage"));
  await click(link("Staff"));
  expect(menu()).toBeNull();
});

test("log out asks first, and Escape or Stay closes the question", async () => {
  await open();
  const account = () => button(/Account menu$/);
  await click(account());
  await click(button("Log out"));
  expect(button("test stay")).toBeTruthy();
  await key(document, "Escape");
  expect(button("test stay")).toBeUndefined();
  await click(account());
  await click(button("Log out"));
  await click(button("test stay"));
  expect(button("test stay")).toBeUndefined();
});

test("the phone menu button opens and closes the side menu", async () => {
  await open();
  await click(button("Open menu"));
  await click(button("test drawer"));
  expect(button("test drawer")).toBeUndefined();
});
