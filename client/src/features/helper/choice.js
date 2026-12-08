// The little helper bird each person chooses for themselves. Kept in this
// browser only, one choice per login, like the look of the app.
export const HELPERS = [
  { id: "chiku", label: "Chiku", note: "A round yellow chick." },
  { id: "momo", label: "Momo", note: "A baby owl with big eyes." },
  { id: "off", label: "No helper", note: "Nothing extra on the screen." },
];

export const DEFAULT_HELPER = "chiku";
export const HELPER_CHANGED = "helper:changed";

const keyFor = () => `helper:${localStorage.getItem("userId") || ""}`;

export const getHelper = () => {
  try {
    const saved = localStorage.getItem(keyFor());
    return HELPERS.some((h) => h.id === saved) ? saved : DEFAULT_HELPER;
  } catch {
    return DEFAULT_HELPER;
  }
};

export const setHelper = (id) => {
  try {
    localStorage.setItem(keyFor(), id);
  } catch {
    /* private window: the choice lasts until the page is closed */
  }
  window.dispatchEvent(new Event(HELPER_CHANGED));
};
