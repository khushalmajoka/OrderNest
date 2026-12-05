import { ChartColumn, CircleHelp, CircleUser, ClipboardList, Code2, Eye, History, LayoutDashboard, Package, Settings, Users, UsersRound } from "lucide-react";

// The pages of the shop area, in three groups:
//  work   = the daily work, always in the top bar
//  manage = for the owner (and the developer), in the "Manage" menu
//  me     = about me and the app, in the person menu at the right
// adminOnly = the owner only (staff do not see it).
export const NAV_ITEMS = [
  { path: "/shop/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "work" },
  { path: "/shop/orders", label: "Orders", icon: ClipboardList, group: "work" },
  // the admin, and staff who were given "Manage products"
  { path: "/shop/products", label: "Products", icon: Package, permission: "manageProducts", group: "work" },
  // the admin, and staff who were given "See the Customers page" / "See the Reports page"
  { path: "/shop/customers", label: "Customers", icon: UsersRound, permission: "viewCustomers", group: "work" },
  { path: "/shop/reports", label: "Reports", icon: ChartColumn, permission: "viewReports", group: "work" },
  { path: "/shop/staff", label: "Staff", icon: Users, adminOnly: true, group: "manage" },
  { path: "/shop/visitors", label: "Visitors", icon: Eye, adminOnly: true, group: "manage" },
  { path: "/shop/activity", label: "Activity", icon: History, adminOnly: true, group: "manage" },
  // only the developer sees this one
  { path: "/developer", label: "Developer", icon: Code2, developerOnly: true, group: "manage" },
  { path: "/shop/account", label: "My account", icon: CircleUser, group: "me" },
  { path: "/shop/settings", label: "Settings", icon: Settings, group: "me" },
  { path: "/shop/help", label: "Help", icon: CircleHelp, group: "me" },
];

export const navItemsFor = (isAdmin, isDeveloper = false, account = null) =>
  NAV_ITEMS.filter((item) => {
    if (item.developerOnly) return isDeveloper;
    if (item.permission) return isAdmin || Boolean(account?.permissions?.[item.permission]);
    return isAdmin || !item.adminOnly;
  });

// The same pages, in their three groups
export const navGroupsFor = (isAdmin, isDeveloper = false, account = null) => {
  const items = navItemsFor(isAdmin, isDeveloper, account);
  return {
    work: items.filter((i) => i.group === "work"),
    manage: items.filter((i) => i.group === "manage"),
    me: items.filter((i) => i.group === "me"),
  };
};
