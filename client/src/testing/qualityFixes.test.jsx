// Small checks for places that are easy to break without noticing
import { click, cleanup, render, text, query } from "./dom";
import { MemoryRouter } from "react-router-dom";
import PageTitle from "../common/components/PageTitle";
import { buildMessage } from "../common/utils/whatsapp";
import NamingStyleCard from "../features/shop/components/NamingStyleCard";
import SkuSettingsCard from "../features/shop/components/SkuSettingsCard";
import CloseOldOrdersCard from "../features/shop/components/CloseOldOrdersCard";
import ChangeProductDialog from "../features/orders/components/ChangeProductDialog";

// stands in for the product search: one press picks a product with a price
jest.mock("../features/products/components/LinesEditor", () => ({ onChange }) => (
  <button type="button" onClick={() => onChange([{ product: { _id: "p1", name: "Mug", price: 200 }, quantity: 2, note: "" }])}>
    Pick a mug
  </button>
));

afterEach(cleanup);

test.each([
  ["/shop/orders//", /Orders - OrderNest$/],
  ["/", /Track your order - OrderNest$/],
])("the tab name for %s", async (path, title) => {
  await render(
    <MemoryRouter initialEntries={[path]}>
      <PageTitle />
    </MemoryRouter>
  );
  expect(document.title).toMatch(title);
});

test("a message without a customer name has no empty gap", () => {
  const shop = { name: "Shyam Gallery" };
  const message = buildMessage({ shop, order: { status: "Ready", orderId: "A1" }, language: "en" });
  expect(message).not.toContain("{name}");
  expect(message).not.toMatch(/Hello\s{2,}/);
  expect(buildMessage({ shop, order: { status: "Ready", customerName: "Asha" }, language: "en" })).toContain("Asha");
});

test("each tick box in Settings is named by the words beside it", async () => {
  await render(
    <>
      <NamingStyleCard shop={{}} onSaved={() => {}} />
      <SkuSettingsCard shop={{}} onSaved={() => {}} />
      <CloseOldOrdersCard shop={{ _id: "s1" }} />
    </>
  );
  expect(query("input[type=checkbox]").closest("label").textContent).toContain("Write product names the same way");
  expect(query("input[name=close-basis]").closest("label").textContent).toContain("Delivery date");
  expect(text()).toContain("On the delivery slip");

  const names = query("input[type=checkbox]");
  const before = names.checked;
  await click(names.closest("label").querySelector("span"));
  expect(names.checked).toBe(!before);
});

test("changing the products asks about the total, and the words choose the answer", async () => {
  await render(<ChangeProductDialog order={{ item: "Frame", total: 500, advance: 100 }} canSeePrices onClose={() => {}} onSaved={() => {}} />);
  await click([...document.querySelectorAll("button")].find((b) => b.textContent === "Pick a mug"));
  const [yes, no] = document.querySelectorAll("input[name=update-money]");
  expect(yes.closest("label").textContent).toContain("Yes, update the total");
  await click(no.closest("label").querySelector("span"));
  expect(no.checked).toBe(true);
});
