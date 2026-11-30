// The server runs on a free plan: it sleeps after 15 quiet minutes and takes
// about 30 seconds to wake. So it is woken as soon as the shop's side of the
// app is opened (before anyone presses Login), and kept awake while someone is
// looking at it. A customer's tracking or catalog page needs no extra call:
// using it is what wakes the server.
const SERVER = process.env.REACT_APP_BASE_URL || "";
const WAKE_EVERY = 10 * 60 * 1000;

export const keepServerAwake = () => {
  if (!SERVER) return;
  let woken = 0;
  const needed = () => localStorage.getItem("token") || window.location.pathname.startsWith("/shop");
  const wake = () => {
    if (document.visibilityState !== "visible" || Date.now() - woken < WAKE_EVERY || !needed()) return;
    woken = Date.now();
    fetch(`${SERVER}/health`, { mode: "no-cors" }).catch(() => {});
  };
  document.addEventListener("visibilitychange", wake);
  setInterval(wake, 5 * 1000); // soon after reaching the login page, too
  wake();
};
