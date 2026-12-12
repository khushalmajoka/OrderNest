// The Back button closes a form window, and asks before typed text is lost
import { click, cleanup, render, button, settle, query, type } from "./dom";
import ModalShell from "../common/components/ModalShell";
import CreateOrderModal from "../common/components/CreateOrderModal";
import ProductFormModal from "../features/products/components/ProductFormModal";

jest.mock("@mui/x-date-pickers/DatePicker", () => ({ DatePicker: () => null }));
jest.mock("../features/products/components/LinesEditor", () => () => null);
jest.mock("../common/components/ExecutivePicker", () => () => null);
jest.mock("axios", () => ({ get: () => new Promise(() => {}), post: jest.fn(), put: jest.fn(), isCancel: () => false }));

// the date library is not needed here (and the test runner cannot read it)
jest.mock("@mui/x-date-pickers/AdapterDateFns", () => ({ AdapterDateFns: class {} }));
jest.mock("@mui/x-date-pickers/LocalizationProvider", () => ({ LocalizationProvider: ({ children }) => children }));

afterEach(async () => {
  await cleanup();
  await settle(20);
});

const open = async (dirty) => {
  const onClose = jest.fn();
  await render(
    <ModalShell title="Form" dirty={dirty} onClose={onClose} onSubmit={() => {}}>
      <input />
    </ModalShell>
  );
  return onClose;
};
const pressBack = async () => {
  window.history.back();
  await settle(50);
};

test("Back closes an untouched window without asking", async () => {
  const ask = jest.spyOn(window, "confirm");
  const onClose = await open(false);
  await pressBack();
  expect(onClose).toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
  ask.mockRestore();
});

test("Back and the arrow ask first, and stay open on No", async () => {
  const ask = jest.spyOn(window, "confirm").mockReturnValue(false);
  const onClose = await open(true);
  await pressBack();
  await click(button("Close"));
  expect(ask).toHaveBeenCalledTimes(2);
  expect(onClose).not.toHaveBeenCalled();
  // still has its own step, so Back asks again
  expect(window.history.state.modal).toBeTruthy();
  ask.mockReturnValue(true);
  await pressBack();
  expect(onClose).toHaveBeenCalled();
  ask.mockRestore();
});

test("closing with the button takes its step out of the history", async () => {
  await open(false);
  expect(window.history.state.modal).toBeTruthy();
  await cleanup();
  await settle(50);
  expect(window.history.state?.modal).toBeFalsy();
});

test("Back with the calendar open closes only the calendar", async () => {
  const onClose = await open(true);
  const calendar = document.body.appendChild(document.createElement("div"));
  calendar.className = "MuiDialog-root";
  calendar.tabIndex = -1;
  calendar.focus();
  const keys = [];
  calendar.addEventListener("keydown", (e) => keys.push(e.key));
  await pressBack();
  expect(keys).toEqual(["Escape"]);
  expect(onClose).not.toHaveBeenCalled();
  calendar.remove();
});

test("Cancel in Create order asks only when something is typed", async () => {
  const ask = jest.spyOn(window, "confirm").mockReturnValue(false);
  const onClose = jest.fn();
  await render(<CreateOrderModal shopId="s1" onClose={onClose} onOrderCreated={() => {}} />);
  await click(button("Cancel"));
  expect(ask).not.toHaveBeenCalled();
  await type(query("input[name=phone]"), "98765");
  await click(button("Cancel"));
  expect(ask).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  ask.mockRestore();
});

test("a new product with nothing typed closes without a question", async () => {
  const ask = jest.spyOn(window, "confirm");
  const onClose = jest.fn();
  await render(<ProductFormModal family={null} categories={[]} canSetPrice canSetCategory onClose={onClose} onSaved={() => {}} />);
  await click(button("Cancel"));
  expect(onClose).toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
  ask.mockRestore();
});
