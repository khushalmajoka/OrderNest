// The places on a screen the helper bird can use, and whether they are free.
import { isEmptyArea } from "./spot";

const STEP = 48;

// a phone, held either way (the same rule as in helper.css)
export const isNarrow = () => window.innerWidth < 768 || window.innerHeight < 500;

// the same numbers as in helper.css
export const sizes = () =>
  isNarrow() ? { bird: 56, left: 18, bottom: 12, nest: 76, height: 34 } : { bird: 76, left: 22, bottom: 16, nest: 104, height: 46 };

// how much of the bird shows when it peeks in from an edge
const strip = () => (isNarrow() ? 16 : 34);

// the corner the bird lives in, with the bird in it
export const homeArea = () => {
  const s = sizes();
  const height = s.bottom + s.bird;
  return { left: 8, top: window.innerHeight - height - 4, width: s.nest, height };
};

// the thin strip beside the nest it peeks into
export const peekArea = () => {
  const s = sizes();
  return { left: 0, top: window.innerHeight - s.bottom - s.bird, width: strip(), height: s.bird };
};

// the floor of the screen, where the bird would be at `x` pixels from home.
// null = off the screen, where nothing can be in the way
const floorAt = (x) => {
  const s = sizes();
  const left = Math.max(s.left + x, 0);
  const right = Math.min(s.left + x + s.bird, window.innerWidth);
  if (right - left < 10) return null;
  return { left, top: window.innerHeight - s.bird - 4, width: right - left, height: s.bird };
};

export const somethingAt = (x, ignore) => {
  const area = floorAt(x);
  return Boolean(area) && !isEmptyArea(area, ignore);
};

// how much of the way across has something on it: 0 = clear, 1 = all of it
export const floorBusy = (ignore) => {
  let busy = 0;
  let all = 0;
  for (let x = 0; x < window.innerWidth - sizes().left; x += STEP * 2) {
    all += 1;
    if (somethingAt(x, ignore)) busy += 1;
  }
  return all ? busy / all : 0;
};

// Places at the sides of the screen to look in from. x and y are counted from the nest.
export const sidePeeks = () => {
  const s = sizes();
  const homeTop = window.innerHeight - s.bottom - s.bird;
  const shows = strip();
  const lean = isNarrow() ? 0 : 6;
  const spot = (side, share) => {
    const top = Math.round(window.innerHeight * share);
    const right = side === "right";
    return {
      side,
      y: top - homeTop,
      // drawn a little inside the strip that was found free, as it leans
      x: right ? window.innerWidth - s.left - (shows - lean) - s.bird * 0.15 : shows - lean - s.left - s.bird * 0.85,
      away: right ? window.innerWidth - s.left + 12 : -(s.left + s.bird + 24),
      tilt: right ? -28 : 28,
      area: { left: right ? window.innerWidth - shows : 0, top, width: shows, height: s.bird },
    };
  };
  return [spot("right", 0.38), spot("left", 0.46), spot("right", 0.62), spot("left", 0.24)];
};

// ...and from the top (upside down) and the bottom: enough to show both eyes
export const edgePeeks = () => {
  const s = sizes();
  const homeTop = window.innerHeight - s.bottom - s.bird;
  const shows = Math.round(s.bird * 0.62);
  const spot = (side, share) => {
    const left = Math.round(window.innerWidth * share - s.bird / 2);
    const top = side === "top";
    return {
      side,
      x: left - s.left,
      away: left - s.left,
      y: (top ? shows - s.bird : window.innerHeight - shows) - homeTop,
      awayY: (top ? -s.bird - 10 : window.innerHeight + 10) - homeTop,
      tilt: top ? 180 : 0,
      area: { left, top: top ? 0 : window.innerHeight - shows, width: s.bird, height: shows },
    };
  };
  return [spot("bottom", 0.72), spot("top", 0.42), spot("bottom", 0.46), spot("top", 0.6)];
};
