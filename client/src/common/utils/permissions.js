// What the logged-in person may do. Admins can do everything; staff only what
// their admin switched on. (The server checks again: this only decides what
// to show.)
export const can = (account, permission) =>
  Boolean(account) &&
  (account.role === "admin" || Boolean(account.permissions?.[permission]));

// What the admin can give to staff (viewing orders is always allowed). Used by the Staff page and My account.
export const POWERS = [
  ["createOrders", "Create orders"],
  ["editOrders", "Edit orders"],
  ["deleteOrders", "Delete orders"],
  ["shareSlip", "Delivery slip and Share"],
  ["viewAmounts", "See amounts (Total, Advance, Balance)"],
  ["manageProducts", "Manage products (add, edit, archive)"],
  ["viewCustomers", "See the Customers page"],
  ["viewReports", "See the Reports page"],
];

export const isAdmin = (account) => account?.role === "admin";
