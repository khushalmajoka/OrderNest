// Where the SKU code of a product is shown, until the admin changes it (Settings > Shop > SKU codes).
export const SKU_PLACES = [
  { key: "products", label: "On the Products page", hint: "Next to every size of a product." },
  { key: "picker", label: "In Create order (and a search by SKU)", hint: "When choosing a product for an order; typing a SKU finds it." },
  { key: "slip", label: "On the delivery slip", hint: "The SKU of each product of the order is printed under the item." },
  { key: "excel", label: "In the Excel file of orders", hint: "An extra column SKU with the codes of the order's products." },
];

export const DEFAULT_SKU_SHOW = { products: true, picker: true, slip: false, excel: false };

// The shop's choice for each place (saved choice, else the default)
export const resolveSkuShow = (shop) =>
  Object.fromEntries(
    SKU_PLACES.map(({ key }) => [key, typeof shop?.skuShow?.[key] === "boolean" ? shop.skuShow[key] : DEFAULT_SKU_SHOW[key]])
  );
