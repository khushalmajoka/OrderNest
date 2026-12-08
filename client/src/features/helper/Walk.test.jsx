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
// nobody about, until the bird is busy with this
const doing = () => query("[data-doing]")?.getAttribute("data-doing");
const untilDoing = (name) => until(() => doing() === name, 900000);
// ...and walking out to the right
const untilWalk = async () => {
  await untilDoing("cross");
  await until(() => query(".h-go-right") && x() > 0);
};
const touch = () => fire(document, new MouseEvent("pointermove", { clientX: 10, clientY: 10, bubbles: true }));
const bird = () => query(".helper-bird");
const has = (name) => bird().classList.contains(name);
const x = () => Number(/translate\((-?[\d.]+)px/.exec(bird().style.transform)?.[1]);

// the test browser has nothing laid out: say what is at each point of the screen
let thing;
const somethingWhere = (test) => {
  thing = document.body.appendChild(document.createElement("button"));
  document.elementsFromPoint = (px, py) => (test(px, py) ? [thing] : []);
};

// the shortest of every stay, so the tests are the same each time
const shortest = { getRandomValues: (list) => list.fill(0) };

beforeEach(async () => {
  Object.defineProperty(window, "crypto", { value: shortest, configurable: true });
  jest.useFakeTimers();
  // the same clock each run: what it picks next goes by the time
  jest.setSystemTime(1800000000000);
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
  document.querySelectorAll("nav").forEach((nav) => nav.remove());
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

test("with someone there it keeps busy without crossing: it peeks from edges, thinks and stretches", async () => {
  const moods = new Set();
  const names = new Set();
  const places = new Set();
  let thought = false;
  for (let t = 0; t < 170000; t += 500) {
    if (t % 30000 === 0) await fire(document, new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    await pass(500);
    moods.add(bird().querySelector("svg").getAttribute("class").split(" ")[1]);
    if (doing()) names.add(doing());
    if (has("helper-peeking")) places.add(bird().style.transform);
    if (query(".helper-chatter")) thought = true;
  }
  expect([...names]).toEqual(["peek"]);
  expect(places.size).toBeGreaterThan(2);
  expect(thought).toBe(true);
  expect([...moods].some((m) => ["h-stretch", "h-look", "h-peck", "h-party"].includes(m))).toBe(true);
});

test("a thought goes away by itself", async () => {
  await until(() => query(".helper-chatter"), 80000);
  await until(() => !query(".helper-chatter"), 6000);
});

test("a minute with nobody about, and it starts to play", async () => {
  await pass(55000);
  expect(["peek", undefined]).toContain(doing());
  await until(() => doing() && doing() !== "peek", 20000);
});

test("Calm: it never wanders", async () => {
  localStorage.setItem("helperCalm:", "1");
  for (let t = 0; t < 400; t += 1) await pass(1000);
  expect(has("helper-strolling")).toBe(false);
});

// things on a screen laid out for the games
const layOut = () => {
  const place = (el, left, top, width, height) => {
    el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height });
  };
  const nav = document.body.appendChild(document.createElement("nav"));
  nav.innerHTML = '<img src="logo.png" alt="Shop Logo"><ul><li><a href="/shop/orders" aria-current="page">Orders</a></li></ul>';
  place(nav.querySelector("img"), 20, 10, 40, 40);
  place(nav.querySelector("a"), 500, 14, 90, 36);
  place(query("main h1"), 300, 200, 200, 40);
  place(query("[data-helper-letters]"), 70, 18, 120, 24);
  window.CSS = { highlights: new Map() };
  window.Highlight = class {};
  Range.prototype.getBoundingClientRect = function () {
    const heading = this.startContainer.nodeName === "H1";
    return heading ? { left: 300, top: 205, width: 90, height: 30, right: 390, bottom: 235 } : { left: 110, top: 18, width: 50, height: 24, right: 160, bottom: 42 };
  };
  return nav;
};
const copy = () => query(".helper-prop");

test.each(["word", "letter"])("a borrowed %s changes its writing on the way, there and back", async (name) => {
  const nav = layOut();
  query("[data-helper-letters]").style.cssText = "font-size: 20px; font-weight: 600";
  query("main h1").style.cssText = "font-size: 32px; font-weight: 700";
  await untilDoing(name);
  await until(() => copy(), 12000);
  // a word comes from the shop's name; a letter from it or from the heading
  const own = copy().style.fontSize;
  const [weight, other] = own === "20px" ? ["600", "32px"] : ["700", "20px"];
  await until(() => copy().style.fontSize === other, 8000);
  expect(copy().style.transition).toContain("font-size 1900ms");
  // on the way back it is told at the start, not when it has arrived
  await until(() => copy().style.fontSize !== other, 30000);
  expect(copy().style.fontSize).toBe(own);
  expect(copy().style.fontWeight).toBe(weight);
  expect(copy().style.transition).toContain("font-size 1900ms");
  expect(window.CSS.highlights.has("helper-letter")).toBe(true);
  await until(() => !copy(), 8000);
  nav.remove();
});

const chanceOfLast = () => Object.defineProperty(window, "crypto", { value: { getRandomValues: (list) => list.fill(0xffffffff) }, configurable: true });

test("the logo can take the place of the person's picture", async () => {
  const nav = layOut();
  const face = nav.appendChild(document.createElement("span"));
  face.setAttribute("data-helper-avatar", "");
  face.getBoundingClientRect = () => ({ left: 900, top: 18, width: 28, height: 28, right: 928, bottom: 46 });
  await untilDoing("logo");
  // the last of the places
  chanceOfLast();
  await until(() => face.hasAttribute("data-helper-away"), 30000);
  expect(copy().style.transform).toContain("scale(0.7)");
  await until(() => !copy(), 60000);
  expect(face.hasAttribute("data-helper-away")).toBe(false);
  nav.remove();
});

test.each([
  ["word", "Shop"],
  ["letter", null],
])("left alone, it borrows a %s of the shop's name and brings it back", async (name, text) => {
  const nav = layOut();
  await untilDoing(name);
  await until(() => copy(), 8000);
  if (text) expect(copy().textContent).toBe(text);
  expect(window.CSS.highlights.has("helper-letter")).toBe(true);
  // the page itself is not touched
  expect(query("[data-helper-letters]").textContent).toBe("Demo Shop");
  await until(() => !copy(), 20000);
  expect(window.CSS.highlights.has("helper-letter")).toBe(false);
  nav.remove();
});

test.each(["logo", "pull"])("the %s game only moves a copy, and puts all back", async (name) => {
  const nav = layOut();
  await untilDoing(name);
  await until(() => copy(), 12000);
  const away = nav.querySelector("[data-helper-away]");
  expect(away.tagName).toBe(name === "logo" ? "IMG" : "A");
  // the copy cannot be pressed or found
  expect(copy().getAttribute("href")).toBeNull();
  await until(() => copy().style.transform.includes("translate"), 8000);
  await until(() => !copy(), 30000);
  expect(nav.querySelector("[data-helper-away]")).toBeNull();
  nav.remove();
});

test("someone comes back in the middle of a game: all is put right at once", async () => {
  const nav = layOut();
  await untilDoing("pull");
  await until(() => copy(), 12000);
  await touch();
  // the copy slides home, and within a moment the real thing is there again
  expect(copy().style.transform).toBe("none");
  expect(copy().style.transition).toContain("350ms");
  await pass(400);
  expect(copy()).toBeNull();
  expect(nav.querySelector("[data-helper-away]")).toBeNull();
  await until(() => !has("helper-strolling"), 6000);
  expect(doing()).toBeUndefined();
  nav.remove();
});

const nestX = () => Number(/translateX\((-?[\d.]+)px/.exec(query(".helper-home").style.transform)?.[1] || 0);
const far = () => window.innerWidth - 120;
const mood = () => bird().querySelector("svg").getAttribute("class").split(" ")[1];

test("it drags its nest to the other corner on foot, and lives there a while", async () => {
  await untilDoing("house");
  const moods = new Set();
  await until(() => {
    moods.add(mood());
    return nestX() === far() && bird().style.transform.includes(`translate(${far()}px, 0px)`) && !has("helper-away");
  }, 20000);
  // pulled, then pushed: never flown
  expect(moods).toContain("h-dragleft");
  expect(moods).toContain("h-dragright");
  expect(moods).not.toContain("h-fly");
  await pass(10000);
  expect(nestX()).toBe(far());
  // and in the end drags it home again by itself
  await until(() => !has("helper-strolling"), 90000);
  expect(query(".helper-home").style.transform).toBe("");
});

test("someone comes back while the nest is away: it drags it home quickly", async () => {
  await untilDoing("house");
  await until(() => nestX() === far(), 20000);
  query(".helper-home").getBoundingClientRect = () => ({ left: 8 + far() });
  bird().getBoundingClientRect = () => ({ left: 22 + far(), top: window.innerHeight - 92, width: 76, height: 76 });
  await touch();
  const moods = new Set();
  await until(() => {
    moods.add(mood());
    return !has("helper-strolling");
  }, 6000);
  expect(moods).toContain("h-dragright");
  expect(query(".helper-home").style.transform).toBe("");
});

test("flies in curves: no sharp turns", async () => {
  await untilDoing("flit");
  const seen = [];
  await until(() => {
    const point = /translate\((-?[\d.]+)px, (-?[\d.]+)px/.exec(bird().style.transform);
    if (point) seen.push([Number(point[1]), Number(point[2])]);
    return doing() !== "flit";
  }, 20000);
  const steps = seen.filter((p, i) => !i || p[0] !== seen[i - 1][0] || p[1] !== seen[i - 1][1]);
  const ways = steps.slice(1).map((p, i) => [p[0] - steps[i][0], p[1] - steps[i][1]]).filter(([a, b]) => Math.hypot(a, b) > 6);
  const turns = ways.slice(1).map((w, i) => Math.abs(Math.atan2(ways[i][0] * w[1] - ways[i][1] * w[0], ways[i][0] * w[0] + ways[i][1] * w[1])) * (180 / Math.PI));
  expect(steps.length).toBeGreaterThan(20);
  expect(Math.max(...turns)).toBeLessThan(45);
});

test("while out it also dances, dozes and has thoughts", async () => {
  await untilDoing("middle");
  const moods = new Set();
  let said = false;
  await until(() => {
    moods.add(mood());
    if (query(".helper-chatter")) said = true;
    return doing() !== "middle";
  }, 90000);
  expect(moods).toContain("h-dance");
  expect(moods).toContain("h-sleep");
  expect(said).toBe(true);
});

test("the bars of a chart go over one after another, and are stood up again", async () => {
  const chart = query("main").appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  chart.setAttribute("role", "img");
  const bars = [0, 1, 2, 3].map((i) => {
    const bar = chart.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "rect"));
    bar.setAttribute("fill", "#c2410c");
    bar.getBoundingClientRect = () => ({ left: 300 + i * 20, top: 300, width: 16, height: 100, right: 316 + i * 20, bottom: 400 });
    return bar;
  });
  await untilDoing("domino");
  const copies = () => [...document.querySelectorAll(".helper-prop")];
  await until(() => copies().length === 4, 12000);
  expect(bars.every((bar) => bar.hasAttribute("data-helper-away"))).toBe(true);
  await until(() => copies()[0].style.transform, 3000);
  // the first goes first; the last lies flat
  expect(copies()[3].style.transform).toBe("");
  await until(() => copies()[3].style.transform === "rotate(90deg)", 3000);
  // each leaning a little less than the one it lies on
  const angles = copies().map((c) => parseFloat(c.style.transform.slice(7)));
  expect(angles).toEqual([...angles].sort((a, b) => a - b));
  expect(angles[0]).toBeGreaterThan(45);
  expect(angles[0]).toBeLessThan(80);
  await until(() => copies()[0].style.transform === "rotate(0deg)", 40000);
  await until(() => !copies().length, 5000);
  expect(bars.some((bar) => bar.hasAttribute("data-helper-away"))).toBe(false);
});

const chanceOf = (share) =>
  Object.defineProperty(window, "crypto", { value: { getRandomValues: (list) => list.fill(Math.floor(share * 2 ** 32)) }, configurable: true });

test.each([0, 1, 2, 3, 4])("flight shape %d has no sharp turns", async (shape) => {
  query("main h1").getBoundingClientRect = () => ({ left: 640, top: 320, width: 200, height: 40, right: 840, bottom: 360 });
  Range.prototype.getBoundingClientRect = () => ({ left: 640, top: 320, width: 200, height: 40, right: 840, bottom: 360 });
  chanceOf((shape + 0.5) / 5);
  await untilDoing("tour");
  const seen = [];
  await until(() => {
    const point = /translate\((-?[\d.]+)px, (-?[\d.]+)px/.exec(bird().style.transform);
    if (point) seen.push([Number(point[1]), Number(point[2])]);
    return mood() !== "h-fly" && seen.length > 3;
  }, 20000);
  const steps = seen.filter((p, i) => !i || p[0] !== seen[i - 1][0] || p[1] !== seen[i - 1][1]);
  const ways = steps.slice(1).map((p, i) => [p[0] - steps[i][0], p[1] - steps[i][1]]).filter(([a, b]) => Math.hypot(a, b) > 6);
  const turns = ways.slice(1).map((w, i) => Math.abs(Math.atan2(ways[i][0] * w[1] - ways[i][1] * w[0], ways[i][0] * w[0] + ways[i][1] * w[1])) * (180 / Math.PI));
  expect(steps.length).toBeGreaterThan(8);
  expect(Math.max(...turns)).toBeLessThan(45);
});

// figures on a card, big and bold
const figures = () =>
  ["₹6,000", "12", "105"].map((text) => {
    const figure = query("main").appendChild(document.createElement("p"));
    figure.textContent = text;
    figure.style.fontSize = "24px";
    figure.getBoundingClientRect = () => ({ left: 300, top: 300, width: 60, height: 30, right: 360, bottom: 330 });
    return figure;
  });
const copies = () => [...document.querySelectorAll(".helper-prop")];

test("adds figures to the end of a big number, and later takes every one back", async () => {
  const nav = layOut();
  const cards = figures();
  await untilDoing("numbers");
  await until(() => copies().length === 3, 40000);
  // the real figures keep their text: they are only out of sight
  expect(cards.map((c) => c.textContent)).toEqual(["₹6,000", "12", "105"]);
  expect(copies().every((c) => /^\d$/.test(c.textContent))).toBe(true);
  // crooked, so nobody takes them for the real amount
  await until(() => copies().every((c) => /rotate\((8|-9)deg\)/.test(c.style.transform)), 8000);
  await until(() => !copies().length, 90000);
  expect(window.CSS.highlights.has("helper-letter")).toBe(false);
  nav.remove();
});

test("someone is back while figures are moved: all gone in a moment", async () => {
  const nav = layOut();
  figures();
  await untilDoing("numbers");
  await until(() => copies().length === 2, 40000);
  await fire(document.body, new MouseEvent("pointerdown", { bubbles: true }));
  expect(copies()).toEqual([]);
  expect(window.CSS.highlights.has("helper-letter")).toBe(false);
  nav.remove();
});

test("takes a name out of the menu to its nest, goes about, and puts it back", async () => {
  const nav = layOut();
  nav.querySelector("a").innerHTML = "<span>Orders</span>";
  const name = nav.querySelector("a span");
  name.getBoundingClientRect = () => ({ left: 520, top: 20, width: 60, height: 22, right: 580, bottom: 42 });
  // nothing else here to take
  nav.querySelector("img").remove();
  await untilDoing("stash");
  await until(() => copy(), 12000);
  expect(name.hasAttribute("data-helper-away")).toBe(true);
  // left lying in the nest while it flies off and sleeps
  await until(() => mood() === "h-sleep", 60000);
  expect(copy().textContent).toBe("Orders");
  expect(name.hasAttribute("data-helper-away")).toBe(true);
  await until(() => !copy(), 40000);
  expect(name.hasAttribute("data-helper-away")).toBe(false);
  nav.remove();
});

test("left alone it sits on things, walks, turns back, sits in the middle and flies about", async () => {
  const nav = layOut();
  const seen = new Set();
  const moods = new Set();
  for (let t = 0; t < 1500000; t += 400) {
    await pass(400);
    if (doing()) seen.add(doing());
    moods.add(bird().querySelector("svg").getAttribute("class").split(" ")[1]);
  }
  ["tour", "cross", "flit", "middle", "house", "hang", "turnBack", "word", "pull", "stash", "logo", "letter"].forEach((name) => expect(seen).toContain(name));
  expect(moods).toContain("h-sit");
  nav.remove();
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
