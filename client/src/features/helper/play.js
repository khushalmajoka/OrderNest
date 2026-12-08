// What the bird plays with. Nothing on the page is ever changed: a thing it
// "takes" is only made invisible and a copy of it is moved about, so putting it
// all back is instant.
import { sizes } from "./places";
import { isEmptyArea } from "./spot";

export const LINES = [
  "Still here! Tap me if you need help.",
  "A little break? Have some water.",
  "I am keeping an eye on the shop.",
  "Stretch your arms for a moment.",
  "Good work today!",
];

// small things it thinks about while someone is working
export const THOUGHTS = [
  "Hmm... what shall I do next?",
  "You are doing great!",
  "Stuck somewhere? Tap me.",
  "Tweet tweet.",
  "I like this shop.",
  "Remember to drink some water.",
];

const HIDE = "helper-letter";
const AWAY = "data-helper-away";

export const homeTop = () => {
  const s = sizes();
  return window.innerHeight - s.bottom - s.bird;
};

// a place on the screen, as the bird counts it: from its nest, and never outside
export const spot = (left, top) => {
  const s = sizes();
  const x = Math.min(Math.max(left, 4), window.innerWidth - s.bird - 4);
  const y = Math.min(Math.max(top, 2), homeTop());
  return { x: Math.round(x - s.left), y: Math.round(y - homeTop()) };
};

// where the words of something really are (a heading's box is wider than its text)
export const textBox = (el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const box = range.getBoundingClientRect?.();
  return box?.width ? box : el.getBoundingClientRect();
};

const onScreen = (box) => box.width >= 40 && box.height > 0 && box.top >= 0 && box.right <= window.innerWidth + 1 && box.top < window.innerHeight - 30;

// has an edge one can see, so sitting on it looks right
const solid = (el) => {
  const look = window.getComputedStyle(el);
  const painted = look.backgroundColor && !["rgba(0, 0, 0, 0)", "transparent"].includes(look.backgroundColor);
  return painted || parseFloat(look.borderTopWidth) > 0 || (look.boxShadow && look.boxShadow !== "none");
};

const isHeading = (el) => el.matches("h1, h2, h3, [data-helper-letters]");
// the line a bird's feet go on
const edgeOf = (el) => {
  if (!isHeading(el)) return el.getBoundingClientRect();
  const box = textBox(el);
  return { left: box.left, width: box.width, height: box.height, right: box.right, top: box.top + box.height * 0.16, bottom: box.bottom };
};

// the things on screen it can sit on: headings, cards, tables, buttons
export const perches = (ignore) => {
  const room = sizes().bird * 0.9;
  return [...document.querySelectorAll("main h1, main h2, main h3, main section, main table, main button, main .rounded-lg, main .rounded-xl, main .rounded-2xl")].filter((el) => {
    if (ignore?.contains(el) || el.closest("[hidden]") || !(isHeading(el) || solid(el))) return false;
    const edge = edgeOf(el);
    return onScreen(edge) && edge.top >= room;
  });
};

// feet on the edge: the toes hang a little over it
export const seatOn = (el, share) => {
  const s = sizes();
  const edge = edgeOf(el);
  return spot(edge.left + edge.width * share - s.bird / 2, edge.top - s.bird * 0.9);
};

// the page's names in the top bar, to hang from or kick
export const menuItems = () =>
  [...document.querySelectorAll('nav ul a, nav [aria-label="Manage"]')].filter((el) => onScreen(el.getBoundingClientRect()));

const headings = () => [...document.querySelectorAll("main h1, main h2, main h3")].filter((el) => onScreen(textBox(el)));
export const heading = () => headings()[0];

// a heading with free room after it for something this wide, else the page's first
export const headingWithRoom = (width, ignore) =>
  headings().find((el) => {
    const words = textBox(el);
    const after = { left: words.right + 4, top: words.top, width, height: words.height };
    return after.left + width < window.innerWidth && isEmptyArea(after, ignore);
  }) || heading();

export const logo = () => {
  const img = document.querySelector("nav img");
  return img && onScreen(img.getBoundingClientRect()) ? img : null;
};

// the shop's name as it is written, if the browser can hide a part of it without
// changing the page
const nameParts = () => {
  const holder = document.querySelector("[data-helper-letters]");
  const node = holder && [...holder.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  return node && window.CSS?.highlights && window.Highlight ? { holder, node } : null;
};

const partOfName = (pick) => {
  const found = nameParts();
  if (!found) return null;
  const at = pick(found.node.textContent);
  const range = document.createRange();
  range.setStart(found.node, at.start);
  range.setEnd(found.node, at.end);
  const box = range.getBoundingClientRect();
  // cut off by a long name on a small screen: leave it alone
  if (!box.width || box.right > window.innerWidth) return null;
  return { range, box, holder: found.holder };
};

// the last word of the name ("Gallery" of "Shyam Gallery")
export const nameWord = () =>
  partOfName((text) => {
    const word = [...text.matchAll(/\S+/g)].pop();
    return { start: word.index, end: word.index + word[0].length };
  });

export const nameLetter = (turn) =>
  partOfName((text) => {
    const places = [...text].map((c, i) => (c.trim() ? i : -1)).filter((i) => i >= 0);
    const start = places[(turn * 3) % places.length];
    return { start, end: start + 1 };
  });

const LOOK = ["font", "color", "letterSpacing", "backgroundColor", "borderRadius", "padding", "display", "alignItems", "gap"];

// how words are written: what changes on the way when they join other words
export const writtenLike = (el) => {
  const look = window.getComputedStyle(el);
  return { fontFamily: look.fontFamily, fontSize: look.fontSize, fontWeight: look.fontWeight, color: look.color, letterSpacing: look.letterSpacing };
};

// the copy that gets moved about
const prop = (stage, node, box) => {
  node.setAttribute("class", `${node.getAttribute("class") || ""} helper-prop`);
  Object.assign(node.style, { left: `${box.left}px`, top: `${box.top}px`, width: "auto", height: `${box.height}px`, margin: "0" });
  stage.append(node);
  return {
    node,
    home: { left: box.left, top: box.top },
    width: box.width,
    height: box.height,
    // look: how it should be written by the time it gets there
    moveTo(left, top, ms, { turn = 0, ease = "ease-in-out", scale = 1, look } = {}) {
      node.style.transition = ["transform", "font-size", "font-weight", "color", "letter-spacing"].map((what) => `${what} ${ms}ms ${ease}`).join(", ");
      Object.assign(node.style, look);
      node.style.transform = `translate(${Math.round(left - box.left)}px, ${Math.round(top - box.top)}px) rotate(${turn}deg) scale(${scale})`;
    },
  };
};

export const takeText = (stage, part) => {
  const copy = document.createElement("span");
  copy.style.display = "inline-block";
  copy.textContent = part.range.toString();
  const own = writtenLike(part.holder);
  Object.assign(copy.style, own, { lineHeight: `${part.box.height}px` });
  window.CSS.highlights.set(HIDE, new window.Highlight(part.range));
  return { ...prop(stage, copy, part.box), own };
};

export const takeThing = (stage, el) => {
  const box = el.getBoundingClientRect();
  const copy = el.cloneNode(true);
  // a picture of the thing only: it does nothing and nothing can find it
  [copy, ...copy.querySelectorAll("*")].forEach((part) => {
    ["id", "href", "role", "name", "aria-current", "aria-label", "data-helper-letters", "alt"].forEach((a) => part.removeAttribute(a));
  });
  const look = window.getComputedStyle(el);
  LOOK.forEach((key) => {
    copy.style[key] = look[key];
  });
  el.setAttribute(AWAY, "");
  const made = prop(stage, copy, box);
  copy.style.width = `${box.width}px`;
  return made;
};

// where else the logo can go. left and top are for its full size; scale shrinks
// it about its middle
export const logoPlaces = (size, ignore) => {
  const places = [];
  // (below: the bird admires it from underneath, not over the words beside it)
  const middle = (x, y, scale = 1) => ({ left: x - size.width / 2, top: y - size.height / 2, scale, below: true });
  const title = heading();
  if (title) {
    const words = textBox(title);
    const y = words.top + words.height / 2;
    if (words.left >= size.width + 10) places.push(middle(words.left - size.width / 2 - 8, y));
    if (words.right + size.width + 10 < window.innerWidth) places.push(middle(words.right + size.width / 2 + 8, y));
  }
  const items = menuItems();
  const item = items.find((el) => el.getAttribute("aria-current") === "page") || items[0];
  if (item) {
    const box = item.getBoundingClientRect();
    const small = 0.62;
    const x = box.left - (size.width * small) / 2 - 2;
    const y = box.top + box.height / 2;
    const area = { left: x - (size.width * small) / 2, top: y - 12, width: size.width * small, height: 24 };
    if (isEmptyArea(area, ignore)) places.push(middle(x, y, small));
  }
  const face = document.querySelector("[data-helper-avatar]");
  const box = face?.getBoundingClientRect();
  if (box?.width && box.top >= 0 && box.right <= window.innerWidth) {
    places.push({ ...middle(box.left + box.width / 2, box.top + box.height / 2, box.width / size.width), instead: face });
  }
  return places;
};

// the charts on screen with at least two bars to knock over
export const barCharts = (ignore) =>
  [...document.querySelectorAll('main svg[role="img"]')]
    .filter((svg) => !ignore?.contains(svg))
    .map((svg) =>
      [...svg.querySelectorAll("rect")].filter((bar) => {
        const box = bar.getBoundingClientRect();
        return box.height >= 8 && box.top >= 0 && box.bottom <= window.innerHeight;
      })
    )
    .filter((bars) => bars.length > 1);

// copies of the bars, each standing on its bottom right corner
export const takeBars = (stage, bars) =>
  bars.map((bar) => {
    const box = bar.getBoundingClientRect();
    const copy = document.createElement("span");
    copy.setAttribute("class", "helper-prop");
    Object.assign(copy.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      background: bar.getAttribute("fill") || "currentColor",
      borderRadius: "1.5px",
      transformOrigin: "100% 100%",
    });
    bar.setAttribute(AWAY, "");
    stage.append(copy);
    return {
      left: box.left,
      height: box.height,
      tip(angle, ms, ease) {
        copy.style.transition = `transform ${ms}ms ${ease}`;
        copy.style.transform = `rotate(${angle}deg)`;
      },
    };
  });

// everything goes straight back
export const giveBack = (stage) => {
  stage?.replaceChildren();
  window.CSS?.highlights?.delete(HIDE);
  document.querySelectorAll(`[${AWAY}]`).forEach((el) => el.removeAttribute(AWAY));
};

// the thing dips a little under the bird; cancelling puts it straight back
export const dip = (el) =>
  el.animate?.([{ transform: "translateY(0)" }, { transform: "translateY(5px)" }, { transform: "translateY(0)" }], { duration: 420, iterations: 2 });
