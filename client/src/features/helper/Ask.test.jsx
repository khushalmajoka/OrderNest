import { button, cleanup, click, key, render, settle, text, type, query } from "../../testing/dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import HelperMount from "./HelperMount";
import { findOnScreen, matchQuestions, suggestedFor } from "./answers";
import { helpFor } from "../help/questions";

const owner = helpFor({ role: "admin" }).flatMap((t) => t.questions);

describe("finding a question", () => {
  test("by the words that matter, best first", () => {
    expect(matchQuestions(owner, "how do I add a staff")[0].q).toBe("How do I add a staff member?");
    expect(matchQuestions(owner, "zebra")).toEqual([]);
    expect(matchQuestions(owner, "how").length).toBeGreaterThan(0);
  });

  test("about this screen first", () => {
    expect(suggestedFor(owner, "/shop/products")[0].show.path).toBe("/shop/products");
    expect(suggestedFor(owner, "/shop/nowhere")).toHaveLength(4);
  });

  test("every Show me points somewhere", () => {
    owner.filter((x) => x.show).forEach((x) => {
      expect(x.show.path).toMatch(/^\/shop\//);
      expect(x.show.label || x.show.selector).toBeTruthy();
    });
  });

  test("finds a button by its words", () => {
    jest.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
    document.body.innerHTML = '<main><button>+ Add product</button><div hidden><button>Add staff</button></div></main>';
    expect(findOnScreen({ label: "Add product" }).textContent).toBe("+ Add product");
    expect(findOnScreen({ label: "Add staff" })).toBeUndefined();
    document.body.innerHTML = "";
    jest.restoreAllMocks();
  });
});

const Products = () => (
  <main>
    <h1>Products</h1>
    <button type="button">Add product</button>
  </main>
);

const open = () =>
  render(
    <MemoryRouter initialEntries={["/shop/orders"]}>
      <Routes>
        <Route path="/shop/products" element={<Products />} />
        <Route path="*" element={<p>Orders page</p>} />
      </Routes>
      <HelperMount />
    </MemoryRouter>
  );

const bird = () => button(/, your helper$/);

beforeEach(() => {
  localStorage.setItem("token", "t");
  localStorage.setItem("userId", "u1");
});
afterEach(async () => {
  await cleanup();
  localStorage.clear();
  jest.restoreAllMocks();
});

test("ask, read the answer, and be shown the button", async () => {
  jest.spyOn(axios, "get").mockResolvedValue({ data: { account: { role: "admin" } } });
  // the test browser lays nothing out: say that things are on screen
  jest.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  await open();
  await settle(50);
  await click(bird());
  await settle(20);

  await type(query('input[aria-label="Ask a question"]'), "add a product size");
  await click(button("How do I add a product or a size?"));
  expect(text()).toContain("On the Products page press Add product.");

  await click(button("Show me"));
  await settle(1300);
  expect(text()).toContain("Here it is.");
  const target = button("Add product");
  expect(target.hasAttribute("data-helper-point")).toBe(true);

  await click(button("Got it"));
  expect(target.hasAttribute("data-helper-point")).toBe(false);
});

test("staff see only what they can do, and Escape closes it", async () => {
  jest.spyOn(axios, "get").mockResolvedValue({ data: { account: { role: "staff", permissions: {} } } });
  await open();
  await settle(50);
  await click(bird());
  await settle(20);
  await type(query('input[aria-label="Ask a question"]'), "staff member");
  expect(text()).not.toContain("How do I add a staff member?");
  await type(query('input[aria-label="Ask a question"]'), "zebra");
  expect(text()).toContain("I do not know this one");

  await key(document, "Escape");
  expect(query('[role="dialog"]')).toBeNull();
});

test("without the server it still answers the common questions", async () => {
  jest.spyOn(axios, "get").mockRejectedValue(new Error("offline"));
  await open();
  await settle(50);
  await click(bird());
  await settle(20);
  await click(button("How do I find an order?"));
  expect(text()).toContain("Type a name, phone number");
  await click(button("Ask another"));
  expect(button("How do I find an order?")).toBeDefined();
});
