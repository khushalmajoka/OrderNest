// Spelling hints for the product name. The word list (English) is downloaded only when it is first needed,
// and everything runs in the browser: nothing typed is sent anywhere. It only suggests; it never changes a name.
// Words the person marks "Keep as it is" are remembered on this computer. Words of products already in the
// shop's list count as right (shop words like "cutout" and Hindi words typed in English letters).
let loading = null;

const load = () => {
  if (!loading) {
    loading = Promise.all([
      import("nspell"),
      fetch(`${process.env.PUBLIC_URL || ""}/spelling/en.aff`).then((r) => (r.ok ? r.text() : Promise.reject(new Error("no list")))),
      fetch(`${process.env.PUBLIC_URL || ""}/spelling/en.dic`).then((r) => (r.ok ? r.text() : Promise.reject(new Error("no list")))),
    ])
      .then(([module, aff, dic]) => (module.default || module)({ aff, dic }))
      .catch(() => {
        loading = null; // try again next time; the page works without hints
        return null;
      });
  }
  return loading;
};

const IGNORE_KEY = "spellingKeep";
const kept = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(IGNORE_KEY)) || []);
  } catch {
    return new Set();
  }
};
export const keepWord = (word) => {
  try {
    const set = kept();
    set.add(word.toLowerCase());
    localStorage.setItem(IGNORE_KEY, JSON.stringify([...set].slice(-500)));
  } catch {
    /* storage blocked: the hint may come back, nothing else breaks */
  }
};

const wordsOf = (text) => String(text || "").match(/[A-Za-z][A-Za-z']{3,}/g) || [];

// Names of the shop's other products as a set of lower-case words
export const shopWords = (names) => new Set(names.flatMap((n) => wordsOf(n).map((w) => w.toLowerCase())));

// [{ word, suggestion }]: the words (4 letters or more, English letters only) that are not in the word list
export const spellingHints = async (text, known = new Set()) => {
  const words = [...new Set(wordsOf(text))];
  if (!words.length) return [];
  const spell = await load();
  if (!spell) return [];
  const keep = kept();
  const hints = [];
  for (const word of words) {
    const lower = word.toLowerCase();
    if (known.has(lower) || keep.has(lower) || spell.correct(word) || spell.correct(lower) || spell.correct(lower[0].toUpperCase() + lower.slice(1))) continue;
    const suggestion = spell.suggest(word)[0] || spell.suggest(lower)[0];
    if (suggestion && suggestion.toLowerCase() !== lower) hints.push({ word, suggestion });
  }
  return hints.slice(0, 3);
};
