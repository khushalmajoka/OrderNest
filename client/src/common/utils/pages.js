import { lazyWithRetry } from "./lazyWithRetry";

// Every page is downloaded only when it is opened, so a customer who just
// tracks an order does not download the whole shop app. The shop pages are also
// fetched quietly in the background once the shop area is open (and when a menu
// item is pointed at), so a click on them is instant.
const loaders = {
  TrackOrderPage: () => import("../../features/tracking/pages/TrackOrderPage"),
  LoginPage: () => import("../../features/auth/pages/LoginPage"),
  SignupPage: () => import("../../features/auth/pages/SignupPage"),
  ForgotPasswordPage: () => import("../../features/auth/pages/ForgotPasswordPage"),
  VerifyEmailPage: () => import("../../features/auth/pages/VerifyEmailPage"),
  DashboardPage: () => import("../../features/dashboard/pages/DashboardPage"),
  CustomersPage: () => import("../../features/customers/pages/CustomersPage"),
  ReportsPage: () => import("../../features/reports/pages/ReportsPage"),
  AccountPage: () => import("../../features/account/pages/AccountPage"),
  OrdersPage: () => import("../../features/orders/pages/OrdersPage"),
  Onboarding: () => import("../../features/shop/pages/Onboarding"),
  Settings: () => import("../../features/shop/pages/Settings"),
  StaffPage: () => import("../../features/shop/pages/StaffPage"),
  ActivityPage: () => import("../../features/shop/pages/ActivityPage"),
  VisitorsPage: () => import("../../features/shop/pages/VisitorsPage"),
  ProductsPage: () => import("../../features/products/pages/ProductsPage"),
  DeveloperPage: () => import("../../features/developer/pages/DeveloperPage"),
  CatalogPage: () => import("../../features/catalog/pages/CatalogPage"),
  HelpPage: () => import("../../features/help/pages/HelpPage"),
  AboutPage: () => import("../../features/info/pages/AboutPage"),
  ContactPage: () => import("../../features/info/pages/ContactPage"),
  PrivacyPage: () => import("../../features/info/pages/PrivacyPage"),
  TermsPage: () => import("../../features/info/pages/TermsPage"),
  NotFoundPage: () => import("../../features/info/pages/NotFoundPage"),
};

export const pages = Object.fromEntries(Object.entries(loaders).map(([name, load]) => [name, lazyWithRetry(load)]));

// the page of each menu item
const byPath = {
  "/shop/dashboard": loaders.DashboardPage,
  "/shop/orders": loaders.OrdersPage,
  "/shop/account": loaders.AccountPage,
  "/shop/customers": loaders.CustomersPage,
  "/shop/reports": loaders.ReportsPage,
  "/shop/products": loaders.ProductsPage,
  "/shop/staff": loaders.StaffPage,
  "/shop/activity": loaders.ActivityPage,
  "/shop/visitors": loaders.VisitorsPage,
  "/shop/settings": loaders.Settings,
  "/shop/help": loaders.HelpPage,
  "/developer": loaders.DeveloperPage,
};

// Start downloading a page now (a failure is ignored: opening it later tries again)
export const preloadPage = (path) => {
  const load = byPath[path];
  if (load) load().catch(() => {});
};

// Download the pages when the browser is idle (not while something else is loading)
export const preloadWhenIdle = (paths) => {
  const run = () => paths.forEach(preloadPage);
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 4000 });
    return () => window.cancelIdleCallback?.(id);
  }
  const id = setTimeout(run, 1500);
  return () => clearTimeout(id);
};
