import { Bird, LogOut, Menu, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import SideDrawer from "./SideDrawer";
import LogoutDialog from "./LogoutDialog";
import DevBanner from "./DevBanner";
import NavMenu from "./NavMenu";
import { navGroupsFor, navItemsFor } from "./navItems";
import { getShopLogo } from "../../../common/utils/utils";
import { preloadPage, preloadWhenIdle } from "../../../common/utils/pages";
import { HELPERS, getHelper } from "../../helper/choice";
import { helperAsk } from "../../helper/signals";
import NewOrder from "../../orders/components/NewOrder";
import { openNewOrder } from "../../orders/utils/newOrder";
import { can } from "../../../common/utils/permissions";

// The top bar. On a computer (768 px and wider) the pages and Logout are right
// here as icons, one click away (names are written next to the icons on wider
// screens). On a phone there is the menu button, which opens the side menu.
const Navbar = ({ shop, account, onLogout }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const { pathname } = useLocation();
  const isAdmin = account?.role === "admin";
  const items = navItemsFor(isAdmin, Boolean(account?.isDeveloper), account);
  const groups = navGroupsFor(isAdmin, Boolean(account?.isDeveloper), account);
  // the page being opened: a page that is not downloaded yet takes a moment, so say so
  const [opening, setOpening] = useState(null);
  const paths = items.map((i) => i.path).join("|");

  // quietly download the other pages, so a click on them is instant
  useEffect(() => preloadWhenIdle(paths ? paths.split("|") : []), [paths]);

  // if it never opens (a bad connection), stop saying "opening" after a while
  useEffect(() => {
    if (!opening) return undefined;
    const timer = setTimeout(() => setOpening(null), 20000);
    return () => clearTimeout(timer);
  }, [opening]);
  const openingItem = items.find((i) => i.path === opening);
  const bird = HELPERS.find((h) => h.id === getHelper() && h.id !== "off");

  // Escape closes the logout question
  useEffect(() => {
    if (!confirmingLogout) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setConfirmingLogout(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmingLogout]);


  // a page link in the bar: icon and name
  const barLink = ({ path, label, icon: Icon }) => {
    const current = pathname === path;
    return (
      <Link
        to={path}
        onClick={() => !current && setOpening(path)}
        onPointerEnter={() => preloadPage(path)}
        onFocus={() => preloadPage(path)}
        onTouchStart={() => preloadPage(path)}
        aria-busy={opening === path ? "true" : undefined}
        aria-current={current ? "page" : undefined}
        className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition ${
          current
            ? "bg-orange-100 text-orange-900"
            : opening === path
              ? "bg-stone-100 text-stone-900 animate-pulse motion-reduce:animate-none"
              : "text-stone-700 hover:bg-stone-100"
        }`}
      >
        <Icon size={20} aria-hidden="true" className={current ? "text-orange-800" : "text-stone-500"} />
        <span>{label}</span>
      </Link>
    );
  };

  // the button of a drop-down menu
  const barButton = (active, open) =>
    `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition ${
      active ? "bg-orange-100 text-orange-900" : open ? "bg-stone-100 text-stone-900" : "text-stone-700 hover:bg-stone-100"
    }`;

  // a page inside a drop-down menu
  const menuLink = ({ path, label, icon: Icon }) => {
    const current = pathname === path;
    return (
      <Link
        key={path}
        to={path}
        role="menuitem"
        onClick={() => !current && setOpening(path)}
        onPointerEnter={() => preloadPage(path)}
        onFocus={() => preloadPage(path)}
        aria-current={current ? "page" : undefined}
        className={`flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-stone-100 focus:bg-stone-100 focus:outline-none ${
          current ? "bg-orange-50 text-orange-900 font-medium" : "text-stone-800"
        }`}
      >
        <Icon size={18} aria-hidden="true" className={current ? "text-orange-800" : "text-stone-500"} />
        {label}
      </Link>
    );
  };

  return (
    <>
      {/* For the keyboard and screen readers: jump over the bar. Seen only when it has focus */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-medium focus:text-orange-800 focus:shadow-lg focus:ring-2 focus:ring-orange-500"
      >
        Skip to content
      </a>
      {/* One sticky block: the developer banner (if any) and the bar stay together */}
      <div className="sticky top-0 z-10">
      {openingItem && (
        <div role="status" className="absolute top-0 inset-x-0 h-1 bg-orange-500 animate-pulse motion-reduce:animate-none z-10">
          <span className="sr-only">Opening {openingItem.label}</span>
        </div>
      )}
      {account?.devMode && <DevBanner shop={shop} />}
      <nav className="app-bar bg-white border-b border-stone-200 shadow-sm px-4 md:px-6 py-3 flex justify-between items-center gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={getShopLogo(shop)}
            alt="Shop Logo"
            className="w-10 h-10 shrink-0 rounded-full border border-stone-300 object-cover"
          />
          {/* data-helper-letters: the helper bird may play with these when nobody is about */}
          <span data-helper-letters className="text-lg md:text-xl font-semibold text-stone-900 truncate">
            {shop.name || "Your Shop"}
          </span>
        </div>

        {/* Computer: the daily pages, a Manage menu (owner) and the person menu */}
        <div className="hidden md:flex items-center gap-1 shrink-0">
          {shop?._id && can(account, "createOrders") && (
            <button
              type="button"
              onClick={openNewOrder}
              title="New order (press N)"
              className="mr-1 flex items-center gap-1 px-3 py-2 rounded-md text-sm font-medium bg-orange-700 text-white hover:bg-orange-800"
            >
              <Plus size={18} aria-hidden="true" /> New order
              <kbd className="ml-1 hidden lg:inline rounded border border-white/60 px-1.5 text-xs font-sans">N</kbd>
            </button>
          )}
          <ul className="flex items-center gap-1" aria-label="Pages">
            {groups.work.map((item) => (
              <li key={item.path}>{barLink(item)}</li>
            ))}
          </ul>
          {groups.manage.length > 0 && (
            <NavMenu
              label="Manage"
              active={groups.manage.some((i) => i.path === pathname)}
              buttonClass={barButton}
              content={<span>Manage</span>}
            >
              {groups.manage.map((item) => menuLink(item))}
            </NavMenu>
          )}
          <span className="mx-1 h-6 w-px bg-stone-200" aria-hidden="true" />
          <NavMenu
            label="Account menu"
            hideLabel
            active={groups.me.some((i) => i.path === pathname)}
            buttonClass={barButton}
            content={
              <>
                <span
                  aria-hidden="true"
                  data-helper-avatar
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-100 text-sm font-semibold text-orange-900"
                >
                  {(account?.name || "?").trim().charAt(0).toUpperCase()}
                </span>
                <span className="hidden lg:inline max-w-[8rem] truncate">{account?.name}</span>
              </>
            }
          >
            <div className="px-4 py-2 border-b border-stone-100">
              <p className="text-sm font-semibold text-stone-900 truncate">{account?.name}</p>
              <p className="text-xs text-stone-600">{isAdmin ? "Owner" : "Staff"}</p>
            </div>
            {groups.me.map((item) => menuLink(item))}
            {bird && (
              <button
                type="button"
                role="menuitem"
                onClick={helperAsk}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-stone-800 hover:bg-stone-100 focus:bg-stone-100 focus:outline-none"
              >
                <Bird size={18} className="text-stone-500" aria-hidden="true" />
                Ask {bird.label}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => setConfirmingLogout(true)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-stone-800 hover:bg-stone-100 focus:bg-stone-100 focus:outline-none border-t border-stone-100"
            >
              <LogOut size={18} className="text-stone-500" aria-hidden="true" />
              Log out
            </button>
          </NavMenu>
        </div>

        {/* Phone: the menu button */}
        <button
          onClick={() => setIsOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
          className="md:hidden p-2.5 rounded-md hover:bg-stone-100 transition"
        >
          <Menu size={24} className="text-stone-700" />
        </button>
      </nav>
      </div>

      <NewOrder shop={shop} account={account} />

      {/* The side menu is only for phones (hidden on a computer) */}
      <div className="md:hidden">
        <SideDrawer
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          onLogout={onLogout}
          isAdmin={isAdmin}
          isDeveloper={Boolean(account?.isDeveloper)}
          account={account}
          onOpening={setOpening}
          bird={bird?.label}
        />
      </div>

      {confirmingLogout && (
        <LogoutDialog onStay={() => setConfirmingLogout(false)} onLogout={onLogout} />
      )}
    </>
  );
};

export default Navbar;
