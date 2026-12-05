import { WHATS_NEW_ITEMS, WHATS_NEW_RELEASES, WHATS_NEW_VERSION } from "./updates";
import { whatsNewItemsFor } from "./whatsNewStorage";

test("the current version is the last release, and every item belongs to a known release", () => {
  expect(WHATS_NEW_RELEASES[WHATS_NEW_RELEASES.length - 1]).toBe(WHATS_NEW_VERSION);
  WHATS_NEW_ITEMS.forEach((item) => expect(WHATS_NEW_RELEASES).toContain(item.since));
});

test("someone who read the previous version sees only the newest items, a new person sees all", () => {
  localStorage.setItem("whatsNewSeen:old", WHATS_NEW_RELEASES[WHATS_NEW_RELEASES.length - 2]);
  const newest = whatsNewItemsFor("old");
  expect(newest.length).toBeGreaterThan(0);
  newest.forEach((item) => expect(item.since).toBe(WHATS_NEW_VERSION));
  expect(whatsNewItemsFor("brand-new")).toHaveLength(WHATS_NEW_ITEMS.length);
});
