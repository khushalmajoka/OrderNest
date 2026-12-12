// The Back button closes a form window, and asks before typed text is lost
import { click, cleanup, render, button, settle } from "./dom";
import ModalShell from "../common/components/ModalShell";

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
