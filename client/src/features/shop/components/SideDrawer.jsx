import { Bird, LogOut, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import LogoutDialog from "./LogoutDialog";
import { navGroupsFor } from "./navItems";
import { helperAsk } from "../../helper/signals";

// The side menu for phones (on a computer the pages are in the top bar).
const SideDrawer = ({ isOpen, onClose, onLogout, isAdmin, isDeveloper = false, account = null, onOpening, bird = "" }) => {
  const [showDrawer, setShowDrawer] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const groups = navGroupsFor(isAdmin, isDeveloper, account);

  useEffect(() => {
    if (isOpen) {
      setShowDrawer(true);
    } else {
      const timer = setTimeout(() => setShowDrawer(false), 300);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Escape closes the question first, then the menu
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (confirmingLogout) setConfirmingLogout(false);
      else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, confirmingLogout, onClose]);

  if (!isOpen && !showDrawer) return null;

  return (
    <div className="fixed inset-0 z-20 flex">
      {/* Overlay */}
      <div
        role="presentation"
        className={`flex-1 bg-black/40 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />

      {/* Drawer */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`w-64 bg-gradient-to-b from-orange-50 to-white h-full shadow-lg p-6 flex flex-col transform transition-transform duration-300 ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-stone-900">Menu</h2>
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="p-2.5 rounded-md hover:bg-stone-100 transition"
          >
            <X className="text-stone-700" size={22} />
          </button>
        </div>

        <div className="overflow-y-auto -mx-2 px-2 flex-1 min-h-0">
          {[
            ["Work", groups.work],
            ["Manage", groups.manage],
            ["Me", groups.me],
          ]
            .filter(([, list]) => list.length > 0)
            .map(([title, list]) => (
              <section key={title} aria-label={title} className="mb-3">
                <h3 className="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-stone-600">{title}</h3>
                {list.map(({ path, label, icon: Icon }) => {
                  const current = pathname === path;
                  return (
                    <button
                      key={path}
                      onClick={() => {
                        if (!current) onOpening?.(path);
                        void navigate(path);
                        onClose();
                      }}
                      aria-current={current ? "page" : undefined}
                      className={`flex w-full items-center gap-3 px-4 py-3 rounded-md transition ${
                        current ? "bg-orange-100 text-orange-900 font-medium" : "text-stone-800 hover:bg-stone-100"
                      }`}
                    >
                      <Icon className={current ? "text-orange-800" : "text-stone-500"} size={20} aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </section>
            ))}
        </div>

        <div className="pt-3">
          {bird && (
            <button
              onClick={() => {
                onClose();
                // after the menu has slid away
                setTimeout(helperAsk, 350);
              }}
              className="flex items-center gap-3 w-full px-4 py-3 mb-2 rounded-md border border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
            >
              <Bird size={20} className="text-stone-500" aria-hidden="true" />
              Ask {bird}
            </button>
          )}
          <button
            onClick={() => setConfirmingLogout(true)}
            className="flex items-center gap-3 w-full px-4 py-3 rounded-md bg-orange-700 hover:bg-orange-800 text-white font-medium shadow"
          >
            <LogOut size={20} />
            Log out
          </button>
        </div>
      </div>

      {confirmingLogout && (
        <LogoutDialog onStay={() => setConfirmingLogout(false)} onLogout={onLogout} />
      )}
    </div>
  );
};

export default SideDrawer;
