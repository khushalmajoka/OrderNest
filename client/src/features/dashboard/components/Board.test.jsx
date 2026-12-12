import { button, cleanup, click, fire, query, render } from "../../../testing/dom";
import { act } from "react";
import Board, { inOrder, moved } from "./Board";

// stands in for the animation library
jest.mock("motion/react", () => ({
  motion: { div: ({ layout, transition, ...rest }) => <div {...rest} /> },
  useReducedMotion: () => true,
}));

const blocks = ["a", "b", "c"].map((id) => ({ id, title: id.toUpperCase(), render: () => <p>{id}</p> }));
const ids = () => [...document.querySelectorAll("[data-block]")].map((el) => el.dataset.block).join("");
// where each box is on the screen: one under the other
const place = () => document.querySelectorAll("[data-block]").forEach((el, i) => {
  el.getBoundingClientRect = () => ({ left: 0, right: 100, top: 100 + i * 100, bottom: 200 + i * 100 });
});

beforeEach(() => localStorage.clear());
afterEach(cleanup);

test("order helpers: new boxes keep their usual place, and nothing moves past an end", () => {
  expect(inOrder(["a", "b", "c"], ["c", "a", "gone"])).toEqual(["c", "b", "a"]);
  expect(moved(["a", "b"], "a", -1)).toEqual(["a", "b"]);
  expect(moved(["a", "b"], "a", 1)).toEqual(["b", "a"]);
});

const pointer = (target, type, clientX = 0, clientY = 0) => fire(target, new MouseEvent(type, { bubbles: true, clientX, clientY }));
const floating = () => document.querySelector("[data-floating]");

test("a picked up box floats under the pointer, takes another's place, and Reset puts it back", async () => {
  localStorage.setItem("k", "not json");
  window.scrollBy = jest.fn();
  await render(<Board blocks={blocks} storageKey="k" arranging onDone={() => {}} />);
  place();
  await pointer(query('button[aria-label="Drag A"]'), "pointerdown", 10, 110);
  expect(floating().dataset.floating).toBe("a");
  expect(document.body.textContent).toContain("Drop here");
  await pointer(window, "pointermove", 50, 350);
  expect(ids()).toBe("bca");
  expect(floating().style.top).toBe("340px");
  await pointer(window, "pointermove", 500, 20);
  await pointer(window, "pointermove", 50, window.innerHeight - 5);
  await pointer(window, "pointerup");
  await act(() => new Promise((done) => setTimeout(done, 10)));
  expect(floating()).toBeNull();
  expect(window.scrollBy).toHaveBeenCalledTimes(2);
  expect(JSON.parse(localStorage.getItem("k")).order).toEqual(["b", "c", "a"]);
  await click(query('button[aria-label="Move B down"]'));
  expect(ids()).toBe("cba");
  await click(button("Reset"));
  expect(ids()).toBe("abc");
});
