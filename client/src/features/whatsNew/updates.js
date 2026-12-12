// What the "What's new" popup says.
//
// To announce a new update later: change WHATS_NEW_VERSION (any new text) and
// edit the list below. Everyone then sees the popup once more.
// An item with highlight: true is shown in an orange box at the top.
export const WHATS_NEW_VERSION = "2026-12-missing";

// Every version so far, oldest first. Each item says in which one it was added ("since").
// Someone who already read an earlier version is shown only the items added after it;
// someone new (or with an older note than this list) is shown all of them.
// When you make a new update: add its version at the END of this list and to WHATS_NEW_VERSION,
// and give the new items that version as "since".
export const WHATS_NEW_RELEASES = [
  "2026-11-products",
  "2026-11-products-2",
  "2026-11-products-3",
  "2026-12-categories",
  "2026-12-order-list",
  "2026-12-sku",
  "2026-12-names",
  "2026-12-pages",
  "2026-12-menus",
  "2026-12-helper",
  "2026-12-new-order",
  "2026-12-arrange",
  "2026-12-numbers",
  "2026-12-missing",
];

export const WHATS_NEW_ITEMS = [
  {
    highlight: true,
    title: "Missing order numbers",
    since: "2026-12-missing",
    text: "If the order numbers jump ahead, the skipped ones are now listed above your orders. Press Check them to add each from its paper slip, or (owner) mark it Not used.",
  },
  {
    highlight: true,
    title: "Order numbers to match your paper slips",
    since: "2026-12-numbers",
    text: "A new order now shows its Order number, already filled in. If your paper slip has another number, type it. A higher number: the counting goes on from there. A lower number is an older order: the app asks the day it was taken and its status, so it is counted on that day. The owner can set the Next order number in Settings, Orders. The new order window was also tidied: it has a cross to close, shows your most used products first, and grows only as big as each step needs.",
  },
  {
    highlight: true,
    title: "Arrange your Dashboard",
    since: "2026-12-arrange",
    text: "On the Dashboard, press the Arrange button (top right). Drag a box by its title, or use the arrows, to put it where you like. On a computer you can also make a box wide or half. It is remembered on this device only. Your helper bird now goes to sleep when you leave the window.",
  },
  {
    highlight: true,
    title: "A faster way to take an order",
    since: "2026-12-new-order",
    text: "A new order is now made one step at a time: phone number, products, pick-up or delivery, money and date. A returning customer's name and address are filled in for you, and \"Same order again\" repeats their last order. Open it from any page with the + button on a phone, or press N on a computer. If you like one long form, press \"Full form\" on the first step.",
  },
  {
    highlight: true,
    title: "Notes on orders",
    since: "2026-12-new-order",
    text: "Write anything about an order in Notes: on the last step of a new order, or by editing the order (the box under the product). Notes show under the product, you can search them, and they are in the Excel file. Customers never see them.",
  },
  {
    highlight: true,
    title: "Meet your helper bird",
    since: "2026-12-helper",
    text: "A little bird now lives in the bottom left corner. It points at a box that is filled wrongly. Tap it, or choose \"Ask Chiku\" in the menu, to ask how something is done. In Settings, under Helper bird, you can choose Chiku or Momo, tick Calm so it stays in its corner, or choose No helper to switch it off. This choice is only yours, on this device.",
  },
  {
    highlight: true,
    title: "A cleaner top bar",
    since: "2026-12-menus",
    text: "The top bar now holds only the daily pages: Dashboard, Orders and Products. Owner: Staff, Visitors and Activity are in the new \"Manage\" menu. Everyone: My account, Settings, Help and Log out are in the menu with your name, on the right. On a phone, the menu now has headings: Work, Manage and Me.",
  },
  {
    title: "My account page",
    since: "2026-12-menus",
    text: "In the menu with your name, open My account. It shows who you are, what you are allowed to do, your last 20 actions, and your login and password. Your email and password used to be in Settings: they are now here.",
  },
  {
    title: "Customers and Reports",
    since: "2026-12-menus",
    text: "Two new pages. Customers groups your orders by phone number: who came back, who has not ordered for a long time (Away), and their orders in one tap. If a customer has no name, \"Add name\" saves it on all their orders that have none. Reports (press \"Full report\" on the Dashboard) shows orders and sales for any days you choose, by day, week or month, with charts, and an Excel file. Owner: you see both. Staff see them only if you tick \"See the Customers page\" or \"See the Reports page\" on the Staff page (they are off by default), and money only with \"See amounts\".",
  },
  {
    title: "(i) buttons on the Dashboard",
    since: "2026-12-menus",
    text: "Every card and chart on the Dashboard now has a small (i) button. Tap it to read, in simple words, what the card shows and how the number is worked out.",
  },
  {
    highlight: true,
    title: "New Dashboard, and a separate Orders page",
    since: "2026-12-pages",
    text: "The list of orders now has its own page: Orders (in the top bar). The Dashboard is now a quick view: what needs action (overdue orders, orders not touched for a week, balance to collect), how today and this week compare, and charts for the last 30 days. Tap a card to jump to those orders. There are also new pages About, Contact, Privacy and Terms: in Help, \"Report a problem or suggest something\" sends us a message.",
  },
  {
    highlight: true,
    title: "Orders now use your Products",
    since: "2026-11-products-3",
    text: "Products is no longer in BETA. In Create order there is no Item box to type in any more: choose each product from your list (and its size). This keeps names and sizes the same everywhere. If a product is not in the list yet, add it on the Products page (or use \"Add as a new product\" in Create order if you are allowed). Orders made before still show their old text.",
  },
  {
    title: "Catalog: ask customers, delivery area, Visitors page",
    since: "2026-12-names",
    text: "Admin: in Share catalog you can now ask customers for their name, phone number and pincode (not asked, optional, or required). In Settings > Shop > Delivery area, write the pincodes you deliver to (you can write only the first 3 to 5 digits, like 132). On a product, choose \"Only my delivery area\"; customers outside your area do not see it. The new Visitors page shows who opened your catalog, what they looked at and liked, and their orders: tap an order to open it.",
  },
  {
    title: "Product names look the same everywhere",
    since: "2026-12-names",
    text: "New product names are written like on a shopping website (Wooden Photo Frame, LED Lamp with USB, Poster 17 x 23). Admin: in Settings > Shop > Product names you can switch this off, and you see examples of what it does. The Add product window also suggests the right spelling. On the Products page, \"Find duplicates\" shows products that look like the same product, so you can open them and decide. Names already saved and old orders are not changed.",
  },
  {
    title: "You can see the progress of long jobs",
    since: "2026-12-names",
    text: "When you add many products from old orders, upload orders, clear names or close old orders, a bar now shows that the app is working, how many are done and about how long is left.",
  },
  {
    title: "Warning when the customer name is your own name",
    since: "2026-12-names",
    text: "If you type your own name, or the name of someone who works in your shop, as the customer name, the app now warns you. If the customer really has that name, press OK to save it; otherwise change it or leave the name empty. \"Clean customer names\" in Settings can also find old orders with such a name, and you can look for any name you type there (for example a wrong one), see how many orders have it and clear them. Admin: in Products you can also hide the price of some products in the catalog; customers then see \"Enquire now\" for them. If a customer tracks an order that has no name, they can type it once.",
  },
  {
    title: "SKU codes for your products",
    since: "2026-12-sku",
    text: "Every size of a product now has its own SKU code, for example FRA-8X10 for a Frame of 8 x 10 inch. The app makes it for you. To change a code, open Edit on the product (admin, or staff with \"Manage products\"): the box tells you at once if the code is already used. In Create order you can search a product by its SKU. Admin: in Settings > Shop > SKU codes, choose where the code is shown (Products page, Create order, delivery slip, Excel file). An order keeps the code it was made with.",
  },
  {
    title: "Make a copy of a product",
    since: "2026-12-sku",
    text: "On the Products page, press \"Make a copy\" on a product to start a new one with the same sizes, prices, categories and notes already filled in. Change the name and what else you need, then press Add product. The copy stays hidden from the catalog until you tick Show in catalog.",
  },
  {
    title: "Bigger product window, nicer catalog",
    since: "2026-12-sku",
    text: "The Add and Edit product window is now bigger, so the sizes are easier to fill in. The catalog your customers open is wider, shows more products on the screen, and keeps the search and categories at the top while scrolling.",
  },
  {
    title: "Orders still to do stay on top",
    since: "2026-12-order-list",
    text: "When you have not chosen a column to sort by, the orders list now shows open orders first (the one changed last on top) and finished orders (Delivered, Cancelled, Closed) below them. Marking an order Delivered moves it down, and changing a delivered order does not bring it back up. Nothing is hidden: every order is still in the list, and choosing a column to sort by works as before.",
  },
  {
    title: "Warning for a product that already exists",
    since: "2026-12-order-list",
    text: "When you add a product, the name box now tells you if a product with that name already exists, or shows products with a similar name, so you do not add the same product twice.",
  },
  {
    title: "One product, many sizes",
    since: "2026-11-products-2",
    text: "A product like \"Frame\" now appears once, with all its sizes inside, each size with its own price. A product with no size (like a Mug) has just one price. In Create order, pick the product first, then its size. The same product in two sizes is two lines. Your old products were grouped by name automatically: nothing was deleted and no order was changed.",
  },
  {
    title: "Product pictures",
    since: "2026-11-products-2",
    text: "Add up to 5 pictures to a product (the first one is the main picture). On the Products page you can switch between List and Cards, and tap a picture to see it big. Pictures also show when you pick a product in Create order.",
  },
  {
    title: "Product categories (admin)",
    since: "2026-12-categories",
    text: "Admin: make your own categories (for example Frames, Mugs, Gifts) with the \"Categories\" button. A category can have sub-categories inside it (for example Wooden inside Frames), and one product can be in several categories: tick them in Edit product, or tick products on the Products page and use \"Move\" or \"Also add\". The Products page and the customer catalog show a product in each of its categories. Staff can see the groups but cannot change them.",
  },
  {
    title: "Several products in one order",
    since: "2026-11-products",
    text: "One order can now have many products, each with its own quantity. Search and pick them in Create order. To change them later, double-click the order and use \"Change products\". The delivery slip and the share picture list every product.",
  },
  {
    title: "The Products page",
    since: "2026-11-products",
    text: "Add products with their sizes and prices (needs the \"Manage products\" permission for staff). Not sure where to start? Use \"Build from old orders\": it reads your old orders, suggests products with sizes and a price, and you tick what you want to add. No old order is changed.",
  },
  {
    title: "One size, either way round",
    since: "2026-11-products",
    text: "8 x 10 and 10 x 8 are now the same size. Sizes are always kept with the smaller number first. If you already have products made the old way, use \"Make sizes the same way\" on the Products page: it shows a preview first and changes no order.",
  },
  {
    title: "A note on a product (Portrait or Landscape)",
    since: "2026-11-products",
    text: "On a product in an order you can add a small note, with buttons for Portrait and Landscape. It shows in the list, in Activity, on the delivery slip and on the share picture. Admin: in Settings (\"Share picture\") you choose whether the note is printed.",
  },
  {
    title: "Simpler order statuses",
    since: "2026-11-products",
    text: "Status names are shorter and have hints. Use \"Next step\" on an order to move it forward. You can also tick many orders and press \"Change status\" (with Undo). After Ready or Dispatched, the app asks if you want to tell the customer on WhatsApp.",
  },
  {
    title: "Old open orders are checked for you",
    since: "2026-11-products",
    text: "Orders that stayed open for a long time are shown in \"Needs review\", so you can close or fix them. Admin: you can set this in Settings (\"Check old open orders\").",
  },
];
