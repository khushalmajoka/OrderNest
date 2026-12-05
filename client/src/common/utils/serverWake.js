// The server runs on a free plan: it sleeps after 15 quiet minutes and takes
// about 30 seconds to wake. So it is woken as soon as the shop's side of the
// app is opened (before anyone presses Login), and kept awake while someone is
// looking at it. A customer's tracking or catalog page needs no extra call:
// using it is what wakes the server.
//
// Someone who switches to another tab or window for a while must not come back
// to a sleeping server, so the server is also kept awake while the page is
// hidden, for up to HIDDEN_FOR_AT_MOST after the page was last on screen
// (after that the person has probably left, and the server may sleep).
//
// From 9:00 to 23:00 India time an outside timer (cron-job.org) visits the server
// every 5 minutes, so a hidden page does not need to. It only does this at night.
const SERVER = process.env.REACT_APP_BASE_URL || "";
export const WAKE_EVERY = 10 * 60 * 1000;
export const HIDDEN_FOR_AT_MOST = 3 * 60 * 60 * 1000;

// Is it shop hours (9:00 to 23:00 India time) at this moment?
export const inShopHours = (now) => {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(now));
  return hour >= 9 && hour < 23;
};

// Should the server be asked to stay awake now? (all times in milliseconds)
export const shouldWake = ({ visible, now, lastWoken, lastSeen, needed, shopHours = false }) => {
  if (!needed || now - lastWoken < WAKE_EVERY) return false;
  if (visible) return true;
  if (shopHours) return false;
  return now - lastSeen < HIDDEN_FOR_AT_MOST;
};

export const keepServerAwake = () => {
  if (!SERVER) return;
  let woken = 0;
  let seen = Date.now(); // when the page was last on screen
  const needed = () => Boolean(localStorage.getItem("token")) || window.location.pathname.startsWith("/shop");
  const wake = () => {
    const visible = document.visibilityState === "visible";
    const now = Date.now();
    if (visible) seen = now;
    if (!shouldWake({ visible, now, lastWoken: woken, lastSeen: seen, needed: needed(), shopHours: inShopHours(now) })) return;
    woken = now;
    fetch(`${SERVER}/health`, { mode: "no-cors" }).catch(() => {});
  };
  document.addEventListener("visibilitychange", wake);
  setInterval(wake, 5 * 1000); // soon after reaching the login page, too; a hidden page still gets about one tick a minute
  wake();
};
