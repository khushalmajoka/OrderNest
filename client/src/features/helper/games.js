// The bird's games with the things on the screen. Everything it takes is a copy
// (see play.js), carried in its beak, and put back where it came from.
import {
  barCharts, bigLetter, bigNumbers, dip, heading, headingWithRoom, homeTop, logo, logoPlaces, menuItems,
  menuParts, nameWord, nextDigits, perches, restingAngles, seatOn, spot, takeBars, takeText, takeThing,
  textBox, writtenLike,
} from "./play";
import { sizes } from "./places";

export const makeGames = ({ self, move, fly, soar, begin, stay, flyHome, between, chance }) => {
  // where the bird is when this is in its beak (near the top of the screen it may
  // be partly out of sight above it)
  const beakAt = (thing, place) => {
    const s = sizes();
    const left = Math.min(Math.max(place.left + thing.width / 2 - s.bird / 2, 4), window.innerWidth - s.bird - 4);
    // the thing hangs from the beak, below the eyes
    const top = Math.min(Math.max(place.top + Math.min(thing.height * 0.22, 6) - s.bird * 0.62, -s.bird * 0.45), homeTop());
    return { x: Math.round(left - s.left), y: Math.round(top - homeTop()) };
  };

  const carry = (walk, thing, to, ms, then) => {
    const at = beakAt(thing, to);
    thing.hold(true);
    thing.moveTo(to.left, to.top, ms, { scale: to.scale, look: to.look, turn: to.turn });
    move(walk, "carry", { x: at.x, y: at.y, ms, ease: "ease-in-out" }, ms, () => {
      thing.hold(false);
      then();
    });
  };

  // flies to something, takes it in its beak and hands the copy on
  const pickUp = (walk, source, take, then) => {
    const box = source.box || source.getBoundingClientRect();
    const at = beakAt(box, box);
    fly(walk, at, () => {
      const thing = take(self.stage, source);
      move(walk, "peck", { x: at.x, y: at.y, ms: 0 }, 900, () => then(thing));
    });
  };

  // goes to something left lying about and carries it back where it belongs
  const putAway = (walk, thing, from, then) => {
    const at = beakAt(thing, from);
    fly(walk, at, () =>
      move(walk, "peck", { x: at.x, y: at.y, ms: 0 }, 700, () =>
        carry(walk, thing, { ...thing.home, look: thing.own }, 1900, () => {
          thing.release();
          then();
        })
      )
    );
  };

  const cheer = (walk) => move(walk, "party", { x: self.at, y: self.y, ms: 0 }, 1500, () => flyHome(walk));

  // a wide loop and back to the nest for a nap
  const roundAndNap = (walk, then) => {
    const through = (across, down) => spot(window.innerWidth * across, window.innerHeight * down);
    const nest = { x: 0, y: 0, nested: true };
    soar(walk, [{ x: self.at, y: self.y }, through(0.55, 0.3), through(0.75, 0.5), through(0.5, 0.65), through(0.25, 0.5), { x: 0, y: 0 }], () =>
      move(walk, "sleep", { ...nest, ms: 0 }, between(8000, 25000), () => move(walk, "stretch", { ...nest, ms: 0 }, 1600, then))
    );
  };

  // right after the words of something, written like them
  const afterWords = (destination, gap) => {
    if (!destination) return null;
    return (thing) => {
      const words = textBox(destination);
      return {
        left: Math.min(words.right + gap, window.innerWidth - thing.width * 1.4 - 8),
        top: words.top + (words.height - thing.height) / 2,
        look: writtenLike(destination),
      };
    };
  };

  // takes something, puts it somewhere funny, admires it, and brings it back
  const borrow = (name, source, take, placeFor) => {
    if (!source || !placeFor) return false;
    const walk = begin(name);
    pickUp(walk, source, take, (thing) => {
      const to = placeFor(thing);
      carry(walk, thing, to, 1900, () => {
        // what was there makes way
        to.instead?.setAttribute("data-helper-away", "");
        const s = sizes();
        const side = to.below ? spot(to.left + (thing.width - s.bird) / 2, to.top + thing.height + 2) : spot(to.left + thing.width + 12, to.top + thing.height - s.bird * 0.75);
        move(walk, "dance", { x: side.x, y: side.y, ms: 500 }, between(5000, 12000), () => {
          to.instead?.removeAttribute("data-helper-away");
          putAway(walk, thing, to, () => cheer(walk));
        });
      });
    });
    return true;
  };

  return {
    // the last word of the shop's name, or a whole name out of the menu
    word(turn) {
      const { names } = menuParts();
      const part = nameWord();
      const menu = names[turn % Math.max(names.length, 1)];
      const source = (turn % 2 && menu) || part || menu;
      if (!source) return false;
      const width = (source.box || source.getBoundingClientRect()).width;
      return borrow("word", source, source === part ? takeText : takeThing, afterWords(headingWithRoom(width * 1.4, self.root()), 8));
    },
    // single letters only out of the big, bold words
    letter(turn) {
      const part = bigLetter(turn);
      if (!part) return false;
      const title = heading();
      const to = title === part.holder ? document.querySelector("[data-helper-letters]") : title;
      return borrow("letter", part, takeText, afterWords(to, 2));
    },
    // the logo goes somewhere that makes sense: beside a heading, beside a name in
    // the menu, or in place of the person's own picture
    logo() {
      const taken = logo();
      const places = taken ? logoPlaces(taken.getBoundingClientRect(), self.root()) : [];
      if (!places.length) return false;
      return borrow("logo", taken, takeThing, () => places[Math.floor(chance() * places.length)]);
    },

    // takes a name, an icon, the person's picture or the logo home to its nest,
    // leaves it there while it goes about, and later puts it back
    stash(turn) {
      const { names, icons, face } = menuParts();
      const things = [names[turn % Math.max(names.length, 1)], face, icons[turn % Math.max(icons.length, 1)], logo()].filter(Boolean);
      if (!things.length || !self.inNest()) return false;
      const walk = begin("stash");
      pickUp(walk, things[turn % things.length], takeThing, (thing) => {
        const s = sizes();
        const inNest = { left: 8 + s.nest * 0.72 - thing.width / 2, top: window.innerHeight - 24 - thing.height / 2, turn: -8 };
        carry(walk, thing, inNest, 2000, () =>
          stay(walk, { x: 0, y: 0, nested: true }, between(5000, 12000), () => {
            const seats = perches(self.root());
            const back = () => roundAndNap(walk, () => putAway(walk, thing, inNest, () => cheer(walk)));
            if (!seats.length) return back();
            const seat = seatOn(seats[(turn * 3 + 1) % seats.length], 0.5);
            fly(walk, seat, () => stay(walk, { x: seat.x, y: seat.y }, between(8000, 20000), back));
          })
        );
      });
      return true;
    },

    // collects figures from here and there and adds them on to the end of a big
    // number (a little crooked, so nobody takes them for real), then tidies up
    numbers(turn) {
      const found = bigNumbers(self.root());
      const target = found.find((el) => el.textContent.includes("₹")) || found[0];
      const digits = target ? nextDigits(found, target, turn) : [];
      if (!digits.length) return false;
      const walk = begin("numbers");
      const added = [];
      let end = textBox(target).right + 2;
      const add = (i) => {
        if (i === digits.length) return admire();
        pickUp(walk, digits[i], takeText, (thing) => {
          const words = textBox(target);
          const look = writtenLike(target);
          const bigger = Number.parseFloat(look.fontSize) / Number.parseFloat(thing.own.fontSize) || 1;
          const width = thing.width * bigger;
          const to = { left: end + (width - thing.width) / 2, top: words.top + (words.height - thing.height) / 2 + (i % 2 ? 3 : -2), turn: i % 2 ? -9 : 8, look };
          end += width + 2;
          added.push({ thing, to });
          carry(walk, thing, to, 1500, () => add(i + 1));
        });
      };
      const admire = () => {
        const s = sizes();
        const below = spot(end - s.bird, textBox(target).bottom + 4);
        move(walk, "dance", { x: below.x, y: below.y, ms: 500 }, between(4000, 9000), () => roundAndNap(walk, () => undo(added.length - 1)));
      };
      const undo = (i) => {
        if (i < 0) return cheer(walk);
        putAway(walk, added[i].thing, added[i].to, () => undo(i - 1));
      };
      add(0);
      return true;
    },

    // nudges the end bar of a chart, from either side: they all go over, one
    // after another. Later it stands them up again, one by one
    domino(turn) {
      const charts = barCharts(self.root());
      if (!charts.length) return false;
      const chart = charts[turn % charts.length];
      const way = chance() < 0.5 ? 1 : -1;
      const bars = way > 0 ? chart : [...chart].reverse();
      const walk = begin("domino");
      const s = sizes();
      const first = bars[0].getBoundingClientRect();
      const behindX = way > 0 ? first.left - s.bird * 0.86 : first.right - s.bird * 0.14;
      const behind = spot(behindX, Math.min(first.top + first.height * 0.3, first.bottom - s.bird) - s.bird * 0.1);
      fly(walk, behind, () => {
        const stood = takeBars(self.stage, bars, way);
        const rests = restingAngles(stood);
        const later = (ms, what) => self.later(() => self.walk === walk && what(), ms);
        // each goes when the one before reaches it; a tall one takes longer
        let at = 220;
        stood.forEach((bar, i) => {
          if (i) at += Math.min(Math.max(Math.sqrt(stood[i - 1].height) * 9, 60), 170);
          const falls = Math.min(Math.max(Math.sqrt(bar.height) * 42, 260), 560);
          later(at, () => bar.tip(rests[i], falls, "cubic-bezier(.55, 0, 1, .45)"));
          // a little jump back as it lands
          later(at + falls, () => bar.tip(rests[i] - 4, 110, "ease-out"));
          later(at + falls + 110, () => bar.tip(rests[i], 110, "ease-in"));
        });
        move(walk, way > 0 ? "dragright" : "dragleft", { x: behind.x + way * 14, y: behind.y, ms: 220 }, at + 1100, () => {
          // sits on top of the heap, feet on whatever is highest there
          const middle = (stood[0].pivot + stood[stood.length - 1].pivot) / 2;
          const top = Math.min(...[-10, 0, 10].map((off) => topOfHeap(stood, rests, way, middle + off)));
          const seat = spot(middle - s.bird / 2, top - s.bird * 0.92);
          fly(walk, seat, () => stay(walk, { x: seat.x, y: seat.y }, between(8000, 18000), () => raise(0), 0));
        });
        // the end of a bar, where the beak takes hold of it
        const tipOf = (bar, angle) => {
          const turned = (angle * Math.PI) / 180;
          const x = bar.pivot + way * bar.height * Math.sin(turned) - way * (bar.width / 2) * Math.cos(turned);
          const y = bar.floor - bar.height * Math.cos(turned) - (bar.width / 2) * Math.sin(turned);
          return spot(x - s.bird / 2, y - s.bird * 0.63);
        };
        const lift = (bar, angle, ms, then) => {
          bar.tip(angle, ms, "linear");
          const to = tipOf(bar, angle);
          move(walk, "carry", { x: to.x, y: to.y, ms }, ms, then);
        };
        const raise = (i) => {
          if (i === stood.length) {
            self.putBack();
            return cheer(walk);
          }
          const bar = stood[i];
          const grab = tipOf(bar, rests[i]);
          move(walk, "fly", { x: grab.x, y: grab.y, ms: 320, ease: "ease-in-out" }, 320, () => lift(bar, rests[i] / 2, 220, () => lift(bar, 0, 220, () => raise(i + 1))));
        };
      });
      return true;
    },

    // gets hold of a name in the menu (or the page's heading) from below, tugs
    // until it comes away, lets it drop to the floor, and later puts it back
    pull() {
      // on a phone the menu is shut away: the heading gets it
      const items = menuItems();
      const target = items.find((el) => el.getAttribute("aria-current") === "page") || items[0] || heading();
      if (!target) return false;
      const walk = begin("pull");
      const s = sizes();
      const box = target.getBoundingClientRect();
      const below = spot(box.left + box.width / 2 - s.bird / 2, box.bottom - s.bird * 0.14);
      fly(walk, below, () => {
        self.wobble = dip(target);
        const thing = takeThing(self.stage, target);
        const { left, top } = thing.home;
        const floor = window.innerHeight - thing.height - 6;
        // each tug brings it a little further, then it gives
        const tug = (i) => {
          const far = [5, 0, 10, 2, 16, 4][i];
          if (far === undefined) return drop();
          thing.moveTo(left, top + far, 240, { turn: far / 3 });
          move(walk, "pull", { x: below.x, y: below.y + far, ms: 240, ease: "ease-in-out" }, 330, () => tug(i + 1));
        };
        const drop = () => {
          // falls faster and faster, bounces twice and lies there a bit askew
          thing.moveTo(left + 10, floor, 800, { turn: 14, ease: "cubic-bezier(.55, 0, 1, .45)" });
          const bounce = (ms, x, y, turn, ease) => self.later(() => self.walk === walk && thing.moveTo(x, y, 190, { turn, ease }), ms);
          bounce(800, left + 18, floor - 34, 4, "ease-out");
          bounce(990, left + 24, floor, -9, "ease-in");
          bounce(1180, left + 27, floor - 9, -6, "ease-out");
          bounce(1370, left + 29, floor, -7, "ease-in");
          move(walk, "worried", { x: below.x, y: below.y, ms: 300 }, 2200, fetch);
        };
        const fetch = () => {
          const near = spot(left + 29, floor - s.bird * 0.9);
          fly(walk, near, () =>
            stay(walk, { x: near.x, y: near.y }, between(7000, 16000), () =>
              putAway(walk, thing, { left: left + 29, top: floor }, () => cheer(walk))
            )
          );
        };
        tug(0);
      });
      return true;
    },
  };
};

// how high the fallen bars reach at x (a smaller number is higher)
const topOfHeap = (stood, rests, way, x) => {
  let top = stood[0].floor;
  stood.forEach((bar, i) => {
    const turned = (rests[i] * Math.PI) / 180;
    const along = { x: way * bar.height * Math.sin(turned), y: -bar.height * Math.cos(turned) };
    const front = { x: bar.pivot, y: bar.floor };
    const back = { x: bar.pivot - way * bar.width * Math.cos(turned), y: bar.floor - bar.width * Math.sin(turned) };
    const corners = [front, { x: front.x + along.x, y: front.y + along.y }, { x: back.x + along.x, y: back.y + along.y }, back];
    corners.forEach((from, k) => {
      const to = corners[(k + 1) % 4];
      if (from.x === to.x || (x - from.x) * (x - to.x) > 0) return;
      top = Math.min(top, from.y + ((x - from.x) / (to.x - from.x)) * (to.y - from.y));
    });
  });
  return top;
};
