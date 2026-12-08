import { cleanup, fire, render, query } from "../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import { act } from "react";
import axios from "axios";
import Helper from "./Helper";
import { floorBusy, sidePeeks } from "./places";
import { helperAsk, helperCheer, helperTip } from "./signals";

const pass = (ms) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
// let time go by until something is true
const until = async (condition, limit = 40000) => {
  for (let waited = 0; waited < limit && !condition(); waited += 100) await pass(100);
  expect(condition()).toBeTruthy();
};
// someone at the desk: a key now and then, until the bird walks across
const untilWalk = async () => {
  const walking = () => bird().classList.contains("helper-strolling") && query(".h-go-right") && x() > 0;
  for (let t = 0; t < 400000 && !walking(); t += 100) {
    if (t % 30000 === 0) await fire(document, new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    await pass(100);
  }
  expect(walking()).toBeTruthy();
};
const bird = () => query(".helper-bird");
const has = (name) => bird().classList.contains(name);
const x = () => Number(/translate\((-?[\d.]+)px/.exec(bird().style.transform)?.[1]);

// the test browser has nothing laid out: say what is at each point of the screen
let thing;
const somethingWhere = (test) => {
  thing = document.body.appendChild(document.createElement("button"));
  document.elementsFromPoint = (px, py) => (test(px, py) ? [thing] : []);
};

beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(axios, "get").mockResolvedValue({ data: { account: { role: "admin" } } });
  await render(
    <MemoryRouter initialEntries={["/shop/orders"]}>
      <input id="box" />
      <span data-helper-letters>Demo Shop</span>
      <main>
        <h1>Orders</h1>
      </main>
      <Helper kind="chiku" />
    </MemoryRouter>
  );
});
afterEach(async () => {
  await cleanup();
  thing?.remove();
  delete document.elementsFromPoint;
  delete window.CSS;
  delete window.Highlight;
  delete Range.prototype.getBoundingClientRect;
  localStorage.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("walks out past the other side, looks back, and walks all the way home", async () => {
  await untilWalk();
  const seen = [];
  await until(() => {
    seen.push(x());
    return x() === 1014;
  });
  // small steps: it never jumps across the screen
  expect(Math.max(...seen.slice(1).map((v, i) => v - seen[i]))).toBeLessThanOrEqual(48);
  expect(bird().style.transitionTimingFunction).toBe("linear");
  expect(query(".h-run")).toBeNull();
  await until(() => bird().style.transform.includes("rotate(-28deg)"));
  await until(() => !has("helper-strolling"));
});

test("runs past something in the way, then strolls again", async () => {
  somethingWhere((px, py) => py > 600 && px > 400 && px < 480);
  await untilWalk();
  await until(() => query(".h-run"));
  // 48 pixels at running speed
  expect(parseInt(bird().style.transitionDuration, 10)).toBeLessThan(150);
  await until(() => x() > 560 && !query(".h-run"));
  expect(parseInt(bird().style.transitionDuration, 10)).toBeGreaterThan(400);
});

test("does not walk over a busy floor: it peeks from a side, and can be tapped there", async () => {
  somethingWhere((px, py) => py > 650 && px > 40);
  expect(floorBusy()).toBeGreaterThan(0.35);
  await until(() => has("helper-peeking"), 80000);
  expect(bird().style.transform).toContain(`translate(${sidePeeks()[0].x}px, ${sidePeeks()[0].y}px)`);

  await act(async () => bird().click());
  await until(() => !has("helper-strolling"), 3000);
  expect(query('[role="dialog"]').getAttribute("aria-label")).toBe("Ask Chiku");
  // not wanted after all: a tap elsewhere sends it back
  await fire(document.body, new MouseEvent("pointerdown", { bubbles: true }));
  expect(query('[role="dialog"]')).toBeNull();
});

test("leaves its side when something appears there, and comes home", async () => {
  let busy = false;
  somethingWhere((px, py) => (py > 650 && px > 40) || (busy && py < 600));
  await until(() => has("helper-peeking"), 80000);
  busy = true;
  await until(() => !has("helper-peeking"), 1500);
  await until(() => !has("helper-strolling"), 5000);
});

test("runs back, still on foot, when someone starts typing", async () => {
  await untilWalk();
  bird().getBoundingClientRect = () => ({ left: 402, top: 700, width: 76, height: 76 });
  await act(async () => document.getElementById("box").focus());
  expect(bird().style.transitionDuration).toMatch(/^1000ms/);
  expect(query(".h-walk")).not.toBeNull();
  await pass(1100);
  expect(has("helper-strolling")).toBe(false);
});

test("a tap on the nest calls it back and it listens", async () => {
  await untilWalk();
  bird().getBoundingClientRect = () => ({ left: 622, top: 700, width: 76, height: 76 });
  await act(async () => query('[aria-label="Call Chiku back"]').click());
  // runs, it does not jump
  expect(bird().style.transitionDuration).toMatch(/^1000ms/);
  expect(query('[role="dialog"]')).toBeNull();
  await pass(1100);
  expect(has("helper-strolling")).toBe(false);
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

test("with someone there, it only potters or peeks: no walks for some minutes", async () => {
  const moods = new Set();
  for (let t = 0; t < 170000; t += 500) {
    if (t % 30000 === 0) await fire(document, new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    await pass(500);
    moods.add(bird().querySelector("svg").getAttribute("class").split(" ")[1]);
    expect(bird().style.transform).not.toContain("translate(48px");
  }
  expect([...moods].some((m) => ["h-stretch", "h-look", "h-peck"].includes(m))).toBe(true);
});

test("Calm: it never wanders", async () => {
  localStorage.setItem("helperCalm:", "1");
  for (let t = 0; t < 400; t += 1) await pass(1000);
  expect(has("helper-strolling")).toBe(false);
});

test("left alone for long it plays; the moment someone is back, all is put right", async () => {
  const box = { left: 300, top: 200, width: 200, height: 40, right: 500, bottom: 240 };
  query("main h1").getBoundingClientRect = () => box;
  query("[data-helper-letters]").getBoundingClientRect = () => box;
  window.CSS = { highlights: new Map() };
  window.Highlight = class {};
  Range.prototype.getBoundingClientRect = () => ({ ...box, width: 12 });

  // two minutes alone: it sits on things
  await until(() => has("helper-strolling") && bird().style.transform.includes("translate(") && query(".h-fly"), 150000);
  // longer: it borrows a letter and says hello
  await until(() => query(".helper-chatter"), 400000);
  await until(() => query(".helper-carried"), 400000);
  expect(window.CSS.highlights.has("helper-letter")).toBe(true);
  // the page itself is not touched
  expect(query("[data-helper-letters]").textContent).toBe("Demo Shop");

  await fire(document, new MouseEvent("pointermove", { clientX: 10, clientY: 10, bubbles: true }));
  expect(query(".helper-carried")).toBeNull();
  expect(query(".helper-chatter")).toBeNull();
  expect(window.CSS.highlights.has("helper-letter")).toBe(false);
  await until(() => !has("helper-strolling"), 4000);
});

test('"Ask Chiku" in the menu opens its questions', async () => {
  await act(async () => helperAsk());
  await pass(50);
  expect(query('[role="dialog"]').getAttribute("aria-label")).toBe("Ask Chiku");
});

test("its eyes follow the mouse", async () => {
  await fire(document, new MouseEvent("pointermove", { clientX: 500, clientY: 0, bubbles: true }));
  expect(query(".print\\:hidden").style.getPropertyValue("--look-x")).toBe("7.0px");
});
