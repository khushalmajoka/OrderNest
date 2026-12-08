// Everything the bird does by itself. Each routine is a chain of moves, every one
// started when the one before it is done. Starting anything else (or a person
// coming back) raises self.walk, which drops the rest of the chain.
//
// While someone is working it only does small things: looks in from an edge,
// thinks, stretches. Left alone it walks and flies about, and a little later it
// plays with the shop's name, logo and menu.
import { LINES, THOUGHTS, barCharts, dip, heading, headingWithRoom, homeTop, logo, logoPlaces, menuItems, nameLetter, nameWord, perches, seatOn, spot, takeBars, takeText, takeThing, textBox } from "./play";
import { edgePeeks, sidePeeks, sizes, somethingAt } from "./places";
import { isEmptyArea } from "./spot";

const WALK = 110; // pixels in a second
const RUN = 460; // past something in the way
const FLY = 0.36; // pixels in a millisecond
const STEP = 48;
const DRAG = 170; // pulling the nest along
const DRAG_HOME = 900; // ...when someone is back
const PEEK_STAYS = 5000;
const SAYS = 4500;

const ACTIVE = ["peek", "think", "peek", "potter"];
const IDLE = ["tour", "cross", "flit", "middle", "house", "hang", "peek", "turnBack"];
const GAMES = ["word", "pull", "tour", "logo", "cross", "letter", "house", "flit", "middle", "hang", "turnBack", "peek", "domino"];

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

  const STAYING = ["sit", "look", "dance", "think", "sit", "sleep", "peck", "stretch"];
  const LASTS = { sleep: 8000, think: SAYS };
  const WORDS = [...LINES, ...THOUGHTS];
  const stay = (walk, place, ms, then, i = Math.floor(chance() * STAYING.length)) => {
    if (self.walk !== walk) return;
    ui.say(null);
    if (ms <= 0) return then();
    const doingNow = STAYING[i % STAYING.length];
    const part = Math.min(ms, LASTS[doingNow] || 4000);
    if (doingNow === "think") say(WORDS[(self.turn + i) % WORDS.length], { x: place.x, y: place.y || 0 });
    move(walk, doingNow === "think" ? "look" : doingNow, { ...place, ms: 0 }, part, () => stay(walk, place, ms - part, then, i + 1));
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

  // along a curve, in many small steps, leaning into it: no corners
  const follow = (walk, place, total, then) => {
    const steps = Math.max(6, Math.round(total / 70));
    const ms = Math.round(total / steps);
    const next = (i) => {
      if (self.walk !== walk) return;
      if (i > steps) return then();
      const t = i / steps;
      // gentle off the mark and gentle to land
      const point = place(t * 0.4 + (0.6 * (1 - Math.cos(Math.PI * t))) / 2);
      const way = point.x - self.at;
      const tilt = Math.round(Math.sign(way) * 10 * Math.sin(Math.PI * t));
      move(walk, "fly", { x: Math.round(point.x), y: Math.round(point.y), ms, tilt, face: way < 0 ? "left" : "right" }, ms, () => next(i + 1));
    };
    next(1);
  };

  const onScreen = (x, y) => {
    const s = sizes();
    const at = spot(s.left + x, homeTop() + y);
    return { x: at.x, y: at.y };
  };

  // from here to there in one arc: up and over, down onto the place
  const fly = (walk, to, then) => {
    const from = { x: self.at, y: self.y };
    const dx = to.x - from.x;
    const far = Math.hypot(dx, to.y - from.y);
    const lift = Math.min(40 + far * 0.22, 170);
    // nearly straight up or down: swing out to one side
    const swing = Math.abs(dx) < 150 ? (self.turn % 2 ? 130 : -130) : 0;
    const high = Math.min(from.y, to.y) - lift;
    const one = onScreen(from.x + dx * 0.25 + swing, high);
    const two = onScreen(from.x + dx * 0.75 + swing, high + lift * 0.2);
    const bend = (key) => (u) => (1 - u) ** 3 * from[key] + 3 * (1 - u) ** 2 * u * one[key] + 3 * (1 - u) * u ** 2 * two[key] + u ** 3 * to[key];
    const x = bend("x");
    const y = bend("y");
    follow(walk, (u) => ({ x: x(u), y: y(u) }), Math.max(600, (far + lift) / FLY), then);
  };

  // one flowing line through several places
  const soar = (walk, points, then) => {
    const at = (i) => points[Math.min(Math.max(i, 0), points.length - 1)];
    const place = (u) => {
      const i = Math.min(Math.floor(u * (points.length - 1)), points.length - 2);
      const t = u * (points.length - 1) - i;
      const through = (key) => {
        const [a, b, c, d] = [at(i - 1)[key], at(i)[key], at(i + 1)[key], at(i + 2)[key]];
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      };
      return onScreen(through("x"), through("y"));
    };
    const length = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
    follow(walk, place, length / FLY, then);
  };
  const flyHome = (walk) => fly(walk, { x: 0, y: 0 }, home);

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
      ui.mood(["stretch", "look", "dance", "peck", "party"][turn % 5]);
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
        stay(walk, { x }, between(38000, 55000), () => move(walk, "stretch", { x, ms: 0 }, 1800, () => walkTo(walk, 0, home)), turn)
      );
      return true;
    },

    // flies about for the joy of it, without landing: one wide loop
    flit(turn) {
      const walk = begin("flit");
      // an oval round the screen: up its left side, over the top, back underneath
      const wide = 0.3 - (turn % 3) * 0.03;
      const tall = 0.22 - (turn % 2) * 0.03;
      const round = [180, 225, 270, 315, 360, 405, 450].map((deg) => {
        const angle = (deg * Math.PI) / 180;
        return spot(window.innerWidth * (0.48 + wide * Math.cos(angle)), window.innerHeight * (0.44 + tall * Math.sin(angle)));
      });
      const loop = [{ x: 0, y: 0 }, ...round, { x: 0, y: 0 }];
      soar(walk, loop, home);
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
        fly(walk, seat, () => {
          self.wobble = dip(thing);
          stay(walk, { x: seat.x, y: seat.y }, between(14000, 32000), () => visit(i + 1));
        });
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
      fly(walk, at, () => move(walk, "sit", { x: at.x, y: at.y, ms: 400, tilt: 180 }, between(8000, 18000), () => flyHome(walk)));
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
        fly(walk, seat, () => stay(walk, { x: seat.x, y: seat.y }, between(10000, 30000), () => fly(walk, { x, y: 0 }, nap)));
      };
      drag(walk, 0, x, DRAG, () => stay(walk, inNest, between(15000, 45000), outing));
      return true;
    },

    // ---- games with the shop's things ----
    // takes the last word of the shop's name and puts it after the page's heading
    word() {
      const part = nameWord();
      return borrow("word", part, takeText, part && afterWords(headingWithRoom(part.box.width * 1.4, self.root()), 8));
    },
    letter(turn) {
      return borrow("letter", nameLetter(turn), takeText, afterWords(heading(), 2));
    },
    // the logo goes somewhere that makes sense: beside a heading, beside a name in
    // the menu, or in place of the person's own picture
    logo() {
      const taken = logo();
      const places = taken ? logoPlaces(taken.getBoundingClientRect(), self.root()) : [];
      if (!places.length) return false;
      return borrow("logo", taken, takeThing, () => places[Math.floor(chance() * places.length)]);
    },

    // nudges the first bar of a chart: they all go over, one after another
    domino(turn) {
      const charts = barCharts(self.root());
      if (!charts.length) return false;
      const bars = charts[turn % charts.length];
      const walk = begin("domino");
      const s = sizes();
      const first = bars[0].getBoundingClientRect();
      const behind = spot(first.left - s.bird * 0.86, Math.min(first.top + first.height * 0.3, first.bottom - s.bird) - s.bird * 0.1);
      fly(walk, behind, () => {
        const stood = takeBars(self.stage, bars);
        const later = (ms, what) => self.later(() => self.walk === walk && what(), ms);
        // how long after the one before each starts to go
        let after = 250;
        const times = stood.map((bar, i) => {
          if (i) after += Math.min(70 + (bar.left - stood[i - 1].left) * 3, 260);
          return after;
        });
        stood.forEach((bar, i) => {
          const behindEnd = stood.length - 1 - i;
          const reaches = !behindEnd || stood[i + 1].left - bar.left < bar.height;
          // each rests on the one that went before it; the last lies flat
          later(times[i], () => bar.tip(reaches ? Math.max(90 - behindEnd * 6, 64) : 90, 380, "cubic-bezier(.55, 0, 1, .5)"));
        });
        move(walk, "dragright", { x: behind.x + 14, y: behind.y, ms: 250 }, after + 700, () => {
          const above = spot(first.left, first.top - s.bird);
          fly(walk, above, () =>
            stay(walk, { x: above.x, y: above.y }, between(8000, 18000), () => {
              // stands them up again, from the far end
              stood.forEach((bar, i) => later((stood.length - 1 - i) * 110, () => bar.tip(0, 320, "ease-out")));
              move(walk, "pull", { x: above.x, y: above.y, ms: 0 }, stood.length * 110 + 600, () => {
                self.putBack();
                move(walk, "party", { x: above.x, y: above.y, ms: 0 }, 1500, () => flyHome(walk));
              });
            }, 0)
          );
        });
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
    thing.moveTo(to.left, to.top, ms, { scale: to.scale });
    move(walk, "fly", { x: at.x, y: at.y, ms, ease: "ease-in-out" }, ms, then);
  };

  // right after the words of something, written like them
  function afterWords(destination, gap) {
    if (!destination) return null;
    return (thing) => {
      const words = textBox(destination);
      const look = window.getComputedStyle(destination);
      return {
        left: Math.min(words.right + gap, window.innerWidth - thing.width * 1.4 - 8),
        top: words.top + (words.height - thing.height) / 2,
        look: { fontSize: look.fontSize, fontWeight: look.fontWeight, color: look.color },
      };
    };
  }

  // takes something, puts it somewhere funny, admires it, and brings it back
  function borrow(name, taken, take, placeFor) {
    if (!taken || !placeFor) return false;
    const walk = begin(name);
    const box = taken.box || taken.getBoundingClientRect();
    const pickUp = under({ width: box.width, height: box.height }, box);
    fly(walk, pickUp, () => {
      const thing = take(self.stage, taken);
      move(walk, "peck", { x: pickUp.x, y: pickUp.y, ms: 0 }, 900, () => {
        const to = placeFor(thing);
        if (to.look) Object.assign(thing.node.style, to.look);
        carry(walk, thing, to, 1900, () => {
          // what was there makes way
          to.instead?.setAttribute("data-helper-away", "");
          const s = sizes();
          const side = to.below ? spot(to.left + (thing.width - s.bird) / 2, to.top + thing.height + 2) : spot(to.left + thing.width + 12, to.top + thing.height - s.bird * 0.75);
          move(walk, "dance", { x: side.x, y: side.y, ms: 500 }, between(5000, 12000), () => {
            const again = under(thing, to);
            move(walk, "peck", { x: again.x, y: again.y, ms: 500 }, 800, () => {
              to.instead?.removeAttribute("data-helper-away");
              if (to.look) Object.assign(thing.node.style, { fontSize: "", fontWeight: "", color: "" });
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
