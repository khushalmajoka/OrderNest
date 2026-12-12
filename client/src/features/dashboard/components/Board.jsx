import { useRef, useState } from "react";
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

const Board = ({ blocks, storageKey, arranging, onDone }) => {
  const [layout, setLayout] = useState(() => read(storageKey));
  const [dragging, setDragging] = useState("");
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

  // dragging by the handle, with a mouse or a finger
  const startDrag = (event, id) => {
    event.preventDefault();
    let last = id;
    setDragging(id);
    const move = (e) => {
      const over = document.elementFromPoint?.(e.clientX, e.clientY)?.closest("[data-block]")?.dataset.block;
      if (over && over !== last && over !== id) place(id, orderRef.current.indexOf(over));
      last = over || last;
    };
    const stop = () => {
      setDragging("");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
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
            <div
              key={id}
              data-block={id}
              className={`min-w-0 flex flex-col ${wide ? "lg:col-span-2" : ""} ${arranging ? "rounded-xl border-2 border-dashed p-1" : ""} ${dragging === id ? "border-orange-600 bg-orange-50" : "border-stone-300"}`}
            >
              {arranging && (
                <div className="flex items-center justify-between gap-1">
                  <button type="button" onPointerDown={(e) => startDrag(e, id)} aria-label={`Drag ${block.title}`}
                    className="flex items-center gap-1 min-h-[44px] px-2 flex-1 min-w-0 text-left text-sm font-medium text-gray-800 cursor-grab touch-none select-none">
                    <GripVertical size={18} aria-hidden="true" /> <span className="truncate">{block.title}</span>
                  </button>
                  <button type="button" className={tool} disabled={index === 0} onClick={() => place(id, index - 1)} aria-label={`Move ${block.title} up`}><ArrowUp size={18} /></button>
                  <button type="button" className={tool} disabled={index === order.length - 1} onClick={() => place(id, index + 1)} aria-label={`Move ${block.title} down`}><ArrowDown size={18} /></button>
                  <button type="button" className={`${tool} max-lg:hidden`} onClick={() => save({ wide: { ...latest.current.wide, [id]: !wide } })}
                    aria-label={wide ? `Make ${block.title} half width` : `Make ${block.title} full width`} title={wide ? "Half width" : "Full width"}>
                    {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                  </button>
                </div>
              )}
              <div className={`flex-1 ${arranging ? "pointer-events-none select-none" : ""}`} inert={arranging}>
                {block.render(wide)}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export default Board;
