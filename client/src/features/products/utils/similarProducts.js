// While a product name is typed: is there already a product with this name, or one that looks
// like it? (Only a hint on the screen: the server still refuses the same name twice.)

const norm = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
const wordsOf = (text) =>
  norm(text)
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)); // frames = frame

// 1 when a word is one letter away from the other (a typing slip)
const nearly = (a, b) => {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1); // one letter changed
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i); // one letter more or less
};

// families: [{ _id, name, sizes: [{ active }] }]; ownId: the product being edited (not compared with itself)
// -> { same: the product with exactly this name (or null), similar: up to 5 other products that look alike }
export const findSimilar = (typed, families, ownId = null) => {
  const key = norm(typed);
  const typedWords = wordsOf(typed).filter((w) => w.length >= 3);
  if (key.length < 2) return { same: null, similar: [] };
  let same = null;
  const scored = [];
  for (const f of families) {
    if (f._id === ownId) continue;
    if (norm(f.name) === key) {
      same = f;
      continue;
    }
    const theirs = wordsOf(f.name).filter((w) => w.length >= 3);
    const shared = typedWords.filter((w) => theirs.some((t) => nearly(w, t))).length;
    const within = key.length >= 3 && (norm(f.name).includes(key) || key.includes(norm(f.name)));
    if (shared > 0 || within) scored.push({ f, score: shared + (within ? 1 : 0) });
  }
  scored.sort((a, b) => b.score - a.score || a.f.name.localeCompare(b.f.name));
  return { same, similar: scored.slice(0, 5).map((s) => s.f) };
};

export const isArchived = (family) => (family.sizes || []).length > 0 && family.sizes.every((s) => s.active === false);
