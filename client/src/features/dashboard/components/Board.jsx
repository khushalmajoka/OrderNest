import { useRef, useState } from "react";
import { motion, useDragControls, useReducedMotion } from "motion/react";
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

// one block; while arranging it can be picked up by its handle
const Box = ({ id, title, wide, arranging, still, dragging, first, last, onDragStart, onDrag, onDragEnd, onUp, onDown, onWidth, children }) => {
  const controls = useDragControls();
  return (
    <motion.div
      data-block={id}
      layout={arranging ? "position" : false}
      drag={arranging}
      dragControls={controls}
      dragListener={false}
      dragSnapToOrigin
      dragMomentum={false}
      onDragStart={onDragStart}
      onDrag={onDrag}
      onDragEnd={onDragEnd}
      transition={still ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }}
      whileDrag={{ scale: 1.02, boxShadow: "0 16px 32px rgba(0,0,0,0.18)" }}
      className={`relative min-w-0 flex flex-col ${wide ? "lg:col-span-2" : ""} ${arranging ? "rounded-xl border-2 border-dashed p-1" : ""} ${dragging ? "z-20 border-orange-600 bg-orange-50" : "border-stone-300"}`}
    >
      {arranging && (
        <div className="flex items-center justify-between gap-1">
          <button type="button" onPointerDown={(e) => { e.preventDefault(); controls.start(e); }} aria-label={`Drag ${title}`}
            className="flex items-center gap-1 min-h-[44px] px-2 flex-1 min-w-0 text-left text-sm font-medium text-gray-800 cursor-grab active:cursor-grabbing touch-none select-none">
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
    </motion.div>
  );
};

const Board = ({ blocks, storageKey, arranging, onDone }) => {
  const [layout, setLayout] = useState(() => read(storageKey));
  const [dragging, setDragging] = useState("");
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

  // the dragged box follows the pointer; when the pointer is over another box it
  // takes that place, and the others slide out of the way
  const lastMove = useRef(0);
  const drag = (event, id) => {
    const { clientX: x, clientY: y } = event;
    // near the top or bottom edge: bring more of the page into view
    if (y > window.innerHeight - 60) window.scrollBy?.(0, 12);
    else if (y < 90) window.scrollBy?.(0, -12);
    // wait for the last slide to finish, so two boxes do not keep swapping
    if (Date.now() - lastMove.current < 250) return;
    const over = [...document.querySelectorAll("[data-block]")].find((el) => {
      if (el.dataset.block === id) return false;
      const box = el.getBoundingClientRect();
      return x > box.left && x < box.right && y > box.top && y < box.bottom;
    });
    if (!over) return;
    lastMove.current = Date.now();
    place(id, orderRef.current.indexOf(over.dataset.block));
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
              dragging={dragging === id} first={index === 0} last={index === order.length - 1}
              onDragStart={() => setDragging(id)} onDrag={(e) => drag(e, id)} onDragEnd={() => setDragging("")}
              onUp={() => place(id, index - 1)} onDown={() => place(id, index + 1)}
              onWidth={() => save({ wide: { ...latest.current.wide, [id]: !wide } })}>
              {block.render(wide)}
            </Box>
          );
        })}
      </div>
    </>
  );
};

export default Board;
