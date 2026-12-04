import { WHATS_NEW_ITEMS, WHATS_NEW_RELEASES, WHATS_NEW_VERSION } from "./updates";

// Remembers (in this browser) which update each user has already read.
// Kept per user, so two shop owners on one computer each see it once.
const keyFor = (userId) => `whatsNewSeen:${userId}`;

const readSeen = (userId) => {
  try {
    return localStorage.getItem(keyFor(userId));
  } catch {
    return null;
  }
};

// The items this user has not read yet: those added after the version they last read.
// Nothing remembered, or a version this list does not know: all of them.
export const whatsNewItemsFor = (userId) => {
  const seen = readSeen(userId);
  const at = WHATS_NEW_RELEASES.indexOf(seen);
  if (at < 0) return WHATS_NEW_ITEMS;
  return WHATS_NEW_ITEMS.filter((item) => WHATS_NEW_RELEASES.indexOf(item.since) > at);
};

export const hasSeenWhatsNew = (userId) => {
  if (!userId) return true; // not logged in: nothing to show
  if (readSeen(userId) === WHATS_NEW_VERSION) return true;
  return whatsNewItemsFor(userId).length === 0; // nothing new for this person
};

export const markWhatsNewSeen = (userId) => {
  if (!userId) return;
  try {
    localStorage.setItem(keyFor(userId), WHATS_NEW_VERSION);
  } catch {
    // storage blocked: the popup may show again next time, nothing else breaks
  }
};

// Log out: remove the login details but keep the "already read" notes,
// otherwise the popup would come back after every login.
export const clearSession = () => {
  ["token", "userId", "shopId", "shop", "devShop", "isDeveloper"].forEach((key) =>
    localStorage.removeItem(key)
  );
};
