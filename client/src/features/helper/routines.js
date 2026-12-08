// Everything the bird does by itself. Each routine is a chain of moves, every one
// started when the one before it is done. Starting anything else (or a person
// coming back) raises self.walk, which drops the rest of the chain.
//
// While someone is working it only does small things: looks in from an edge,
// thinks, stretches. Left alone it walks and flies about, and a little later it
// plays with the shop's name, logo and menu.
import { LINES, THOUGHTS, dip, heading, headingWithRoom, homeTop, logo, menuItems, nameLetter, nameWord, perches, seatOn, spot, takeText, takeThing, textBox } from "./play";
import { edgePeeks, sidePeeks, sizes, somethingAt } from "./places";
import { isEmptyArea } from "./spot";

const WALK = 110; // pixels in a second
const RUN = 460; // past something in the way
const FLY = 0.42; // pixels in a millisecond
const STEP = 48;
const DRAG = 170; // pulling the nest along
const DRAG_HOME = 900; // ...when someone is back
const PEEK_STAYS = 5000;
const SAYS = 4500;

const ACTIVE = ["peek", "think", "peek", "potter"];
const IDLE = ["tour", "cross", "flit", "middle", "house", "hang", "peek", "turnBack"];
const GAMES = ["word", "pull", "tour", "logo", "cross", "letter", "house", "flit", "middle", "hang", "turnBack", "peek"];

// 0 to 1, so that no two stays are the same length
const chance = () => (window.crypto?.getRandomValues ? window.crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 : (Date.now() % 997) / 997);
const between = (least, most) => Math.round(least + chance() * (most - least));

export const makeRoutines = (self, ui) => {
  const move = (walk, face, place, wait, then) => {
    if (self.walk !== walk) return;
    self.at = place.x;
    self.y = place.y || 0;
    ui.mood(face);
    ui.stroll({ y: 0, tilt: 0, face: "", ...place });
    self.later(() => self.walk === walk && then(), wait);
  };

  const STAYING = ["sit", "look", "sit", "peck", "sit", "stretch"];
  const stay = (walk, place, ms, then, i = 0) => {
    if (ms <= 0) return then();
    const part = Math.min(ms, 4000);
    move(walk, STAYING[i % STAYING.length], { ...place, ms: 0 }, part, () => stay(walk, place, ms - part, then, i + 1));
  };

  // the nest is dragged along the floor: the bird steps out, pulls it by the rim,
  // goes round and pushes it the last bit into the corner, then climbs in
  const drag = (walk, from, to, speed, then) => {
    const way = Math.sign(to - from);
    const gap = Math.round(sizes().bird * 0.8) * way;
    const time = (far) => Math.max(120, Math.round((Math.abs(far) / speed) * 1000));
    const facing = (d) => (d > 0 ? "right" : "left");
    const nest = (x, ms) => ui.nest({ x, ms });
    const step = (mood, x, face, then2) => {
      const ms = time(x - self.at);
      move(walk, mood, { x, ms, face, run: speed > DRAG }, ms, then2);
      return ms;
    };
    nest(from, 0);
    step("walk", from + gap, facing(way), () => {
      nest(to - gap, step(way > 0 ? "dragleft" : "dragright", to, facing(-way), () =>
        step("walk", to - 2 * gap, facing(-way), () => {
          nest(to, step(way > 0 ? "dragright" : "dragleft", to - gap, facing(way), () => step("walk", to, facing(way), then)));
        })
      ));
    });
  };

  // someone is back while the nest is away: back to it, and drag it home, fast
  self.bringNest = () => {
    self.homing = true;
    const walk = ++self.walk;
    self.peek = null;
    self.putBack();
    const s = sizes();
    const nestAt = Math.max(Math.round((self.nestEl?.getBoundingClientRect().left || 8) - 8), 0);
    const box = self.bird?.getBoundingClientRect();
    self.at = Math.round((box?.left || s.left) - s.left);
    self.y = Math.round((box?.top || homeTop()) - homeTop());
    ui.nest({ x: nestAt, ms: 0 });
    const home2 = () => {
      const then = self.afterHome;
      self.afterHome = null;
      home();
      then?.();
    };
    const away = Math.hypot(self.at - nestAt, self.y);
    const ms = away > 12 ? Math.min(800, Math.round(away / 1.2)) : 0;
    move(walk, ms ? "fly" : "walk", { x: nestAt, ms }, ms, () => (nestAt > 20 ? drag(walk, nestAt, 0, DRAG_HOME, home2) : home2()));
  };

  const begin = (name) => {
    self.tidy();
    self.walking = true;
    self.at = 0;
    self.y = 0;
    ui.doing(name);
    return ++self.walk;
  };

  const home = () => {
    ui.mood("happy");
    self.lastStroll = Date.now();
    self.endStroll();
  };

  // a bubble beside a place on the screen
  const say = (text, place) => {
    const s = sizes();
    const left = s.left + place.x;
    const top = homeTop() + place.y;
    ui.say({ text, left: Math.min(Math.max(left - 40, 8), window.innerWidth - 220), top: top > 70 ? top - 54 : top + s.bird + 4 });
  };

  // step by step to x: strolling where the floor is clear, running past things
  const walkTo = (walk, x, then) => {
    if (self.walk !== walk) return;
    const left = x - self.at;
    if (!left) return then();
    const next = Math.abs(left) <= STEP ? x : self.at + Math.sign(left) * STEP;
    const run = somethingAt(next, self.root()) || somethingAt(self.at, self.root());
    const ms = Math.round((Math.abs(next - self.at) / (run ? RUN : WALK)) * 1000);
    move(walk, "walk", { x: next, ms, run, face: left > 0 ? "right" : "left" }, ms, () => walkTo(walk, x, then));
  };

  // on the wing, never in a straight line: up and about, then down to the place
  const flutter = (walk, to, then, swings = 2) => {
    const s = sizes();
    const from = { x: self.at, y: self.y };
    const points = [];
    for (let i = 1; i <= swings; i += 1) {
      const share = i / (swings + 1);
      const sway = ((self.turn * 67 + i * 131) % 260) - 130;
      const lift = 60 + ((self.turn * 41 + i * 89) % 120);
      points.push(spot(s.left + from.x + (to.x - from.x) * share + sway, homeTop() + from.y + (to.y - from.y) * share - lift * (i % 2 ? 1 : -0.4)));
    }
    points.push(to);
    const next = (i) => {
      if (self.walk !== walk) return;
      if (i === points.length) return then();
      const point = points[i];
      const way = point.x - self.at;
      const ms = Math.max(420, Math.round(Math.hypot(way, point.y - self.y) / FLY));
      const last = i === points.length - 1;
      move(walk, "fly", { x: point.x, y: point.y, ms, tilt: last ? 0 : Math.sign(way) * 12, face: way > 0 ? "right" : "left", ease: last ? "ease-out" : "linear" }, ms, () => next(i + 1));
    };
    next(0);
  };
  const flyHome = (walk) => flutter(walk, { x: 0, y: 0 }, home, 1);

  // ---- looking in from an edge ----
  // side, top or bottom, side...; with a little spare room, as the drawing leans
  const peekSpots = () => {
    const edges = edgePeeks();
    const all = sidePeeks().flatMap((side, i) => [side, edges[i]]);
    return all.filter(({ area }) => isEmptyArea({ left: area.left, top: Math.max(area.top - 8, 0), width: area.width, height: area.height + 8 }, self.root()));
  };

  self.peekFrom = (at) => {
    const walk = begin("peek");
    const away = -(sizes().left + sizes().bird + 24);
    const awayY = at.awayY ?? at.y;
    const leave = () => {
      self.peek = null;
      move(walk, "happy", { x: at.away, y: awayY, ms: 700, tilt: at.tilt }, 760, () =>
        move(walk, "walk", { x: away, ms: 0 }, 60, () => move(walk, "walk", { x: 0, ms: 800, face: "right" }, 800, home))
      );
    };
    move(walk, "walk", { x: away, ms: 700, face: "left" }, 760, () =>
      // out of sight, so it can change sides
      move(walk, "happy", { x: at.away, y: awayY, ms: 0, tilt: at.tilt }, 400, () => {
        self.peek = { area: at.area, leave: () => self.walk === walk && self.peek && leave() };
        move(walk, "happy", { x: at.x, y: at.y, ms: 900, tilt: at.tilt, peeking: true }, PEEK_STAYS, () => self.peek && leave());
      })
    );
  };

  const routines = {
    peek() {
      const spots = peekSpots();
      if (!spots.length) return false;
      // a different edge each time
      self.peekFrom(spots[self.peeks++ % spots.length]);
      return true;
    },

    // sits at home with a thought, which soon goes away
    think(turn) {
      const s = sizes();
      const bubble = { left: 8, top: homeTop() - 62, width: 210, height: 56 };
      if (!self.inNest() || !isEmptyArea(bubble, self.root())) return false;
      self.lastStroll = Date.now();
      ui.mood("look");
      ui.say({ text: THOUGHTS[turn % THOUGHTS.length], left: s.left - 10, top: homeTop() - 54 });
      self.moodAfter(SAYS, () => {
        ui.say(null);
        ui.mood("happy");
      });
      return true;
    },

    potter(turn) {
      self.lastStroll = Date.now();
      ui.mood(["stretch", "look", "peck", "party"][turn % 4]);
      self.moodAfter(2400, () => ui.mood("happy"));
      return true;
    },

    // out of the nest, along the floor, off the other side, a look back, and home
    cross() {
      const walk = begin("cross");
      const s = sizes();
      const out = window.innerWidth - s.left + 12;
      const back = () => walkTo(walk, 0, home);
      walkTo(walk, out, () =>
        self.later(() => {
          if (self.walk !== walk) return;
          const look = out - s.bird * 0.7;
          if (somethingAt(look, self.root())) return back();
          move(walk, "happy", { x: look, ms: 900, tilt: -28 }, 3200, back);
        }, 3500)
      );
      return true;
    },

    // sets off, stops half way, thinks better of it
    turnBack(turn) {
      const walk = begin("turnBack");
      const far = Math.round(window.innerWidth * (turn % 2 ? 0.55 : 0.32));
      walkTo(walk, far, () => move(walk, "look", { x: far, ms: 0 }, between(3000, 7000), () => walkTo(walk, 0, home)));
      return true;
    },

    // walks to the middle, sits down, says hello, dozes
    middle(turn) {
      const walk = begin("middle");
      const s = sizes();
      const x = Math.round(window.innerWidth / 2 - s.bird / 2 - s.left);
      walkTo(walk, x, () =>
        stay(walk, { x }, between(3000, 8000), () => {
          say(LINES[turn % LINES.length], { x, y: 0 });
          move(walk, "sit", { x, ms: 0 }, SAYS, () => {
            ui.say(null);
            stay(walk, { x }, between(5000, 15000), () =>
              move(walk, "sleep", { x, ms: 0 }, between(6000, 18000), () => move(walk, "stretch", { x, ms: 0 }, 1800, () => walkTo(walk, 0, home)))
            );
          });
        })
      );
      return true;
    },

    // flies about for the joy of it, without landing
    flit(turn) {
      const walk = begin("flit");
      const far = spot(window.innerWidth * (0.55 + (turn % 4) * 0.1), window.innerHeight * (0.2 + (turn % 3) * 0.15));
      flutter(walk, far, () => flutter(walk, spot(window.innerWidth * 0.25, window.innerHeight * 0.3), () => flyHome(walk), 2), 3);
      return true;
    },

    // sits on one thing, in its own time moves to another, and so on
    tour(turn) {
      const things = perches(self.root());
      if (!things.length) return false;
      const walk = begin("tour");
      const visits = Math.min(between(2, 3), things.length);
      const visit = (i) => {
        if (self.walk !== walk) return;
        self.wobble?.cancel();
        ui.say(null);
        if (i === visits) return flyHome(walk);
        const thing = things[(turn * 5 + i * 7 + 2) % things.length];
        const seat = seatOn(thing, [0.8, 0.5, 0.2][(turn + i) % 3]);
        flutter(
          walk,
          seat,
          () => {
            self.wobble = dip(thing);
            if (i === 1) {
              say(LINES[turn % LINES.length], seat);
              self.later(() => self.walk === walk && ui.say(null), SAYS);
            }
            stay(walk, { x: seat.x, y: seat.y }, between(10000, 28000), () => visit(i + 1));
          },
          i ? 1 : 2
        );
      };
      visit(0);
      return true;
    },

    // hangs upside down under a name in the menu
    hang(turn) {
      const items = menuItems();
      if (!items.length) return false;
      const walk = begin("hang");
      const box = items[turn % items.length].getBoundingClientRect();
      const at = spot(box.left + box.width / 2 - sizes().bird / 2, box.bottom - sizes().bird * 0.1);
      flutter(walk, at, () => move(walk, "sit", { x: at.x, y: at.y, ms: 400, tilt: 180 }, between(8000, 18000), () => flyHome(walk)));
      return true;
    },

    // drags the nest to the other corner and lives there for a good while
    house(turn) {
      const walk = begin("house");
      const x = window.innerWidth - sizes().nest - 16;
      const inNest = { x, nested: true };
      const goBack = () => drag(walk, x, 0, DRAG, home);
      const nap = () => move(walk, "sleep", { ...inNest, ms: 0 }, between(10000, 40000), () => stay(walk, inNest, between(3000, 8000), goBack));
      const outing = () => {
        const things = perches(self.root());
        if (!things.length) return nap();
        const seat = seatOn(things[(turn * 3 + 1) % things.length], 0.5);
        flutter(walk, seat, () => stay(walk, { x: seat.x, y: seat.y }, between(10000, 30000), () => flutter(walk, { x, y: 0 }, nap, 1)));
      };
      drag(walk, 0, x, DRAG, () => stay(walk, inNest, between(15000, 45000), outing));
      return true;
    },

    // ---- games with the shop's things ----
    // takes the last word of the shop's name and puts it after the page's heading
    word() {
      const part = nameWord();
      return borrow("word", part, part && headingWithRoom(part.box.width * 1.4, self.root()), takeText);
    },
    letter(turn) {
      return borrow("letter", nameLetter(turn), heading(), takeText, 2);
    },
    logo() {
      return borrow("logo", logo(), headingWithRoom(52, self.root()), takeThing);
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
      flutter(walk, below, () => {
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
          flutter(walk, near, () =>
            stay(walk, { x: near.x, y: near.y }, between(7000, 16000), () =>
              move(walk, "peck", { x: near.x, y: near.y, ms: 0 }, 900, () =>
                carry(walk, thing, thing.home, 2000, () => {
                  self.putBack();
                  move(walk, "party", { x: self.at, y: self.y, ms: 0 }, 1600, () => flyHome(walk));
                })
              )
            )
          );
        };
        tug(0);
      });
      return true;
    },
  };

  // where the bird is when it holds something on its head
  const under = (thing, place) => spot(place.left + thing.width / 2 - sizes().bird / 2, place.top + thing.height - sizes().bird * 0.2);

  const carry = (walk, thing, to, ms, then) => {
    const at = under(thing, to);
    thing.moveTo(to.left, to.top, ms);
    move(walk, "fly", { x: at.x, y: at.y, ms, ease: "ease-in-out" }, ms, then);
  };

  // takes something, puts it somewhere funny, admires it, and brings it back
  function borrow(name, taken, destination, take, gap = 8) {
    if (!taken || !destination) return false;
    const walk = begin(name);
    const box = taken.box || taken.getBoundingClientRect();
    const pickUp = under({ width: box.width, height: box.height }, box);
    flutter(walk, pickUp, () => {
      const thing = take(self.stage, taken);
      const words = textBox(destination);
      move(walk, "peck", { x: pickUp.x, y: pickUp.y, ms: 0 }, 900, () => {
        const to = { left: Math.min(words.right + gap, window.innerWidth - thing.width * 1.4 - 8), top: words.top + (words.height - thing.height) / 2 };
        // written like the words it joins
        if (take === takeText) {
          const look = window.getComputedStyle(destination);
          Object.assign(thing.node.style, { fontSize: look.fontSize, fontWeight: look.fontWeight, color: look.color });
        }
        carry(walk, thing, to, 1900, () => {
          const side = spot(to.left + thing.width + 12, to.top + thing.height - sizes().bird * 0.75);
          move(walk, "party", { x: side.x, y: side.y, ms: 500 }, between(5000, 12000), () => {
            const again = under(thing, to);
            move(walk, "peck", { x: again.x, y: again.y, ms: 500 }, 800, () => {
              Object.assign(thing.node.style, { fontSize: "", fontWeight: "", color: "" });
              carry(walk, thing, thing.home, 1900, () => {
                self.putBack();
                move(walk, "happy", { x: self.at, y: self.y, ms: 0 }, 700, () => flyHome(walk));
              });
            });
          });
        });
      });
    });
    return true;
  }

  // one of the list each time, in a mixed order, all of them before any repeats
  const next = (list) => {
    if (!self.bag.get(list)?.length) self.bag.set(list, [...list]);
    const left = self.bag.get(list);
    return left.splice(Math.floor(Date.now() / 700) % left.length, 1)[0];
  };

  // What to do now. level 0: someone is around, 1: left alone a while, 2: longer
  self.antic = (level = 0) => {
    const turn = self.turn++;
    if (level === 0) {
      const name = ACTIVE[turn % ACTIVE.length];
      return routines[name](turn) || routines.potter(turn);
    }
    self.playing = true;
    // the rest after this one
    self.pause = between(8000, 22000);
    const name = next(level === 2 ? GAMES : IDLE);
    // not on this screen: something else that is
    return routines[name](turn) || routines.tour(turn) || routines.flit(turn);
  };
};
