// Small checks for places that are easy to break without noticing
import { cleanup, render, text, query } from "./dom";
import { MemoryRouter } from "react-router-dom";
import PageTitle from "../common/components/PageTitle";
import { buildMessage } from "../common/utils/whatsapp";
import NamingStyleCard from "../features/shop/components/NamingStyleCard";
import SkuSettingsCard from "../features/shop/components/SkuSettingsCard";
import CloseOldOrdersCard from "../features/shop/components/CloseOldOrdersCard";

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
});
