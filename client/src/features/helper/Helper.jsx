// The helper bird on the shop's screens. It sits in its nest in the bottom left
// corner, takes a short walk when nothing is going on, and when a box is filled
// wrongly it flies beside it and points. It must never be in the way:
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
const STROLL_EVERY = 30000;
const TIP_STAYS = 15000;
const STEPS = [170, 260, 210];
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
  const [walked, setWalked] = useState(0);
  const [corner, setCorner] = useState("hidden"); // "nest", "peek" or "hidden"

  const root = useRef(null);
  const brain = useRef(null);

  // Everything that happens by itself lives here, so the listeners below are
  // attached once and always see the newest state.
  if (!brain.current) {
    const timers = new Set();
    const dismissed = new WeakSet();
    const self = { tip: null, lastActive: Date.now(), lastStroll: Date.now(), strolls: 0, takenAt: 0, timers };

    self.later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    self.closeTip = ({ happy = false } = {}) => {
      const open = self.tip;
      if (!open) return;
      self.tip = null;
      open.target.removeAttribute("data-helper-point");
      open.host?.remove();
      setTip(null);
      setArrived(false);
      setMood(happy ? "party" : "happy");
      if (happy) self.later(() => setMood("happy"), 1400);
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
      setWalked(0);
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

    // what is in the corner now? Duck at once, but go back to the nest only after
    // the corner has stayed free for a moment, so it does not jump while scrolling
    self.lookAround = () => {
      const taken = coversControl(homeArea(), root.current);
      if (taken) {
        self.takenAt = Date.now();
        setCorner(coversControl(peekArea(), root.current) ? "hidden" : "peek");
      } else if (Date.now() - self.takenAt > 1200) {
        setCorner("nest");
      }
      return !taken;
    };
    brain.current = self;
  }

  brain.current.path = pathname;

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
      setWalked(0);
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
      setMenu(false);
      setMood("party");
      self.later(() => setMood("happy"), 2600);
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
      const mayStroll = free && !calm() && window.innerWidth >= 900 && !typingNow() && quiet > 6000 && Date.now() - self.lastStroll > STROLL_EVERY;
      if (!mayStroll || document.querySelector('[aria-modal="true"]')) return;
      self.lastStroll = Date.now();
      const far = STEPS[self.strolls++ % STEPS.length];
      const home = homeArea();
      if (coversControl({ ...home, width: home.width + far }, root.current)) return;
      setMood("walk");
      setWalked(far);
      self.later(() => setMood("happy"), FLIGHT);
      self.later(() => {
        setMood("walk");
        setWalked(0);
      }, 3500);
      self.later(() => setMood("happy"), 3500 + FLIGHT);
    }, 700);

    const passive = { capture: true, passive: true };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("keydown", awake, passive);
    document.addEventListener("keydown", onEscape);
    document.addEventListener("pointerdown", onTap, passive);
    document.addEventListener("scroll", onMove, passive);
    window.addEventListener("resize", onMove);
    window.addEventListener(TIP_EVENT, onAsked);
    window.addEventListener(CHEER_EVENT, onCheer);
    document.body.classList.add("has-helper");
    self.lookAround();

    return () => {
      clearInterval(watch);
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
  const move = perch
    ? `translate(${perch.x - size.left}px, ${perch.y - (window.innerHeight - size.bottom - size.bird)}px)`
    : `translateX(${walked}px)`;
  const side = perch?.side === "right" ? "left" : "right";
  const nest = place === "nest" ? "" : " helper-tucked";
  // how the bird itself sits: flying beside a box, or at home in one of three ways
  let pose = "";
  if (inForm || (!perch && place === "hidden")) pose = " helper-tucked";
  else if (!perch && place === "peek") pose = " helper-peek";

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
        className={`helper-bird${pose}${perch || walked ? " helper-away" : ""}`}
        style={pose ? undefined : { transform: move }}
        aria-label={`${name}, your helper`}
        aria-expanded={menu}
        onClick={() => {
          if (tip) return brain.current.dismiss();
          setMood("happy");
          setNotFound(null);
          setMenu((open) => !open);
        }}
      >
        <BirdArt kind={kind} mood={mood} point={perch && arrived ? side : ""} />
      </button>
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
