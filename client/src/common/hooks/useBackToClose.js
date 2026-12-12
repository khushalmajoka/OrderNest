import { useEffect, useRef } from "react";

// The phone's Back button (or swipe back) closes the window on top instead of
// leaving the page. While the window is open it has its own step in the
// browser's history: Back takes that step, and we close the window.
//   id: a name for this window
//   onBack: what Back does. Return false to keep the window open.
const open = new Set();

export const useBackToClose = (id, onBack) => {
  const latest = useRef(onBack);
  latest.current = onBack;

  useEffect(() => {
    const onMine = () => window.history.state?.modal === id;
    // the router's own notes are kept, so it sees the same page
    const add = () => window.history.pushState({ ...window.history.state, modal: id }, "");
    open.add(id);
    if (!onMine()) add();
    const back = () => {
      if (!onMine() && latest.current() === false) add();
    };
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      open.delete(id);
      // closed some other way: take our step out again. Waited for a moment,
      // because React in development closes and opens once at the start.
      setTimeout(() => {
        if (!open.has(id) && onMine()) window.history.back();
      }, 0);
    };
  }, [id]);
};
