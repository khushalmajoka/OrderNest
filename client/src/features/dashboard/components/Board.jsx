import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUp, GripVertical, Maximize2, Minimize2 } from "lucide-react";

// The dashboard's blocks. Each person can put them in their own order and make
// each one full or half width (on a wide screen). Remembered on this device.
//   blocks: [{ id, title, wide, render(wide) }] in the usual order

const read = (key) => {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return { order: Array.isArray(saved?.order) ? saved.order : [], wide: saved?.wide || {} };
  } catch {
    return { order: [], wide: {} };
  }
};

// saved order first; a block that is new since then keeps its usual place
export const inOrder = (ids, saved) => {
  const result = saved.filter((id) => ids.includes(id));
  ids.forEach((id, i) => {
    if (!result.includes(id)) result.splice(i, 0, id);
  });
  return result;
};

export const moved = (order, id, to) => {
  if (to < 0 || to >= order.length) return order;
  const next = order.filter((other) => other !== id);
  next.splice(to, 0, id);
  return next;
};

const tool = "w-11 h-11 flex items-center justify-center rounded-md text-gray-700 hover:bg-orange-100 disabled:opacity-30";

// how long the other boxes take to slide, in seconds
const SLIDE = 0.45;

// one block; while arranging it can be picked up by its handle
const Box = ({ id, title, wide, arranging, still, lifted, first, last, onPick, onUp, onDown, onWidth, children }) => (
  <motion.div
    data-block={id}
    layout="position"
    transition={still ? { duration: 0 } : { type: "tween", duration: SLIDE, ease: [0.4, 0, 0.2, 1] }}
    className={`relative min-w-0 flex flex-col ${wide ? "lg:col-span-2" : ""} ${arranging ? "rounded-xl border-2 border-dashed p-1" : ""} ${lifted ? "border-orange-500 bg-orange-100/70" : "border-stone-300"}`}
  >
    {lifted && (
      <p aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-sm font-medium text-orange-800">Drop here</p>
    )}
    <div className={`flex-1 flex flex-col ${lifted ? "opacity-0" : ""}`}>
      {arranging && (
        <div className="flex items-center justify-between gap-1">
          <button type="button" onPointerDown={onPick} aria-label={`Drag ${title}`}
            className="flex items-center gap-1 min-h-[44px] px-2 flex-1 min-w-0 text-left text-sm font-medium text-gray-800 cursor-grab touch-none select-none">
            <GripVertical size={18} aria-hidden="true" /> <span className="truncate">{title}</span>
          </button>
          <button type="button" className={tool} disabled={first} onClick={onUp} aria-label={`Move ${title} up`}><ArrowUp size={18} /></button>
          <button type="button" className={tool} disabled={last} onClick={onDown} aria-label={`Move ${title} down`}><ArrowDown size={18} /></button>
          <button type="button" className={`${tool} max-lg:hidden`} onClick={onWidth}
            aria-label={wide ? `Make ${title} half width` : `Make ${title} full width`} title={wide ? "Half width" : "Full width"}>
            {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      )}
      <div className={`flex-1 ${arranging ? "pointer-events-none select-none" : ""}`} inert={arranging}>
        {children}
      </div>
    </div>
  </motion.div>
);

const Board = ({ blocks, storageKey, arranging, onDone }) => {
  const [layout, setLayout] = useState(() => read(storageKey));
  const [floating, setFloating] = useState(null); // { id, left, top, width, landing }
  const still = useReducedMotion();
  const latest = useRef(layout);
  latest.current = layout;

  const order = inOrder(blocks.map((b) => b.id), layout.order);
  const orderRef = useRef(order);
  orderRef.current = order;

  const save = (change) => {
    const next = { ...latest.current, ...change };
    latest.current = next;
    setLayout(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // storage is full or blocked: the layout lasts until the page is left
    }
  };
  const place = (id, to) => {
    const next = moved(orderRef.current, id, to);
    orderRef.current = next;
    save({ order: next });
  };

  // Picking a box up: a copy of it floats under the pointer and its own place
  // shows "Drop here". Over another box, the place moves there and the others
  // slide out of the way. Let go, and the copy settles into the place.
  const stopDrag = useRef(null);
  useEffect(() => () => stopDrag.current?.(), []);

  const startDrag = (event, id) => {
    event.preventDefault();
    stopDrag.current?.();
    const slot = event.target.closest("[data-block]");
    const box = slot.getBoundingClientRect();
    const hold = { x: event.clientX - box.left, y: event.clientY - box.top };
    setFloating({ id, width: box.width, left: box.left, top: box.top, landing: false });
    let movedAt = 0;
    let last = "";
    const move = (e) => {
      const { clientX: x, clientY: y } = e;
      setFloating((now) => now && { ...now, left: x - hold.x, top: y - hold.y });
      // near the top or bottom edge: bring more of the page into view
      if (y > window.innerHeight - 60) window.scrollBy?.(0, 12);
      else if (y < 90) window.scrollBy?.(0, -12);
      // wait for the last slide to finish
      if (Date.now() - movedAt < SLIDE * 1000) return;
      const over = [...document.querySelectorAll("[data-block]")].find((el) => {
        const r = el.getBoundingClientRect();
        return x > r.left && x < r.right && y > r.top && y < r.bottom;
      })?.dataset.block;
      // the same box again (still under the pointer after sliding): do not swap back
      if (!over || over === id) last = "";
      else if (over !== last) {
        last = over;
        movedAt = Date.now();
        place(id, orderRef.current.indexOf(over));
      }
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      clearTimeout(stopDrag.timer);
    };
    const drop = () => {
      stop();
      const to = slot.getBoundingClientRect();
      setFloating((now) => now && { ...now, left: to.left, top: to.top, width: to.width, landing: true });
      stopDrag.timer = setTimeout(() => setFloating(null), still ? 0 : 200);
    };
    stopDrag.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  };

  return (
    <>
      {arranging && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-gray-800">
          <p>Drag a box by its handle, or use the arrows. On a computer you can also make a box wide or half.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => save({ order: [], wide: {} })} className="min-h-[44px] px-3 rounded-lg border border-stone-300 bg-white font-medium">Reset</button>
            <button type="button" onClick={onDone} className="min-h-[44px] px-4 rounded-lg bg-orange-700 text-white font-medium hover:bg-orange-800">Done</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {order.map((id, index) => {
          const block = blocks.find((b) => b.id === id);
          const wide = layout.wide[id] ?? Boolean(block.wide);
          return (
            <Box key={id} id={id} title={block.title} wide={wide} arranging={arranging} still={still}
              lifted={floating?.id === id} first={index === 0} last={index === order.length - 1}
              onPick={(e) => startDrag(e, id)}
              onUp={() => place(id, index - 1)} onDown={() => place(id, index + 1)}
              onWidth={() => save({ wide: { ...latest.current.wide, [id]: !wide } })}>
              {block.render(wide)}
            </Box>
          );
        })}
      </div>
      {floating && createPortal(
        <div aria-hidden="true" inert data-floating={floating.id}
          className={`fixed z-50 pointer-events-none select-none font-poppins rounded-xl border-2 border-orange-600 bg-orange-50 p-1 shadow-2xl ${floating.landing ? "transition-all duration-200" : "scale-[1.02]"}`}
          style={{ left: floating.left, top: floating.top, width: floating.width }}>
          <p className="flex items-center gap-1 min-h-[44px] px-2 text-sm font-medium text-gray-800">
            <GripVertical size={18} /> {blocks.find((b) => b.id === floating.id)?.title}
          </p>
          {blocks.find((b) => b.id === floating.id)?.render(layout.wide[floating.id] ?? Boolean(blocks.find((b) => b.id === floating.id)?.wide))}
        </div>,
        document.body
      )}
    </>
  );
};

export default Board;
