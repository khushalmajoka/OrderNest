// Finding the right question, and the thing on the screen it talks about.

// words that say nothing about the subject
const FILLER = new Set(["how", "do", "does", "i", "a", "an", "the", "to", "my", "can", "is", "what", "where", "me"]);

const words = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// every real word must be in the question or its answer; hits in the question come first
export const matchQuestions = (questions, search, limit = 5) => {
  const typed = words(search);
  const wanted = typed.filter((w) => !FILLER.has(w));
  const need = wanted.length ? wanted : typed;
  const inTitle = (x) => need.filter((w) => x.q.toLowerCase().includes(w)).length;
  return questions
    .filter((x) => need.every((w) => `${x.q} ${x.a}`.toLowerCase().includes(w)))
    .sort((a, b) => inTitle(b) - inTitle(a))
    .slice(0, limit);
};

// before anything is typed: first the questions about the screen you are on
export const suggestedFor = (questions, path, limit = 4) => {
  const here = questions.filter((x) => x.show?.path.split("?")[0] === path);
  const rest = questions.filter((x) => !here.includes(x));
  return [...here, ...rest].slice(0, limit);
};

// the button or box a "Show me" points at: by CSS selector, or by the words on it
export const findOnScreen = ({ selector, label }, ignore) => {
  const candidates = [...document.querySelectorAll(selector || "main button, main a, header button, header a")];
  return candidates.find(
    (el) => !ignore?.contains(el) && el.offsetParent !== null && !el.closest("[hidden]") && (!label || el.textContent.trim().includes(label))
  );
};
