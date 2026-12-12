import { button, cleanup, click, render, settle, text, type, query } from "../../testing/dom";
import { act } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import HelperMount from "./HelperMount";
import axios from "axios";
import HelperCard from "../shop/components/HelperCard";
import { setHelper } from "./choice";
import { helperCheer, helperTip } from "./signals";

const Where = () => <p id="where">{useLocation().pathname}</p>;

const open = (path = "/shop/orders", extra = null) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <form>
        <label>
          Phone
          <input id="phone" type="tel" pattern="[6-9]{1}[0-9]{9}" />
        </label>
        <input id="other" />
      </form>
      <Where />
      {extra}
      <HelperMount />
    </MemoryRouter>
  );

const phone = () => document.getElementById("phone");
const bird = () => button(/, your helper$/);
// do something, then wait for the bird
const run = async (fn, ms = 0) => {
  await act(async () => {
    fn();
  });
  await settle(ms);
};

beforeEach(() => {
  jest.spyOn(axios, "get").mockResolvedValue({ data: { account: { role: "admin" } } });
  localStorage.setItem("token", "t");
  localStorage.setItem("userId", "u1");
});
afterEach(async () => {
  await cleanup();
  localStorage.clear();
  jest.restoreAllMocks();
});

test("only on the shop's screens, when logged in and not switched off", async () => {
  await open("/c/abc");
  await settle(20);
  expect(bird()).toBeUndefined();
  await cleanup();

  localStorage.removeItem("token");
  await open();
  await settle(20);
  expect(bird()).toBeUndefined();
  await cleanup();

  localStorage.setItem("token", "t");
  localStorage.setItem("helper:u1", "off");
  await open();
  await settle(20);
  expect(bird()).toBeUndefined();
});

test("Settings changes the bird at once, for this person only", async () => {
  await open("/shop/settings", <HelperCard />);
  await settle(50);
  expect(bird().getAttribute("aria-label")).toBe("Chiku, your helper");

  await click(query('input[value="momo"]'));
  expect(localStorage.getItem("helper:u1")).toBe("momo");
  expect(bird().getAttribute("aria-label")).toBe("Momo, your helper");

  await click(query('input[type="checkbox"]'));
  expect(localStorage.getItem("helperCalm:u1")).toBe("1");
  await click(query('input[type="checkbox"]'));
  expect(localStorage.getItem("helperCalm:u1")).toBe("0");

  await click(query('input[value="off"]'));
  expect(bird()).toBeUndefined();
  expect(query('input[type="checkbox"]')).toBeNull();

  localStorage.setItem("userId", "u2");
  await run(() => setHelper("momo"));
  expect(localStorage.getItem("helper:u1")).toBe("off");
});

test("points at a wrong phone number and is happy when it is fixed", async () => {
  await open();
  await settle(50);
  await type(phone(), "98765");
  await run(() => {
    phone().focus();
    document.getElementById("other").focus();
  }, 1300);

  expect(text()).toContain("The phone number needs 10 digits. You typed 5.");
  expect(phone().hasAttribute("data-helper-point")).toBe(true);

  await type(phone(), "9876543210");
  expect(text()).not.toContain("needs 10 digits");
  expect(phone().hasAttribute("data-helper-point")).toBe(false);
});

test("a closed tip stays closed, until the person tries to save", async () => {
  await open();
  await settle(50);
  await type(phone(), "98765");
  const leave = () => {
    phone().focus();
    document.getElementById("other").focus();
  };
  await run(leave, 1300);
  await click(button("Got it"));
  await run(leave, 400);
  expect(text()).not.toContain("needs 10 digits");

  await run(() => phone().checkValidity(), 1200);
  expect(text()).toContain("needs 10 digits");
});

test("a screen can ask it to point at a box, and to cheer", async () => {
  await open();
  await settle(50);
  await run(() => helperTip(document.getElementById("other"), "Type the product name."), 1200);
  expect(text()).toContain("Type the product name.");
  await run(() => helperCheer(), 50);
  expect(text()).not.toContain("Type the product name.");
  expect(query(".h-party")).not.toBeNull();
});

test("speaks from inside the form when there is no free space", async () => {
  const width = window.innerWidth;
  window.innerWidth = 380;
  await open();
  await settle(50);
  // a box as wide as the phone: nowhere to stand beside it
  phone().getBoundingClientRect = () => ({ left: 16, right: 364, top: 100, bottom: 140 });
  await run(() => helperTip(phone(), "Check this number."), 100);
  expect(query("form .helper-inline p").textContent).toBe("Check this number.");
  await click(button("Got it"));
  expect(query(".helper-inline")).toBeNull();
  window.innerWidth = width;
});

test("tapping it offers Help", async () => {
  await open();
  await settle(50);
  await click(bird());
  expect(text()).toContain("Hi, I am Chiku");
  await click(button("Close"));
  expect(text()).not.toContain("Hi, I am Chiku");
  await click(bird());
  await click(button("Open Help"));
  expect(query("#where").textContent).toBe("/shop/help");
  await settle(20);
  await click(bird());
  await click(button("Change or hide me"));
  expect(query("#where").textContent).toBe("/shop/settings");
});

test("it sleeps in its nest when the tab is not on screen, and wakes on a move", async () => {
  await open();
  await settle(50);
  const hide = (hidden) => run(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await hide(true);
  expect(bird().querySelector("svg").getAttribute("class")).toContain("h-sleep");
  await hide(false);
  await run(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
  expect(bird().querySelector("svg").getAttribute("class")).not.toContain("h-sleep");
  delete document.hidden;

  // another window or app in front: asleep at once, with nothing left moving
  await run(() => window.dispatchEvent(new Event("blur")));
  expect(bird().querySelector("svg").getAttribute("class")).toContain("h-sleep");
  expect(bird().parentElement.className).toContain("helper-still");
  await run(() => window.dispatchEvent(new Event("focus")));
  await run(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
  expect(bird().parentElement.className).not.toContain("helper-still");
});
