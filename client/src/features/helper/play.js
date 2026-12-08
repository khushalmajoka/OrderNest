// What the bird finds to play with when the screen has been left alone for a
// while. Nothing on the page is ever changed: it only borrows a look.
import { sizes } from "./places";

export const LINES = [
  "Still here! Tap me if you need help.",
  "A little break? Have some water.",
  "I am keeping an eye on the shop.",
  "Stretch your arms for a moment.",
  "Good work today!",
];

const HIDE = "helper-letter";

// the things on screen it can sit on: the shop's name, headings, cards
export const perches = (ignore) =>
  [...document.querySelectorAll("[data-helper-letters], main h1, main h2, main section, main table, main button, main .rounded-lg, main .rounded-xl")].filter((el) => {
    if (ignore?.contains(el) || el.closest("[hidden]")) return false;
    const box = el.getBoundingClientRect();
    return box.width >= 60 && box.height > 0 && box.top >= 0 && box.top < window.innerHeight - 60 && box.right <= window.innerWidth;
  });

// where the bird sits on top of something, counted from its nest
export const seatOn = (el, share) => {
  const s = sizes();
  const box = el.getBoundingClientRect();
  const left = Math.min(Math.max(box.left + box.width * share - s.bird / 2, 4), window.innerWidth - s.bird - 4);
  const top = Math.max(box.top - s.bird * 0.82, 2);
  return { x: Math.round(left - s.left), y: Math.round(top - (window.innerHeight - s.bottom - s.bird)), left, top };
};

// one letter of the shop's name, with where it is and how it looks. null when the
// browser cannot hide a letter without changing the page
export const pickLetter = (turn) => {
  const holder = document.querySelector("[data-helper-letters]");
  const node = holder && [...holder.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  if (!node || !window.CSS?.highlights || !window.Highlight) return null;
  const places = [...node.textContent].map((c, i) => (c.trim() ? i : -1)).filter((i) => i >= 0);
  const at = places[(turn * 3 + 1) % places.length];
  const range = document.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + 1);
  const box = range.getBoundingClientRect();
  if (!box.width || box.right > window.innerWidth) return null;
  const look = window.getComputedStyle(holder);
  return {
    char: node.textContent[at],
    range,
    left: box.left,
    top: box.top,
    style: { font: look.font, color: look.color, letterSpacing: look.letterSpacing, lineHeight: `${box.height}px` },
  };
};

export const hideLetter = (range) => window.CSS?.highlights?.set(HIDE, new window.Highlight(range));
export const showLetter = () => window.CSS?.highlights?.delete(HIDE);

// the thing dips a little under the bird; cancelling puts it straight back
export const dip = (el) =>
  el.animate?.([{ transform: "translateY(0)" }, { transform: "translateY(5px)" }, { transform: "translateY(0)" }], { duration: 420, iterations: 2 });
