// How a product name is written, the way shopping websites write it. The server does the same when the
// name is saved (ProductNames.java): keep the two the same. This is only used to show, before saving, how it
// will be written.
//  - each main word starts with a capital; small words (with, and, of, ...) stay small
//  - short codes (LED, MDF, 3D, A4) and mixed words (iPhone) stay as typed
//  - a size is written "17 x 23"
//  - a name typed in capitals only is written normally
const SMALL = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "of", "on", "or", "per", "the", "to", "with", "without", "x"]);
const UNITS = new Set(["cm", "mm", "m", "kg", "g", "gm", "ml", "l", "ltr", "inch", "inches", "ft", "pc", "pcs", "sq"]);
const SIZE = /(?<![\p{L}\p{N}.])(\d+(?:\.\d+)?)\s*[/xX×*]\s*(\d+(?:\.\d+)?)(?:\s*[/xX×*]\s*(\d+(?:\.\d+)?))?(?![\p{L}\p{N}])/gu;

const lettersOf = (word) => word.replace(/[^\p{L}]/gu, "");
const capital = (word) => (word ? word[0].toUpperCase() + word.slice(1) : word);

const writeWord = (word, edge, previous) => {
  if (!word) return word;
  const letters = lettersOf(word);
  if (!letters) return word;
  const lower = word.toLowerCase();
  if (UNITS.has(lower) && /\d/.test(previous)) return lower;
  const hasDigit = /\d/.test(word);
  const upper = letters === letters.toUpperCase() && letters !== letters.toLowerCase();
  const inner = letters !== letters.toLowerCase() && letters !== capital(letters.toLowerCase());
  if (hasDigit && word !== lower) return word;
  if (upper && [...letters].length >= 2 && [...letters].length <= 4) return word;
  if (inner) return word;
  if (!edge && SMALL.has(lower)) return lower;
  let built = "";
  let start = true;
  for (const c of word) {
    if (/\p{L}/u.test(c)) {
      built += start ? c.toUpperCase() : c.toLowerCase();
      start = false;
    } else {
      built += c;
      start = c === "-" || c === "/" || c === "(" || c === '"' || c === "“" || c === "[";
    }
  }
  return built;
};

export const writeProductName = (name) => {
  const sized = String(name ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(SIZE, (_m, a, b, c) => `${a} x ${b}${c !== undefined ? ` x ${c}` : ""}`);
  const letters = [...sized].filter((ch) => /\p{L}/u.test(ch)).length;
  const shout = sized.replaceAll(" x ", " X "); // the "x" of a size is small even in a name typed in capitals
  const shouting = letters > 4 && shout === shout.toUpperCase() && shout !== shout.toLowerCase();
  const words = sized.split(" ");
  return words.map((w, i) => writeWord(shouting ? w.toLowerCase() : w, i === 0 || i === words.length - 1, i === 0 ? "" : words[i - 1])).join(" ");
};
