import { cleanup, fire, render, query } from "../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import { act } from "react";
import Helper from "./Helper";
import axios from "axios";
import { helperCheer, helperTip } from "./signals";

const pass = (ms) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const bird = () => query(".helper-bird");

beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(axios, "get").mockResolvedValue({ data: { account: { role: "admin" } } });
  await render(
    <MemoryRouter initialEntries={["/shop/orders"]}>
      <input id="box" />
      <Helper kind="chiku" />
    </MemoryRouter>
  );
});
afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("walks out past the other side, peeks, and walks all the way back", async () => {
  await pass(13000);
  expect(bird().classList.contains("helper-strolling")).toBe(true);
  expect(bird().style.transform).toBe(`translateX(${window.innerWidth - 10}px) rotate(0deg)`);
  expect(bird().style.transitionTimingFunction).toBe("linear");
  // slow enough to be seen walking: about 110 pixels a second
  expect(parseInt(bird().style.transitionDuration, 10)).toBeGreaterThan(8000);

  await pass(13000);
  expect(bird().style.transform).toContain("rotate(-28deg)");
  await pass(3000);
  expect(bird().style.transform).toBe("translateX(0px) rotate(0deg)");
  await pass(10000);
  expect(bird().classList.contains("helper-strolling")).toBe(false);
});

test("runs back, still on foot, when someone starts typing", async () => {
  await pass(13000);
  bird().getBoundingClientRect = () => ({ left: 402, top: 0, width: 76, height: 76 });
  await act(async () => document.getElementById("box").focus());
  expect(bird().style.transitionDuration).toMatch(/^1000ms/);
  expect(query(".h-walk")).not.toBeNull();
  await pass(1100);
  expect(bird().classList.contains("helper-strolling")).toBe(false);
});

test("an old plan never cuts a celebration short", async () => {
  const box = document.getElementById("box");
  await act(async () => helperTip(box, "Check this."));
  await act(async () => helperCheer());
  await pass(2000);
  await act(async () => helperTip(box, "Check this."));
  await fire(box, new Event("input", { bubbles: true }));
  await pass(1500);
  await act(async () => helperCheer());
  await pass(2000);
  expect(query(".helper-bird .h-party")).not.toBeNull();
  await pass(1000);
  expect(query(".helper-bird .h-party")).toBeNull();
});

test("a tap on the nest calls it back and it listens", async () => {
  await pass(13000);
  bird().getBoundingClientRect = () => ({ left: 622, top: 0, width: 76, height: 76 });
  await act(async () => query('[aria-label="Call Chiku back"]').click());
  // runs, it does not jump
  expect(bird().style.transitionDuration).toMatch(/^1000ms/);
  expect(query('[role="dialog"]')).toBeNull();
  await pass(1100);
  expect(bird().classList.contains("helper-strolling")).toBe(false);
  expect(query('[role="dialog"]').getAttribute("aria-label")).toBe("Ask Chiku");
  // at home the nest does the same as the bird
  await act(async () => query(".helper-call").click());
  expect(query('[role="dialog"]')).toBeNull();
});

test("a tap on the nest brings it back from beside a box", async () => {
  await act(async () => helperTip(document.getElementById("box"), "Check this."));
  await pass(1000);
  await act(async () => query('[aria-label="Call Chiku back"]').click());
  await pass(1000);
  expect(document.body.textContent).not.toContain("Check this.");
  expect(query('[role="dialog"]')).not.toBeNull();
});

test("its eyes follow the mouse", async () => {
  await fire(document, new MouseEvent("pointermove", { clientX: 500, clientY: 0, bubbles: true }));
  expect(query(".print\\:hidden").style.getPropertyValue("--look-x")).toBe("7.0px");
});
