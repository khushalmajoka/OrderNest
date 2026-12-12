import { Package, StickyNote } from "lucide-react";
import { orderLineTexts } from "../../products/utils/productOptions";

// The Product of an order. An order whose products were PICKED from the shop's
// list shows each one on its own line with a small box icon and its quantity;
// an order typed by hand shows plain text, as before.
// Under it, the shop's own notes about the order (customers never see them).
const Notes = ({ text }) =>
  text ? (
    <span className="mt-1 flex items-start gap-1 text-sm font-normal text-gray-700">
      <StickyNote size={13} className="mt-1 shrink-0 text-amber-700" aria-hidden="true" />
      <span className="break-words min-w-0 whitespace-pre-line"><span className="sr-only">Notes: </span>{text}</span>
    </span>
  ) : null;

const ProductText = ({ order }) => (
  <>
    <Product order={order} />
    <Notes text={String(order.notes || "").trim()} />
  </>
);

const Product = ({ order }) => {
  const texts = orderLineTexts(order);
  if (!texts.length) return <>{order.item || "-"}</>;
  return (
    <span className="inline-flex flex-col gap-0.5" title="Picked from your products">
      {texts.map((t, i) => (
        <span key={i} className="inline-flex items-start gap-1 font-medium text-gray-900">
          <Package size={13} className="mt-1 shrink-0 text-orange-700" aria-hidden="true" />
          <span className="break-words min-w-0">
            {t.label} <span className="font-normal text-gray-600 whitespace-nowrap">× {t.qty}</span>
            {t.note && <span className="font-normal text-gray-600"> · {t.note}</span>}
          </span>
        </span>
      ))}
    </span>
  );
};

export default ProductText;
