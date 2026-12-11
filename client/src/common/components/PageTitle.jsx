import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { IS_DEV_COPY } from "./DevStrip";

// The name of each page in the browser tab (and what a screen reader says when
// a page opens). A page not listed here (like the developer page) is just "OrderNest".
const TITLES = {
  "/": "Track your order",
  "/shop": "Login",
  "/shop/signup": "Sign up",
  "/shop/forgot-password": "Forgot password",
  "/shop/verify-email": "Verify your email",
  "/shop/dashboard": "Dashboard",
  "/shop/orders": "Orders",
  "/shop/account": "My account",
  "/shop/customers": "Customers",
  "/shop/reports": "Reports",
  "/shop/onboarding": "Set up your shop",
  "/shop/settings": "Settings",
  "/shop/staff": "Staff",
  "/shop/activity": "Activity",
  "/shop/visitors": "Visitors",
  "/shop/products": "Products",
  "/shop/help": "Help",
  "/about": "About",
  "/contact": "Contact and support",
  "/privacy": "Privacy Policy",
  "/terms": "Terms of Use",
};

const PageTitle = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    // the catalog page puts the shop's name in once it has it
    let path = pathname;
    while (path.endsWith("/")) path = path.slice(0, -1);
    const name = pathname.startsWith("/c/") ? "Catalog" : TITLES[path || "/"];
    const title = name ? `${name} - OrderNest` : "OrderNest";
    document.title = IS_DEV_COPY ? `DEV - ${title}` : title;
  }, [pathname]);
  return null;
};

export default PageTitle;
