// The helper bird on the shop's screens. It sits in its nest in the bottom left
// corner, and when nothing is going on it walks across the screen or peeks in
// from a side. When a box is filled wrongly it flies beside it and points. Every
// change of place is a movement you can see. Left alone for some minutes, it
// plays about the screen; the moment someone is back it puts everything right and
// goes home. While someone is there it must never be in the way:
//  - it walks only where the floor of the screen is mostly clear, runs past
//    anything it meets, and taps go straight through it (a tap on its nest calls
//    it back);
//  - when there is something to read or press in its corner it only peeks in from
//    the edge of the screen, and hides if even that would cover something;
//  - it stands only where there is nothing, else it speaks from inside the form.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import AskPanel from "./AskPanel";
import { findOnScreen } from "./answers";
import BirdArt, { Nest } from "./BirdArt";
import { HELPERS, getCalm } from "./choice";
import { LINES, dip, hideLetter, perches, pickLetter, seatOn, showLetter } from "./play";
import { ASK_EVENT, CHEER_EVENT, TIP_EVENT } from "./signals";
import { floorBusy, homeArea, isNarrow, peekArea, sidePeeks, sizes, somethingAt } from "./places";
import { fieldProblem, findPerch, isEmptyArea } from "./spot";

// how long nobody has done anything, and what the bird makes of it
const PLAY_AFTER = 120000; // goes wandering
const MORE_AFTER = 300000; // plays with things, says hello
const SLEEP_AFTER = 1200000; // tired out
const STROLL_EVERY = 45000;
const WANDER_EVERY = 20000;
const FROLIC_EVERY = 12000;
const CROSS_EVERY = 180000; // with someone there, a walk across is rare
const HOME_PLAY = ["stretch", "look", "peck"];
const FIRST_STROLL = 12000;
const WALK = 110; // pixels in a second
const RUN = 460; // past something in the way
const STEP = 48;
const BUSY = 0.35; // more of the floor taken than this: no walk
const PEEK_STAYS = 5000;
const HURRY = 380;
const CALLED = 600;
const TIP_STAYS = 15000;
const FLIGHT = 900;

const calm = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
const typingNow = () => Boolean(document.activeElement?.matches("input, textarea, select"));

// a new empty line under the box, to speak from when there is no free space
const roomUnder = (target) => {
  let anchor = target.closest("label") || target;
  while (anchor.parentElement && !anchor.parentElement.matches("form, body")) {
    const style = window.getComputedStyle(anchor.parentElement);
    const sideBySide = style.display === "grid" || (style.display === "flex" && style.flexDirection !== "column");
    if (!sideBySide) break;
    anchor = anchor.parentElement;
  }
  const host = document.createElement("div");
  anchor.after(host);
  return host;
};

const perchFor = (target, ignore) => {
  const field = target.getBoundingClientRect();
  const around = target.closest('[role="dialog"]')?.getBoundingClientRect() || field;
  const view = { width: window.innerWidth, height: window.innerHeight };
  return findPerch(field, around, view, sizes().bird, (area) => isEmptyArea(area, ignore));
};

const Helper = ({ kind }) => {
  const name = HELPERS.find((h) => h.id === kind)?.label || "Chiku";
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mood, setMood] = useState("happy");
  const [tip, setTip] = useState(null); // { target, message, perch, host }
  const [arrived, setArrived] = useState(false);
  const [menu, setMenu] = useState(false);
  const [notFound, setNotFound] = useState(null); // a "Show me" that led nowhere
  const [stroll, setStroll] = useState(null); // { x, y, ms, tilt, face, run, peeking } while out
  const [chatter, setChatter] = useState(null); // { text, left, top } said while playing
  const [letter, setLetter] = useState(null); // a borrowed letter of the shop's name
  const [corner, setCorner] = useState("hidden"); // "nest", "peek" or "hidden"

  const root = useRef(null);
  const brain = useRef(null);

  // Everything that happens by itself lives here, so the listeners below are
  // attached once and always see the newest state.
  if (!brain.current) {
    const timers = new Set();
    const dismissed = new WeakSet();
    const self = { tip: null, lastActive: Date.now(), lastStroll: Date.now() - STROLL_EVERY + FIRST_STROLL, walk: 0, walking: false, turn: 0, at: 0, peek: null, takenAt: 0, timers, playing: false, crossedAt: Date.now(), wobble: null };

    self.later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    // "feel like this a bit later": only the newest such plan counts, so an old
    // one can never cut short what the bird is doing now
    self.cancelMood = () => clearTimeout(self.moodTimer);
    self.moodAfter = (ms, change) => {
      self.cancelMood();
      self.moodTimer = setTimeout(() => {
        if (!self.tip && !self.walking) change();
      }, ms);
    };

    self.closeTip = ({ happy = false } = {}) => {
      const open = self.tip;
      if (!open) return;
      self.tip = null;
      open.target.removeAttribute("data-helper-point");
      open.host?.remove();
      setTip(null);
      setArrived(false);
      const landed = () => {
        setMood(happy ? "party" : "happy");
        if (happy) self.moodAfter(1400, () => setMood("happy"));
      };
      self.cancelMood();
      // flying home, if it had flown out
      if (!open.perch) return landed();
      setMood("fly");
      self.moodAfter(calm() ? 0 : FLIGHT, landed);
    };

    // force: the person tried to save, so say it again even if they closed it before
    self.openTip = (target, message, { force = false, mood: face = "worried" } = {}) => {
      if (!message || !target?.isConnected || target.closest("[hidden]")) return;
      if (!force && dismissed.has(target)) return;
      if (self.tip?.target === target && self.tip.message === message) return;
      self.closeTip();

      const box = target.getBoundingClientRect();
      if (box.bottom < 0 || box.top > window.innerHeight) target.scrollIntoView?.({ block: "center" });
      const perch = perchFor(target, root.current);
      const open = { target, message, perch, face, host: perch ? null : roomUnder(target) };
      self.tip = open;
      target.setAttribute("data-helper-point", "");
      open.host?.scrollIntoView?.({ block: "nearest" });

      setMenu(false);
      self.endStroll();
      self.cancelMood();
      setTip(open);
      setArrived(!perch);
      setMood(perch ? "fly" : face);
      if (perch) {
        self.later(() => {
          if (self.tip?.target !== target) return;
          setArrived(true);
          setMood(face);
        }, calm() ? 0 : FLIGHT);
      }
      self.later(() => {
        if (self.tip === open && document.activeElement !== target) self.closeTip();
      }, TIP_STAYS);
    };

    self.dismiss = () => {
      if (self.tip) dismissed.add(self.tip.target);
      self.closeTip();
    };
    // "Show me": wait for the screen to be there, then point
    self.show = (question, tries = 0) => {
      // only on the screen it talks about, never on the one being left
      const there = self.path === question.show.path.split("?")[0];
      const el = there ? findOnScreen(question.show, root.current) : null;
      if (el) return self.openTip(el, question.show.say || "Here it is.", { force: true, mood: "happy" });
      if (tries < 40) return self.later(() => self.show(question, tries + 1), 200);
      setNotFound(question);
      setMenu(true);
    };

    // Being out: a list of moves, each started when the one before it is done.
    // Starting anything else raises self.walk, which drops the rest.
    // everything borrowed goes straight back
    self.tidy = () => {
      self.wobble?.cancel();
      self.wobble = null;
      showLetter();
      setLetter(null);
      setChatter(null);
    };
    self.endStroll = () => {
      self.tidy();
      self.playing = false;
      self.walk += 1;
      self.walking = false;
      self.peek = null;
      self.at = 0;
      setStroll(null);
    };
    const move = (walk, face, place, wait, then) => {
      if (self.walk !== walk) return;
      self.at = place.x;
      setMood(face);
      setStroll({ y: 0, tilt: 0, face: "", ...place });
      self.later(() => self.walk === walk && then(), wait);
    };
    // step by step to x: strolling where the floor is clear, running past things
    const walkTo = (walk, x, then) => {
      if (self.walk !== walk) return;
      const left = x - self.at;
      if (!left) return then();
      const next = Math.abs(left) <= STEP ? x : self.at + Math.sign(left) * STEP;
      const run = somethingAt(next, root.current) || somethingAt(self.at, root.current);
      const ms = Math.round((Math.abs(next - self.at) / (run ? RUN : WALK)) * 1000);
      move(walk, "walk", { x: next, ms, run, face: left > 0 ? "right" : "left" }, ms, () => walkTo(walk, x, then));
    };
    const home = () => {
      setMood("happy");
      self.lastStroll = Date.now();
      self.endStroll();
    };
    // out of the nest, along the floor, off the other side, a look back, and home
    self.crossScreen = () => {
      const walk = ++self.walk;
      const s = sizes();
      const out = window.innerWidth - s.left + 12;
      const back = () => walkTo(walk, 0, home);
      self.walking = true;
      self.at = 0;
      self.crossedAt = Date.now();
      walkTo(walk, out, () =>
        self.later(() => {
          if (self.walk !== walk) return;
          const look = out - s.bird * 0.7;
          if (somethingAt(look, root.current)) return back();
          move(walk, "happy", { x: look, ms: 900, tilt: -28 }, 3200, back);
        }, 3500)
      );
    };
    // slip out past the left edge, look in from somewhere else, and come back
    self.peekFrom = (spot) => {
      const walk = ++self.walk;
      const left = -(sizes().left + sizes().bird + 24);
      self.walking = true;
      const leave = () => {
        self.peek = null;
        move(walk, "happy", { x: spot.away, y: spot.y, ms: 700, tilt: spot.tilt }, 760, () =>
          move(walk, "walk", { x: left, ms: 0 }, 60, () => move(walk, "walk", { x: 0, ms: 800, face: "right" }, 800, home))
        );
      };
      move(walk, "walk", { x: left, ms: 700, face: "left" }, 760, () =>
        // out of sight, so it can change sides
        move(walk, "happy", { x: spot.away, y: spot.y, ms: 0, tilt: spot.tilt }, 400, () => {
          self.peek = { area: spot.area, leave: () => self.walk === walk && self.peek && leave() };
          move(walk, "happy", { x: spot.x, y: spot.y, ms: 900, tilt: spot.tilt, peeking: true }, PEEK_STAYS, () => self.peek && leave());
        })
      );
    };
    // fly somewhere and sit there
    const flyTo = (walk, place, then) => move(walk, "fly", { x: place.x, y: place.y, ms: FLIGHT }, FLIGHT, then);
    const flyHome = (walk) => move(walk, "fly", { x: 0, y: 0, ms: FLIGHT }, FLIGHT, home);
    // sit on something, make it dip, sometimes say a word
    self.visit = (things, turn, say) => {
      const walk = ++self.walk;
      const thing = things[(turn * 5 + 2) % things.length];
      const seat = seatOn(thing, [0.8, 0.5, 0.2][turn % 3]);
      self.walking = true;
      flyTo(walk, seat, () => {
        self.wobble = dip(thing);
        if (say) {
          const left = Math.min(Math.max(seat.left - 60, 8), window.innerWidth - 220);
          setChatter({ text: LINES[turn % LINES.length], left, top: seat.top > 90 ? seat.top - 58 : seat.top + sizes().bird + 4 });
        }
        move(walk, HOME_PLAY[turn % HOME_PLAY.length], { x: seat.x, y: seat.y, ms: 0 }, 4500, () => {
          self.tidy();
          flyHome(walk);
        });
      });
    };
    // borrow a letter of the shop's name, carry it about, and put it back
    self.borrow = (found) => {
      const walk = ++self.walk;
      const s = sizes();
      const homeTop = window.innerHeight - s.bottom - s.bird;
      const at = (dx, dy) => ({ x: Math.round(found.left + dx - s.bird * 0.45 - s.left), y: Math.round(found.top + dy + 6 - homeTop) });
      const carry = (dx, dy, wait, then) => {
        setLetter({ ...found, dx, dy });
        move(walk, "fly", { ...at(dx, dy), ms: 1200 }, wait, then);
      };
      self.walking = true;
      flyTo(walk, at(0, 0), () => {
        hideLetter(found.range);
        setLetter({ ...found, dx: 0, dy: 0 });
        move(walk, "peck", { ...at(0, 0), ms: 0 }, 900, () =>
          carry(Math.min(160, window.innerWidth - found.left - s.bird), 90, 2600, () =>
            carry(0, 0, 1300, () => {
              self.tidy();
              move(walk, "party", { ...at(0, 0), ms: 0 }, 1200, () => flyHome(walk));
            })
          )
        );
      });
    };
    // a little something without leaving home
    const potter = (turn) => {
      const face = HOME_PLAY[turn % HOME_PLAY.length];
      self.lastStroll = Date.now();
      setMood(face);
      self.moodAfter(2400, () => setMood("happy"));
    };
    // What to do now. level 0: someone is around, 1: left alone a while, 2: longer
    self.antic = (level = 0) => {
      const turn = self.turn++;
      const spots = sidePeeks().filter((spot) => isEmptyArea(spot.area, root.current));
      const peek = () => self.peekFrom(spots[Math.floor(turn / 2) % spots.length]);
      const clear = () => floorBusy(root.current) <= BUSY;
      if (level === 0) {
        if (Date.now() - self.crossedAt > CROSS_EVERY && clear()) return self.crossScreen();
        if (turn % 2 && spots.length) return peek();
        return potter(Math.floor(turn / 2));
      }
      self.playing = true;
      const things = perches(root.current);
      const choice = (level === 2 ? ["letters", "say", "sit", "cross", "say", "peek"] : ["sit", "peek", "cross", "sit"])[turn % (level === 2 ? 6 : 4)];
      const found = choice === "letters" ? pickLetter(turn) : null;
      if (found) return self.borrow(found);
      if (choice === "peek" && spots.length) return peek();
      if (choice === "cross" && clear()) return self.crossScreen();
      if (things.length) return self.visit(things, turn, level === 2 && choice !== "sit");
      return potter(turn);
    };
    // someone is busy: back home quickly, on foot or on the wing
    self.hurry = (then, speed = HURRY) => {
      if (!self.walking) return;
      const walk = ++self.walk;
      self.peek = null;
      const s = sizes();
      const box = self.bird?.getBoundingClientRect();
      const from = (box?.left || s.left) - s.left;
      // high up at a side: fly down instead of walking through the air
      const high = box ? box.top < window.innerHeight - s.bird * 2 && box.top > 0 : false;
      const ms = high ? FLIGHT : Math.round((Math.abs(from) / speed) * 1000);
      self.at = 0;
      setMood(high ? "fly" : "walk");
      setStroll({ x: 0, y: 0, ms, tilt: 0, face: high ? "" : "left", run: !high });
      self.later(() => {
        if (self.walk !== walk) return;
        setMood("happy");
        self.endStroll();
        then?.();
      }, ms);
    };
    // the nest was tapped while the bird was out: come home and listen
    self.call = () => {
      const listen = () => {
        self.lastStroll = Date.now();
        setNotFound(null);
        setMenu(true);
      };
      if (self.walking) return self.hurry(listen, CALLED);
      const flew = Boolean(self.tip?.perch);
      self.dismiss();
      self.later(listen, flew && !calm() ? FLIGHT : 0);
    };

    // what is in the corner now? Duck at once, but go back to the nest only after
    // the corner has stayed free for a moment, so it does not jump while scrolling
    self.lookAround = () => {
      // a phone's keyboard pushes the corner up over the form: stay away
      if (isNarrow() && typingNow()) {
        self.takenAt = Date.now();
        return setCorner("hidden");
      }
      if (!isEmptyArea(homeArea(), root.current)) {
        self.takenAt = Date.now();
        setCorner(isEmptyArea(peekArea(), root.current) ? "peek" : "hidden");
      } else if (Date.now() - self.takenAt > 3000) {
        setCorner("nest");
      }
    };
    brain.current = self;
  }

  brain.current.path = pathname;

  // the nest is pulled away or pushed back: walk while doing it
  useEffect(() => {
    const self = brain.current;
    if (self.tip || self.walking) return;
    // but never in the middle of a celebration
    setMood((now) => (now === "party" ? now : "walk"));
    self.later(() => !self.tip && !self.walking && setMood((now) => (now === "walk" ? "happy" : now)), 1100);
  }, [corner]);

  useEffect(() => {
    const self = brain.current;
    const mine = (el) => root.current?.contains(el);

    const awake = () => {
      self.lastActive = Date.now();
      setMood((now) => (now === "sleep" ? "happy" : now));
      // back from a break: drop the game, put things right, go home
      if (self.playing) {
        self.playing = false;
        self.tidy();
        self.hurry();
      }
    };
    // a tap anywhere else closes its little menu; pressing what it points at ends the tip
    const onTap = (e) => {
      awake();
      if (mine(e.target)) return;
      setMenu(false);
      if (self.tip?.target.matches("button, a") && self.tip.target.contains(e.target)) self.closeTip();
    };
    const onEscape = (e) => {
      if (e.key === "Escape") setMenu(false);
    };
    const onFocusIn = (e) => {
      if (mine(e.target) || !e.target.matches?.("input, textarea, select")) return;
      self.hurry();
      setMenu(false);
    };
    // left a box that is filled wrongly
    const onFocusOut = (e) => {
      const el = e.target;
      if (!el.validity || mine(el)) return;
      self.later(() => {
        if (document.activeElement !== el) self.openTip(el, fieldProblem(el));
      }, 200);
    };
    // tried to save: point at the first wrong box only
    let seen = false;
    const onInvalid = (e) => {
      if (seen) return;
      seen = true;
      const el = e.target;
      self.later(() => {
        seen = false;
        self.openTip(el, fieldProblem(el, { onSubmit: true }), { force: true });
      }, 50);
    };
    const onInput = (e) => {
      const open = self.tip;
      if (open?.target !== e.target) return;
      if (!e.target.validity || e.target.validity.valid) self.closeTip({ happy: true });
    };
    const onAsked = (e) => self.openTip(e.detail.element, e.detail.message, { force: true });
    const onCheer = () => {
      self.closeTip();
      self.endStroll();
      setMenu(false);
      setMood("party");
      self.moodAfter(2600, () => setMood("happy"));
    };
    // its eyes follow the mouse (or the finger)
    const onPointer = (e) => {
      if (e.type === "pointermove") awake();
      const bird = self.bird?.getBoundingClientRect();
      if (!bird || !root.current) return;
      const dx = e.clientX - (bird.left + bird.width / 2);
      const dy = e.clientY - (bird.top + bird.height / 2);
      const far = Math.hypot(dx, dy) || 1;
      root.current.style.setProperty("--look-x", `${((dx / far) * 7).toFixed(1)}px`);
      root.current.style.setProperty("--look-y", `${((dy / far) * 6).toFixed(1)}px`);
    };
    // the page moved: stay beside the box
    let lookedAt = 0;
    const onMove = () => {
      awake();
      // not on every tiny scroll step: phones must stay smooth
      if (Date.now() - lookedAt > 150) {
        lookedAt = Date.now();
        self.lookAround();
      }
      const open = self.tip;
      if (!open?.perch) return;
      const perch = perchFor(open.target, root.current);
      if (!perch) return self.closeTip();
      open.perch = perch;
      setTip({ ...open });
    };

    const watch = setInterval(() => {
      // (the corner can change while it is out, too)
      self.lookAround();
      if (self.walking) {
        if (document.querySelector('[aria-modal="true"]')) self.hurry();
        else if (self.peek && !isEmptyArea(self.peek.area, root.current)) self.peek.leave();
        return;
      }
      if (self.tip) {
        if (!self.tip.target.isConnected) self.closeTip();
        return;
      }
      const quiet = Date.now() - self.lastActive;
      if (quiet > SLEEP_AFTER) {
        setMood((now) => (now === "happy" ? "sleep" : now));
        return;
      }
      // "Calm", or a device set to less motion: no wandering at all
      if (calm() || getCalm() || document.hidden || document.querySelector('[aria-modal="true"], .helper-menu')) return;
      let level = 0;
      if (quiet > PLAY_AFTER) level = quiet > MORE_AFTER ? 2 : 1;
      const every = [STROLL_EVERY, WANDER_EVERY, FROLIC_EVERY][level];
      if (Date.now() - self.lastStroll < every || (!level && (typingNow() || quiet < 6000))) return;
      self.antic(level);
    }, 700);

    const passive = { capture: true, passive: true };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("keydown", awake, passive);
    document.addEventListener("keydown", onEscape);
    document.addEventListener("pointerdown", onTap, passive);
    document.addEventListener("pointerdown", onPointer, passive);
    document.addEventListener("pointermove", onPointer, passive);
    document.addEventListener("scroll", onMove, passive);
    window.addEventListener("resize", onMove);
    window.addEventListener(TIP_EVENT, onAsked);
    window.addEventListener(ASK_EVENT, self.call);
    window.addEventListener(CHEER_EVENT, onCheer);
    document.body.classList.add("has-helper");
    self.lookAround();

    return () => {
      clearInterval(watch);
      self.cancelMood();
      self.tidy();
      self.walk += 1;
      self.timers.forEach(clearTimeout);
      self.timers.clear();
      self.closeTip();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("keydown", awake, passive);
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("pointerdown", onTap, passive);
      document.removeEventListener("pointerdown", onPointer, passive);
      document.removeEventListener("pointermove", onPointer, passive);
      document.removeEventListener("scroll", onMove, passive);
      window.removeEventListener("resize", onMove);
      window.removeEventListener(TIP_EVENT, onAsked);
      window.removeEventListener(ASK_EVENT, self.call);
      window.removeEventListener(CHEER_EVENT, onCheer);
      document.body.classList.remove("has-helper");
    };
  }, []);

  const perch = tip?.perch;
  const inForm = Boolean(tip && !perch);
  // tapped: it comes out to talk, wherever it was
  const place = menu ? "nest" : corner;
  const size = sizes();
  // where to fly or walk, counted from the nest
  let way;
  if (perch) {
    way = { transform: `translate(${perch.x - size.left}px, ${perch.y - (window.innerHeight - size.bottom - size.bird)}px)` };
  } else if (stroll) {
    way = { transform: `translate(${stroll.x}px, ${stroll.y}px) rotate(${stroll.tilt}deg)`, transitionDuration: `${stroll.ms}ms, 0s, 400ms`, transitionTimingFunction: "linear" };
  }
  const side = perch?.side === "right" ? "left" : "right";
  // out walking from a busy corner, the edge of the nest stays, to call it by
  let nest = " helper-tucked";
  if (place === "nest") nest = "";
  else if (place === "peek" && stroll) nest = " helper-edge";
  const out = Boolean(stroll || perch);
  const tapped = () => {
    if (out) return brain.current.call();
    if (tip) return brain.current.dismiss();
    setMood("happy");
    setNotFound(null);
    setMenu((open) => !open);
  };
  // how the bird itself sits: flying beside a box, or at home in one of three ways
  let pose = "";
  if (!stroll) {
    if (inForm || (!perch && place === "hidden")) pose = " helper-tucked";
    else if (!perch && place === "peek") pose = " helper-peek";
  }

  const go = (path) => {
    setMenu(false);
    void navigate(path);
  };
  // no way out of the page while a window with typed text is open
  const windowOpen = menu && Boolean(document.querySelector('[aria-modal="true"]'));

  return (
    <div ref={root} className="print:hidden">
      <div className={`helper-home${nest}`}>
        <Nest layer="back" />
      </div>
      <button
        type="button"
        ref={(el) => (brain.current.bird = el)}
        className={`helper-bird${pose}${perch || stroll ? " helper-away" : ""}${stroll ? " helper-strolling" : ""}${stroll?.peeking ? " helper-peeking" : ""}`}
        style={way}
        aria-label={`${name}, your helper`}
        aria-expanded={menu}
        onClick={tapped}
      >
        <BirdArt kind={kind} mood={mood} point={perch && arrived ? side : ""} going={stroll?.face || ""} running={Boolean(stroll?.run)} />
      </button>
      {/* the nest answers too: the only way to reach a bird that is out */}
      {nest !== " helper-tucked" && (
        <button
          type="button"
          className={`helper-call${nest}`}
          aria-label={`Call ${name} back`}
          aria-hidden={out ? undefined : true}
          tabIndex={out ? 0 : -1}
          onClick={tapped}
        />
      )}
      <div className={`helper-home helper-front${nest}`}>
        <Nest layer="front" />
      </div>

      {perch && arrived && (
        <div
          role="status"
          className="helper-bubble"
          style={{
            width: perch.width,
            left: perch.side === "right" ? perch.x : perch.x + size.bird - perch.width,
            ...(perch.above ? { bottom: window.innerHeight - perch.y + 4 } : { top: perch.y + size.bird + 4 }),
          }}
        >
          <span>{tip.message}</span>
          <button type="button" onClick={() => brain.current.dismiss()}>Got it</button>
        </div>
      )}

      {chatter && (
        <div role="status" className="helper-bubble helper-chatter" style={{ left: chatter.left, top: chatter.top }}>
          {chatter.text}
        </div>
      )}
      {letter && (
        <span aria-hidden="true" className="helper-carried" style={{ ...letter.style, left: letter.left, top: letter.top, transform: `translate(${letter.dx}px, ${letter.dy}px)` }}>
          {letter.char}
        </span>
      )}

      {inForm &&
        createPortal(
          <div role="status" className="helper-inline">
            <BirdArt kind={kind} mood={tip.face} />
            <p>{tip.message}</p>
            <button type="button" onClick={() => brain.current.dismiss()}>Got it</button>
          </div>,
          tip.host
        )}

      {menu && !tip && (
        <AskPanel
          name={name}
          path={pathname}
          windowOpen={windowOpen}
          notFound={notFound}
          onGo={go}
          onShow={(question) => {
            go(question.show.path);
            // look only after the new screen has been drawn
            brain.current.later(() => brain.current.show(question), 150);
          }}
          onClose={() => setMenu(false)}
        />
      )}
    </div>
  );
};

export default Helper;
