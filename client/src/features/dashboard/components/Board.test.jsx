import { button, cleanup, click, fire, query, render } from "../../../testing/dom";
import { act } from "react";
import Board, { inOrder, moved } from "./Board";

// stands in for the animation library: remembers each box's drag handlers
const mockBoxes = {};
const mockStart = jest.fn();
jest.mock("motion/react", () => ({
  motion: {
    div: ({ layout, drag, dragControls, dragListener, dragSnapToOrigin, dragMomentum, onDragStart, onDrag, onDragEnd, transition, whileDrag, ...rest }) => {
      mockBoxes[rest["data-block"]] = { onDragStart, onDrag, onDragEnd };
      return <div {...rest} />;
    },
  },
  useDragControls: () => ({ start: mockStart }),
  useReducedMotion: () => false,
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

test("dragging a box over another takes its place, and Reset puts it back", async () => {
  localStorage.setItem("k", "not json");
  window.scrollBy = jest.fn();
  await render(<Board blocks={blocks} storageKey="k" arranging onDone={() => {}} />);
  await fire(query('button[aria-label="Drag A"]'), new MouseEvent("pointerdown", { bubbles: true }));
  expect(mockStart).toHaveBeenCalled();
  place();
  await act(async () => {
    mockBoxes.a.onDragStart();
    mockBoxes.a.onDrag({ clientX: 50, clientY: 350 });
  });
  expect(ids()).toBe("bca");
  await act(async () => {
    mockBoxes.a.onDrag({ clientX: 500, clientY: 20 });
    mockBoxes.a.onDrag({ clientX: 50, clientY: window.innerHeight - 5 });
    mockBoxes.a.onDragEnd();
  });
  expect(window.scrollBy).toHaveBeenCalledTimes(2);
  expect(JSON.parse(localStorage.getItem("k")).order).toEqual(["b", "c", "a"]);
  await click(query('button[aria-label="Move B down"]'));
  expect(ids()).toBe("cba");
  await click(button("Reset"));
  expect(ids()).toBe("abc");
});
