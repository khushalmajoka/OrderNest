import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, X } from "lucide-react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns";
import { useBackToClose } from "../hooks/useBackToClose";

// The frame of a form window (Create / Edit order): dark backdrop, white card,
// title with a back arrow.
//
// Closing rules, so typed text is never lost by accident:
//  - the back-arrow, the Cancel button and the phone's Back button close it, but
//    ask first when something has been typed or changed (`dirty`);
//  - tapping the dark area or pressing Escape closes it ONLY while nothing has
//    been typed or changed.
// It also locks the page behind it from scrolling, moves the keyboard focus into
// the window, and keeps Tab inside it.
// The date box and its calendar come from a library with its own colours:
// tell it when the app is in dark mode
const darkDates = createTheme({ palette: { mode: "dark", primary: { main: "#fb923c" }, background: { paper: "#1f1d1b" } } });
const DateColours = ({ children }) =>
  document.documentElement.dataset.theme === "dark" ? <ThemeProvider theme={darkDates}>{children}</ThemeProvider> : children;

// Asked before typed text is thrown away
export const mayClose = (dirty) => !dirty || window.confirm("Close without saving? What you typed will be lost.");

// wide: a bigger window for forms with a lot in them (the product form)
// stepBack: for a window with steps. Returns true when it went one step back (the
// phone's Back button then keeps the window open)
const ModalShell = ({ title, dirty, onClose, onSubmit, children, wide = false, stepBack, frame = false, roomy = false }) => {
  const formRef = useRef(null);
  const titleId = useId();
  // Escape listener always sees the newest values without re-attaching
  const latest = useRef({ dirty, onClose });
  latest.current = { dirty, onClose, stepBack };

  useBackToClose(titleId, () => {
    // Back with the calendar open closes only the calendar
    if (document.querySelector(".MuiPickersPopper-root, .MuiDialog-root")) {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return false;
    }
    if (latest.current.stepBack?.()) return false;
    if (!mayClose(latest.current.dirty)) return false;
    latest.current.onClose();
    return true;
  });

  // Lock the page behind the window; put focus inside it (the card itself,
  // so no keyboard pops up on a phone)
  useEffect(() => {
    const previous = document.body.style.overflow;
    const returnTo = document.activeElement;
    document.body.style.overflow = "hidden";
    formRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previous;
      if (returnTo && document.contains(returnTo)) returnTo.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // The date picker's own calendar handles its own Escape
      if (document.querySelector(".MuiPickersPopper-root, .MuiPopper-root")) return;
      if (!latest.current.dirty) latest.current.onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // A framed window fills a phone's screen: stay above the on-screen keyboard
  // (some phones draw it over the page without making the page smaller)
  const [seen, setSeen] = useState(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!frame || !view) return undefined;
    const fit = () => setSeen({ top: view.offsetTop, height: view.height, bottom: "auto" });
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [frame]);

  // framed (a window with steps): only as big as what is in it, up to the screen.
  // On a phone it is a sheet at the bottom, so its buttons stay in one place; on a
  // computer its top stays put. roomy: wider, for a step with a lot to show
  const size = frame
    ? `flex flex-col gap-3 max-h-full sm:max-h-[min(44rem,100%)] rounded-t-2xl sm:rounded-lg overflow-hidden transition-[max-width] duration-300 motion-reduce:transition-none ${roomy ? "sm:max-w-3xl" : "sm:max-w-md"}`
    : `rounded-lg overflow-y-auto space-y-4 ${wide ? "max-w-3xl max-h-[94vh]" : "max-w-md max-h-[90vh]"}`;

  // Tab / Shift+Tab wrap around inside the window
  const keepFocusInside = (e) => {
    if (e.key !== "Tab") return;
    const form = formRef.current;
    if (!form || !form.contains(document.activeElement)) return;
    const items = [...form.querySelectorAll("input, select, textarea, button:not([disabled])")].filter(
      (el) => el.offsetParent !== null && el.tabIndex !== -1
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === form)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      role="presentation"
      className={`fixed inset-0 bg-black bg-opacity-50 flex justify-center z-50 ${frame ? "items-end sm:items-start pt-3 sm:p-4 sm:pt-[7vh]" : "items-center p-4"} animate-fade-in motion-reduce:animate-none`}
      style={seen || undefined}
      onMouseDown={(e) => {
        // Only a tap on the dark area itself (not inside the card, not on the
        // date picker's calendar), and only if nothing was typed
        if (e.target === e.currentTarget && !dirty) onClose();
      }}
    >
      <form
        ref={formRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onSubmit={onSubmit}
        onKeyDown={keepFocusInside}
        className={`bg-white shadow-lg p-4 sm:p-6 w-full ${size} relative outline-none animate-fade-up motion-reduce:animate-none`}
      >
        {/* The Close button sits beside the heading, not inside it, so the heading reads as just the title */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => mayClose(dirty) && onClose()}
            aria-label="Close"
            className={`absolute ${frame ? "-right-1 sm:right-0" : "-left-1 sm:left-1"} top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-md text-gray-600 hover:text-black hover:bg-gray-100`}
          >
            {/* a window with steps has its own Back button: this one gives up the whole thing */}
            {frame ? <X size={22} aria-hidden="true" /> : <ArrowLeft size={20} aria-hidden="true" />}
          </button>
          <h2 id={titleId} className="text-xl font-bold text-center text-gray-800 px-10">{title}</h2>
        </div>
        {/* Needed by the date box inside; only these windows use dates, so it
            lives here and not at the top of the whole app */}
        <DateColours>
          <LocalizationProvider dateAdapter={AdapterDateFns}>{children}</LocalizationProvider>
        </DateColours>
      </form>
    </div>
  );
};

// A box with its name written above it (the name stays visible after typing,
// unlike a placeholder).
export const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="block text-sm font-medium text-gray-700 mb-1">
      {label}
      {hint && <span className="font-normal text-gray-500"> {hint}</span>}
    </span>
    {children}
  </label>
);

export const inputClass =
  "w-full border border-gray-300 p-2 rounded focus:outline-none focus:ring-2 focus:ring-orange-400";

export default ModalShell;
