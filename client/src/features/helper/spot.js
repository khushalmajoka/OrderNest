// What the helper bird says about a box, and where it may stand without
// covering anything.

// "" = nothing to say. An empty box is only a problem when the person tries to save.
export const fieldProblem = (field, { onSubmit = false } = {}) => {
  if (!field?.validity || field.validity.valid) return "";
  const value = field.value || "";
  if (!value) return onSubmit ? "Please fill in this box." : "";
  if (field.type === "tel") {
    const digits = value.replace(/\D/g, "").length;
    if (digits < 10) return `The phone number needs 10 digits. You typed ${digits}.`;
    if (!/^[6-9]/.test(value)) return "A mobile number starts with 6, 7, 8 or 9.";
  }
  if (field.type === "email") return "Please check the email address, for example name@example.com.";
  return field.title || field.validationMessage || "Please check this box.";
};

const GAP = 10;
const EDGE = 8;
const MIN_BUBBLE = 150;
const MAX_BUBBLE = 250;
const BUBBLE_ROOM = 116;

// A place beside a box where the bird and its speech bubble fit.
//   field: the box; around: the window it is in (or the box itself)
//   view: { width, height }; bird: its size; isFree(area): is nothing there?
// Returns { side, x, y, width, above } or null (no room: say it inside the form)
export const findPerch = (field, around, view, bird, isFree = () => true) => {
  const middle = (field.top + field.bottom) / 2;
  const y = Math.min(Math.max(middle - bird / 2, EDGE), view.height - bird - EDGE);
  const above = y > BUBBLE_ROOM + EDGE;
  const sides = [
    { side: "right", space: view.width - around.right - GAP - EDGE },
    { side: "left", space: around.left - GAP - EDGE },
  ];
  for (const { side, space } of sides) {
    const width = Math.min(space, MAX_BUBBLE);
    if (width < MIN_BUBBLE) continue;
    const x = side === "right" ? around.right + GAP : around.left - GAP - bird;
    const area = {
      left: side === "right" ? x : x + bird - width,
      top: above ? y - BUBBLE_ROOM : y,
      width,
      height: bird + BUBBLE_ROOM,
    };
    if (isFree(area)) return { side, x, y, width, above };
  }
  return null;
};

const CONTROLS = 'a, button, input, select, textarea, label, summary, [role="button"], [role="dialog"], [role="menu"], [role="listbox"]';
const CONTENT = `${CONTROLS}, td, th, img, svg, canvas`;

// nine points spread over an area
const points = ({ left, top, width, height }) =>
  [left + 4, left + width / 2, left + width - 4].flatMap((x) => [top + 4, top + height / 2, top + height - 4].map((y) => [x, y]));

// the topmost thing at a point, not counting the bird itself
const topAt = (x, y, ignore) => document.elementsFromPoint?.(x, y).find((el) => !ignore?.contains(el));

// Would the bird sit on a button, a box or a link?
export const coversControl = (area, ignore) => points(area).some(([x, y]) => Boolean(topAt(x, y, ignore)?.closest(CONTROLS)));

// Is there nothing at all to read or press in this area?
export const isEmptyArea = (area, ignore) =>
  points(area).every(([x, y]) => {
    const el = topAt(x, y, ignore);
    if (!el) return true;
    if (el.closest(CONTENT)) return false;
    return ![...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
  });
