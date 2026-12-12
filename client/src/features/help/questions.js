// The questions on the Help page. When a screen changes, change its answer here.
// show: what the helper bird points at for "Show me" (the words on a button, or a selector).
// who: not set = everyone; "admin" = the owner only; or a staff permission
// (the owner and staff who have it see the question).
export const HELP_TOPICS = [
  {
    title: "Orders",
    questions: [
      { who: "createOrders", q: "How do I make a new order?", a: "From any page press the + button on a phone or the N key on a computer, or Create Order on the Orders page. Answer one step at a time: phone number, products, pick-up or delivery, money and date. A returning customer's name and address are filled in for you. If you like one long form, press Full form on the first step.", show: { path: "/shop/orders", label: "Create Order" } },
      { who: "createOrders", q: "The product I need is not in the list. What do I do?", a: "It has to be added to Products first. If you may manage products, use \"Add as a new product\" in Create Order or the Products page. If not, ask your admin." },
      { q: "Can I change what the Dashboard shows first?", a: "Yes. On the Dashboard press the Arrange button (top right). Drag a box by its handle or use the arrows, and on a computer make it wide or half. It is remembered on this device." },
      { who: "createOrders", q: "My paper slip has a different order number. What do I do?", a: "Type the slip's number in the Order number box (on the last step of a new order). A higher number is a new order, and the counting goes on from it. A lower number is an older order: choose the day it was taken and its status. A number that is already used is refused. The owner can set the Next order number in Settings, Orders." },
      { who: "createOrders", q: "What are missing order numbers?", a: "When the numbering jumps ahead, the skipped numbers are listed above your orders. Press Check them, then Add order for a paper slip. The owner can mark a number as Not used." },
      { who: "createOrders", q: "Where do I write something about an order?", a: "Use Notes: on the last step of a new order, or by editing the order (the box under the product). Only your shop sees notes, never the customer." },
      { who: "editOrders", q: "How do I change an order?", a: "On a computer, double-click the order's row. On a phone, double-tap the card or press Edit. Make your change and press the tick (or Enter). Press the cross (or Esc) to leave it as it was." },
      { who: "editOrders", q: "How do I change the products of an order?", a: "Open the menu of the order and choose Change products." },
      { who: "editOrders", q: "How do I change the status?", a: "Press Next step on the order to move it forward by one, or edit the order and choose any status. To change many orders at once, tick them and use the bar at the bottom. Right after a change you can press Undo." },
      { q: "What do the statuses mean?", a: "Press \"What do the statuses mean?\" above the order list. It explains every status your shop uses.", show: { path: "/shop/orders", label: "What do the statuses mean?" } },
      { who: "editOrders", q: "What is \"Orders that need a check\"?", a: "These are open orders whose delivery date passed some days ago. Open the list and say whether each one was delivered, was cancelled, or is not finished yet." },
      { q: "How do I find an order?", a: "Type a name, phone number, Order ID or product in the search box. Filters lets you choose by status, dates and more. The boxes at the top (Open, Overdue and so on) also show those orders when you tap them.", show: { path: "/shop/orders", selector: 'input[placeholder^="Search orders"]', say: "Type here to find it." } },
      { who: "deleteOrders", q: "How do I delete an order?", a: "Open the menu of the order and choose Delete order. A deleted order cannot be brought back. If the customer only cancelled, change the status to Cancelled instead, so you keep the record." },
    ],
  },
  {
    title: "Customers",
    questions: [
      { who: "shareSlip", q: "How do I send a WhatsApp message to a customer?", a: "Press the green WhatsApp button on the order, choose the language, and WhatsApp opens with the message ready. You press send there. The order needs a phone number. You can also send the order picture along with it." },
      { who: "shareSlip", q: "How do I print or save a delivery slip?", a: "Open the menu of the order and choose Delivery slip. You can print it or download a PDF. \"Edit this slip\" changes only that print, not the order." },
      { who: "shareSlip", q: "How do I get a picture of an order?", a: "Open the menu of the order, choose Share, then the download button." },
      { q: "How does a customer check their order?", a: "They open the first page of the app and enter the Order ID and the phone number they gave you. An order saved without a phone number cannot be checked this way." },
    ],
  },
  {
    title: "Customers and reports",
    questions: [
      { who: "viewCustomers", q: "Where do I see my customers?", a: "Open Customers in the top bar. Orders with the same phone number are one customer. Search by name or phone, or use the buttons: Came back, Away (no order for 60 days) and No name. Tap a customer to see their orders. If a customer has no name, \"Add name\" saves one name on all their orders that have none.", show: { path: "/shop/customers", selector: 'main h1', say: "Your customers are here." } },
      { who: "viewReports", q: "How do I see my sales for a month?", a: "On the Dashboard press Full report. Choose This month (or any days), and look at the numbers and charts. Use By week or By month to group them. Excel saves the report.", show: { path: "/shop/dashboard", label: "Full report" } },
      { who: "admin", q: "How do I let staff see Customers or Reports?", a: "Open Manage, then Staff. Tick \"See the Customers page\" or \"See the Reports page\" for that person. Staff also need \"See amounts\" to see money there. By default they see none of these." },
    ],
  },
  {
    title: "Products and catalog",
    questions: [
      { who: "manageProducts", q: "How do I add a product or a size?", a: "On the Products page press Add product. Give the product one name and add each size with its own price. To add a size later, press Edit on the product.", show: { path: "/shop/products", label: "Add product" } },
      { who: "manageProducts", q: "How do I add pictures to a product?", a: "Press Edit on the product and add up to 5 pictures. The first one is the main picture." },
      { who: "manageProducts", q: "If I change a price, do old orders change?", a: "No. Changing, renaming or archiving a product never changes an old order." },
      { who: "manageProducts", q: "What is the customer catalog?", a: "A page your customers open with a link, without any login. It shows your shop name, logo, phone and only the products you chose. It never shows orders, customers or staff." },
      { who: "manageProducts", q: "How do I choose what customers see in the catalog?", a: "Press Edit on a product, tick \"Show in catalog\" and save. The admin can also tick several products on the Products page and press \"Show in catalog\". Every product is hidden until you tick it." },
      { who: "manageProducts", q: "How do I send the catalog to a customer?", a: "On the Products page press Share catalog, then Copy or WhatsApp. If it says the catalog is switched off, the admin has to switch it on.", show: { path: "/shop/products", label: "Share catalog" } },
      { who: "admin", q: "Can customers see my prices in the catalog?", a: "Only if you want. In Share catalog, tick \"Show prices to customers\". It is off until you tick it. To hide the price of only some products, open the product (or tick products on the Products page) and choose \"Hide the price\". Customers then see \"Enquire now\" for those.", show: { path: "/shop/products", label: "Share catalog" } },
      { who: "admin", q: "Someone has my catalog link who should not. What do I do?", a: "In Share catalog press \"Make a new link\". The old link stops working. You can also switch the catalog off.", show: { path: "/shop/products", label: "Share catalog" } },
      { who: "admin", q: "Can I ask customers for their name, phone and pincode?", a: "Yes. In Share catalog, choose for each one: Don't ask, Ask (optional) or Required. The customer types it once and it is remembered on their phone. The Visitors page shows who came, what they looked at and liked, and their orders (found by phone number). Tap an order to open it. You can delete a visitor there." },
      { who: "admin", q: "How do I show some products only to customers in my delivery area?", a: "In Settings > Shop > Delivery area, write the pincodes you deliver to (or only the first 3 to 5 digits, like 132). Then on a product choose \"Only my delivery area\" (or tick several products and press the same button). A customer whose pincode is outside your area does not see those products. A customer who gave no pincode sees everything, with a note \"Local delivery only\" on those products." },
      { who: "admin", q: "Why do my product names change when I save them?", a: "By default the app writes a product name like on a shopping website (Wooden Photo Frame, LED Lamp with USB, Poster 17 x 23). You can switch this off in Settings > Shop > Product names, where examples show what it does. Names already saved and old orders do not change." },
      { who: "manageProducts", q: "How do I find the same product added twice?", a: "On the Products page press \"Find duplicates\". It lists products whose names look like the same product. Open one to add its sizes to the other, or to archive it. Nothing changes by itself.", show: { path: "/shop/products", label: "Find duplicates" } },
      { who: "manageProducts", q: "What is a SKU and how do I change it?", a: "A SKU is the short code of one size of a product, like FRA-8X10 for a Frame of 8 x 10 inch. The app makes it when the size is added. To change it, open Edit on the product and type the new code under the size. The box tells you if the code is already used, and you cannot save until it is free. An old order keeps the code it was made with. In Settings > Shop > SKU codes you choose where the code is shown." },
      { who: "manageProducts", q: "How do I make a product like one I already have?", a: "On the Products page press \"Make a copy\" on the product. The new product opens with the same sizes, prices, categories and notes. Change the name and what else you need, then press Add product. Pictures are not copied: add the new ones. The copy stays hidden from the catalog until you tick Show in catalog." },
      { who: "admin", q: "How do I make categories?", a: "On the Products page press Categories. To make a group inside another one, choose \"Inside\" next to the name. A product can be in more than one category: in Edit product tick every category that fits, or tick products on the page and use Also add.", show: { path: "/shop/products", label: "Categories" } },
    ],
  },
  {
    title: "Staff and shop",
    questions: [
      { who: "admin", q: "How do I add a staff member?", a: "Open Staff, press Add staff and choose what they can do. They log in with the username you give them.", show: { path: "/shop/staff", label: "Add staff" } },
      { who: "admin", q: "A staff member forgot their password. What do I do?", a: "Open Staff and set a new password for them." },
      { who: "admin", q: "Where do I change the shop name, logo or phone?", a: "Settings, then Shop. The delivery slip settings are there too.", show: { path: "/shop/settings?section=shop", selector: '#tab-shop', say: "It is in this section." } },
      { who: "admin", q: "Where do I change the WhatsApp messages?", a: "Settings, then WhatsApp.", show: { path: "/shop/settings?section=whatsapp", selector: '#tab-whatsapp', say: "It is in this section." } },
      { who: "admin", q: "Can I switch off statuses I do not use?", a: "Yes, in Settings, then Orders. Old orders keep their status.", show: { path: "/shop/settings?section=orders", selector: '#tab-orders', say: "It is in this section." } },
      { who: "admin", q: "How do I see who changed something?", a: "Open Activity. It keeps the last 6 months." },
      { who: "admin", q: "How do I save my orders to Excel, or add orders from Excel?", a: "On the Orders page, Export saves the orders you are looking at to an Excel file. Upload adds orders from an Excel file and asks which column is which.", show: { path: "/shop/orders", label: "Export" } },
      { who: "admin", q: "Many old orders still show as open. What do I do?", a: "Settings, then Clean up, then Close old orders. It shows what will change before anything is done.", show: { path: "/shop/settings?section=cleanup", selector: '#tab-cleanup', say: "It is in this section." } },
    ],
  },
  {
    title: "My account and this device",
    questions: [
      { who: "admin", q: "How do I change my email or password?", a: "Open My account (in the top bar). Your email and password are there. If you forgot the password, use \"Forgot password?\" on the login page." },
      { who: "staff", q: "How do I change my password?", a: "Open My account (in the top bar) and, under My password, ask your admin to approve. After they approve you can change it. If you forgot it, ask your admin to set a new one." },
      { who: "staff", q: "What am I allowed to do?", a: "Open My account. \"What I can do\" lists what your admin has allowed. If you need more, ask your admin: they can change it on the Staff page." },
      { q: "Where can I see what I did lately?", a: "On My account, under \"What did I do lately\", you see your last 20 actions." },
      { who: "viewAmounts", q: "How do I hide amounts when someone is looking at my screen?", a: "Tap the eye on the Balance box on the Orders page. To hide the amounts in the order list, use \"Amounts in the order list\" in Settings. This choice is kept on this device only." },
      { q: "Can I use a dark screen?", a: "Yes. Open Settings, then Appearance (staff: scroll down in Settings) and choose Calm, Classic orange or Dark. It changes only this device.", show: { path: "/shop/settings?section=look", selector: 'input[name="appearance"][value="dark"]', say: "Choose Dark here." } },
      { q: "What is the little bird in the corner?", a: "It is your helper. It points at a box that is filled wrongly, and if you tap it you can ask it a question. If it is out walking, tap its nest to call it back, or choose \"Ask\" with its name in the menu. When nobody has touched the screen for a minute it plays about; move the mouse and it goes home. In Settings, under Helper bird, choose Chiku, Momo or No helper, or tick Calm so it never wanders. This choice is only yours, on this device." },
      { q: "The app is slow to open. Why?", a: "After a quiet time the first request can take up to a minute while the server wakes up. After that it is quick. If something looks stuck, check the internet and refresh the page." },
    ],
  },
];

// Only the questions this person can act on
export const helpFor = (account) => {
  const admin = account?.role === "admin";
  const allowed = (who) => {
    if (!who) return true;
    if (who === "admin") return admin;
    if (who === "staff") return !admin;
    return admin || Boolean(account?.permissions?.[who]);
  };
  return HELP_TOPICS.map((t) => ({ ...t, questions: t.questions.filter((x) => allowed(x.who)) })).filter((t) => t.questions.length);
};
