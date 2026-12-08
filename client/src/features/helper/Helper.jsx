// The helper bird on the shop's screens. It sits in its nest in the bottom left
// corner, walks across the screen when nothing is going on, and when a box is
// filled wrongly it flies beside it and points. Every change of place is a
// movement you can see. It must never be in the way:
//  - while it walks, taps and clicks go straight through it (a tap on its nest
//    calls it back);
//  - when its corner holds a button or a box it only peeks in from the edge of
//    the screen, and hides if even that would cover something;
//  - it stands only where there is nothing, else it speaks from inside the form.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import AskPanel from "./AskPanel";
import { findOnScreen } from "./answers";
import BirdArt, { Nest } from "./BirdArt";
import { HELPERS } from "./choice";
import { CHEER_EVENT, TIP_EVENT } from "./signals";
import { coversControl, fieldProblem, findPerch, isEmptyArea } from "./spot";

const SLEEP_AFTER = 90000;
const STROLL_EVERY = 45000;
const FIRST_STROLL = 12000;
const WALK = 110; // pixels in a second
const HURRY = 380;
const CALLED = 600;
const TIP_STAYS = 15000;
const FLIGHT = 900;

const calm = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
const isNarrow = () => window.innerWidth < 640;
// the same numbers as in helper.css
const sizes = () =>
  isNarrow() ? { bird: 56, left: 18, bottom: 12, nest: 76, height: 34 } : { bird: 76, left: 22, bottom: 16, nest: 104, height: 46 };
const typingNow = () => Boolean(document.activeElement?.matches("input, textarea, select"));

// the corner the bird lives in, with the bird in it
const homeArea = () => {
  const s = sizes();
  const height = s.bottom + s.bird;
  return { left: 8, top: window.innerHeight - height - 4, width: s.nest, height };
};
// the thin strip at the screen's edge it peeks into
const peekArea = () => {
  const s = sizes();
  return { left: 0, top: window.innerHeight - s.bottom - s.bird, width: isNarrow() ? 16 : 34, height: s.bird };
};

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
  const [stroll, setStroll] = useState(null); // { x, ms, tilt, face } while out walking
  const [corner, setCorner] = useState("hidden"); // "nest", "peek" or "hidden"

  const root = useRef(null);
  const brain = useRef(null);

  // Everything that happens by itself lives here, so the listeners below are
  // attached once and always see the newest state.
  if (!brain.current) {
    const timers = new Set();
    const dismissed = new WeakSet();
    const self = { tip: null, lastActive: Date.now(), lastStroll: Date.now() - STROLL_EVERY + FIRST_STROLL, walk: 0, walking: false, takenAt: 0, timers };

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

    // A walk: out of the nest, along the bottom, off the other side of the
    // screen, a peek from there, and the whole way back.
    self.endStroll = () => {
      self.walk += 1;
      self.walking = false;
      setStroll(null);
    };
    self.stroll = () => {
      const walk = ++self.walk;
      const s = sizes();
      const out = window.innerWidth - s.left + 12;
      const edge = out - s.bird * 0.7;
      const time = (distance, speed = WALK) => Math.round((Math.abs(distance) / speed) * 1000);
      const steps = [
        ["walk", { x: out, ms: time(out), tilt: 0, face: "right" }, time(out) + 3500],
        ["happy", { x: edge, ms: 900, tilt: -28, face: "left" }, 3200],
        ["walk", { x: 0, ms: time(edge), tilt: 0, face: "left" }, time(edge)],
      ];
      const next = (i) => {
        if (self.walk !== walk) return;
        if (i === steps.length) {
          setMood("happy");
          self.lastStroll = Date.now();
          return self.endStroll();
        }
        const [face, place, wait] = steps[i];
        setMood(face);
        setStroll(place);
        self.later(() => next(i + 1), wait);
      };
      self.walking = true;
      next(0);
    };
    // someone is busy: run back home, still on its feet
    self.hurry = (then, speed = HURRY) => {
      if (!self.walking) return;
      const walk = ++self.walk;
      const s = sizes();
      const from = (self.bird?.getBoundingClientRect().left || s.left) - s.left;
      const ms = Math.round((Math.abs(from) / speed) * 1000);
      setMood("walk");
      setStroll({ x: 0, ms, tilt: 0, face: "left" });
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
      const taken = coversControl(homeArea(), root.current);
      if (taken) {
        self.takenAt = Date.now();
        setCorner(coversControl(peekArea(), root.current) ? "hidden" : "peek");
      } else if (Date.now() - self.takenAt > 3000) {
        setCorner("nest");
      }
      return !taken;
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
      const bird = self.bird?.getBoundingClientRect();
      if (!bird || !root.current) return;
      const dx = e.clientX - (bird.left + bird.width / 2);
      const dy = e.clientY - (bird.top + bird.height / 2);
      const far = Math.hypot(dx, dy) || 1;
      root.current.style.setProperty("--look-x", `${((dx / far) * 7).toFixed(1)}px`);
      root.current.style.setProperty("--look-y", `${((dy / far) * 6).toFixed(1)}px`);
    };
    // the page moved: stay beside the box
    const onMove = () => {
      awake();
      self.lookAround();
      const open = self.tip;
      if (!open?.perch) return;
      const perch = perchFor(open.target, root.current);
      if (!perch) return self.closeTip();
      open.perch = perch;
      setTip({ ...open });
    };

    const watch = setInterval(() => {
      if (self.walking) {
        // the corner can change while it is out
        self.lookAround();
        if (document.querySelector('[aria-modal="true"]')) self.hurry();
        return;
      }
      const free = self.lookAround();
      if (self.tip) {
        if (!self.tip.target.isConnected) self.closeTip();
        return;
      }
      const quiet = Date.now() - self.lastActive;
      if (quiet > SLEEP_AFTER) {
        setMood((now) => (now === "happy" ? "sleep" : now));
        return;
      }
      const visible = free || !coversControl(peekArea(), root.current);
      const mayStroll = visible && !calm() && !typingNow() && quiet > 6000 && Date.now() - self.lastStroll > STROLL_EVERY;
      if (!mayStroll || document.querySelector('[aria-modal="true"], .helper-menu')) return;
      self.stroll();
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
    window.addEventListener(CHEER_EVENT, onCheer);
    document.body.classList.add("has-helper");
    self.lookAround();

    return () => {
      clearInterval(watch);
      self.cancelMood();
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
    way = { transform: `translateX(${stroll.x}px) rotate(${stroll.tilt}deg)`, transitionDuration: `${stroll.ms}ms, 0s, 400ms`, transitionTimingFunction: "linear" };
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
        className={`helper-bird${pose}${perch || stroll ? " helper-away" : ""}${stroll ? " helper-strolling" : ""}`}
        style={way}
        aria-label={`${name}, your helper`}
        aria-expanded={menu}
        onClick={tapped}
      >
        <BirdArt kind={kind} mood={mood} point={perch && arrived ? side : ""} going={stroll?.face || ""} />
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
