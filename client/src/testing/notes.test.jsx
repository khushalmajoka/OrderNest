// Notes: the shop's own words about an order
import { cleanup, render, settle, query, type } from "./dom";
import FieldEditor from "../features/orders/components/FieldEditor";
import ProductText from "../features/orders/components/ProductText";
import { toEditForm } from "../features/orders/hooks/useInlineEdit";
import { buildOrdersSheet } from "../features/orders/utils/exportExcel";

jest.mock("axios", () => ({ get: () => new Promise(() => {}), isCancel: () => false }));

jest.mock("../common/components/ExecutivePicker", () => () => null);
// the date library cannot be read by the test runner, and is not needed here
jest.mock("../common/utils/dateUtils", () => ({ toDateString: () => "", fromDateString: () => null, deliveryCountdown: () => ({ text: "-" }) }));

afterEach(async () => {
  await cleanup();
  await settle(10);
});

const order = { _id: "o1", item: "12 by 18 ka frame", notes: "12 by 18 ka frame", lines: [{ product: "p1", name: "Frame", sizeLabel: "12 x 18 inch", quantity: 1 }] };

test("notes are shown under the product", async () => {
  await render(<ProductText order={order} />);
  expect(document.body.textContent).toContain("Frame (12 x 18 inch)");
  expect(document.body.textContent).toContain("Notes: 12 by 18 ka frame");
});

test("notes are written in the box under the product", async () => {
  const set = jest.fn();
  await render(<FieldEditor column={{ key: "item", label: "Product" }} order={order} form={toEditForm(order)} set={set} onChangeProduct={() => {}} />);
  const box = query('textarea[aria-label="Notes"]');
  expect(box.value).toBe("12 by 18 ka frame");
  await type(box, "pink ribbon");
  expect(set).toHaveBeenCalledWith("notes", "pink ribbon");
});

test("the Excel file has a Notes column", () => {
  const sheet = buildOrdersSheet([{ ...order, notes: "gift wrap" }]);
  const cells = Object.values(sheet).map((c) => c?.v);
  expect(cells).toContain("Notes");
  expect(cells).toContain("gift wrap");
});
