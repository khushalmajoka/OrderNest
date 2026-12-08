import { coversControl, fieldProblem, findPerch, isEmptyArea } from "./spot";

const box = (attributes, value) => {
  const input = document.createElement("input");
  Object.entries(attributes).forEach(([key, v]) => input.setAttribute(key, v));
  input.value = value;
  return input;
};
const phone = (value) => box({ type: "tel", pattern: "[6-9]{1}[0-9]{9}", required: "" }, value);

describe("what the bird says about a box", () => {
  test("a short or wrong phone number", () => {
    expect(fieldProblem(phone("98765"))).toBe("The phone number needs 10 digits. You typed 5.");
    expect(fieldProblem(phone("1234567890"))).toBe("A mobile number starts with 6, 7, 8 or 9.");
    expect(fieldProblem(phone("9876543210"))).toBe("");
  });

  test("an empty box only when saving", () => {
    expect(fieldProblem(phone(""))).toBe("");
    expect(fieldProblem(phone(""), { onSubmit: true })).toBe("Please fill in this box.");
  });

  test("other boxes", () => {
    expect(fieldProblem(box({ type: "email" }, "asha"))).toMatch(/email address/);
    expect(fieldProblem(box({ type: "text", pattern: "[0-9]+", title: "Numbers only" }, "ab"))).toBe("Numbers only");
    expect(fieldProblem(document.createElement("div"))).toBe("");
  });
});

describe("where the bird may stand", () => {
  const field = { top: 300, bottom: 340, left: 300, right: 700 };
  const around = { top: 50, bottom: 650, left: 290, right: 710 };

  test("beside the window when there is room", () => {
    expect(findPerch(field, around, { width: 1200, height: 700 }, 76)).toEqual({ side: "right", x: 720, y: 282, width: 250, above: true });
  });

  test("on the other side when one side is taken", () => {
    const leftOnly = (area) => area.left < 290;
    const perch = findPerch(field, around, { width: 1200, height: 700 }, 76, leftOnly);
    expect(perch.side).toBe("left");
    expect(perch.x).toBe(204);
  });

  test("nowhere on a phone", () => {
    expect(findPerch(field, { left: 16, right: 374 }, { width: 390, height: 800 }, 56)).toBeNull();
  });

  test("the bubble goes under the bird near the top of the screen", () => {
    expect(findPerch({ top: 40, bottom: 80 }, around, { width: 1200, height: 700 }, 76).above).toBe(false);
  });
});

describe("is something there", () => {
  const area = { left: 0, top: 0, width: 100, height: 100 };
  const at = (el) => (document.elementsFromPoint = () => (el ? [el] : []));
  afterEach(() => {
    delete document.elementsFromPoint;
    document.body.innerHTML = "";
  });

  test("a button counts, plain background does not", () => {
    document.body.innerHTML = '<div id="empty"></div><button><span id="in">Save</span></button><p id="words">Hello</p>';
    at(document.getElementById("in"));
    expect(coversControl(area)).toBe(true);
    expect(isEmptyArea(area)).toBe(false);
    at(document.getElementById("words"));
    expect(coversControl(area)).toBe(false);
    expect(isEmptyArea(area)).toBe(false);
    at(document.getElementById("empty"));
    expect(coversControl(area)).toBe(false);
    expect(isEmptyArea(area)).toBe(true);
    at(null);
    expect(isEmptyArea(area)).toBe(true);
  });

  test("a browser without the check", () => {
    expect(coversControl(area)).toBe(false);
  });
});
