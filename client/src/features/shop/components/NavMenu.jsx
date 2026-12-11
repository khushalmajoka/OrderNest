import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

// A drop-down menu for the top bar. Children are rendered inside the panel and must be
// elements with role="menuitem" (links or buttons). Keyboard: Enter/Space/Arrow Down opens,
// arrows move, Escape closes and gives the focus back to the button.
const NavMenu = ({ label, buttonClass, children, active = false, align = "right", content, hideLabel = false }) => {
  const id = useId();
  const root = useRef(null);
  const button = useRef(null);
  const [open, setOpen] = useState(false);

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  const items = () => [...(root.current?.querySelectorAll('[role="menuitem"]') || [])];

  useEffect(() => {
    if (!open) return undefined;
    items()[0]?.focus();
    const onDown = (e) => {
      if (!root.current?.contains(e.target)) close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, close]);

  const onKeyDown = (e) => {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      close(true);
    } else if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const list = items();
      const at = list.indexOf(document.activeElement);
      const next = e.key === "ArrowDown" ? (at + 1) % list.length : (at - 1 + list.length) % list.length;
      list[next]?.focus();
    } else if (!open && e.key === "ArrowDown" && document.activeElement === button.current) {
      e.preventDefault();
      setOpen(true);
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    }
  };

  // the keys of the button and of everything in the menu
  useEffect(() => {
    const element = root.current;
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className={buttonClass(active, open)}
      >
        {content}
        <ChevronDown size={16} aria-hidden="true" className={`text-stone-500 transition ${open ? "rotate-180" : ""}`} />
        {hideLabel && <span className="sr-only">{label}</span>}
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          tabIndex={-1}
          aria-label={label}
          onClick={() => setOpen(false)}
          className={`absolute z-30 mt-2 min-w-[13rem] rounded-lg border border-stone-200 bg-white py-1 shadow-lg ${align === "right" ? "right-0" : "left-0"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
};

export default NavMenu;
