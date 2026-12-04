import { shouldWake, WAKE_EVERY, HIDDEN_FOR_AT_MOST } from "./serverWake";

const base = { visible: true, now: 10 * 60 * 60 * 1000, lastWoken: 0, lastSeen: 10 * 60 * 60 * 1000, needed: true };

test("a page on screen wakes the server when 10 minutes have passed", () => {
  expect(shouldWake(base)).toBe(true);
  expect(shouldWake({ ...base, lastWoken: base.now - WAKE_EVERY + 1000 })).toBe(false);
  expect(shouldWake({ ...base, lastWoken: base.now - WAKE_EVERY })).toBe(true);
});

test("a hidden page keeps the server awake, for 3 hours at most", () => {
  const hidden = { ...base, visible: false };
  expect(shouldWake({ ...hidden, lastSeen: base.now - 20 * 60 * 1000 })).toBe(true);
  expect(shouldWake({ ...hidden, lastSeen: base.now - HIDDEN_FOR_AT_MOST + 1000 })).toBe(true);
  expect(shouldWake({ ...hidden, lastSeen: base.now - HIDDEN_FOR_AT_MOST })).toBe(false);
});

test("nothing is asked when it is not needed", () => {
  expect(shouldWake({ ...base, needed: false })).toBe(false);
  expect(shouldWake({ ...base, visible: false, needed: false })).toBe(false);
});

test("a hidden page does not ask more often than every 10 minutes", () => {
  expect(shouldWake({ ...base, visible: false, lastWoken: base.now - 60 * 1000 })).toBe(false);
});
