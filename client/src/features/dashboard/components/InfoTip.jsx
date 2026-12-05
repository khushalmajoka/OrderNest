import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";

const WIDTH = 256;

// A small (i) button. Tap it (or point at it with a mouse) to read what a card or chart means.
// The text opens as a small box that always stays inside the screen. Escape, a tap elsewhere or
// scrolling closes it.
const InfoTip = ({ label, children, className = "" }) => {
  const id = useId();
  const button = useRef(null);
  const [place, setPlace] = useState(null); // { top, left } while open
  const [pinned, setPinned] = useState(false); // opened by a tap: stays until closed

  const close = useCallback(() => {
    setPlace(null);
    setPinned(false);
  }, []);

  const open = useCallback(() => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
    setPlace({ top: rect.bottom + 6, left, width });
  }, []);

  useEffect(() => {
    if (!place) return undefined;
    const onKey = (e) => e.key === "Escape" && close();
    const onDown = (e) => {
      if (!button.current?.contains(e.target) && !document.getElementById(id)?.contains(e.target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [place, close, id]);

  return (
    <span className={`inline-flex ${className}`}>
      <button
        ref={button}
        type="button"
        aria-label={`What does "${label}" mean?`}
        aria-expanded={Boolean(place)}
        aria-controls={place ? id : undefined}
        onClick={() => (place && pinned ? close() : (open(), setPinned(true)))}
        onPointerEnter={(e) => e.pointerType === "mouse" && !place && open()}
        onPointerLeave={(e) => e.pointerType === "mouse" && !pinned && setPlace(null)}
        className="w-8 h-8 -m-1.5 flex items-center justify-center rounded-full text-gray-500 hover:text-gray-800 hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      >
        <Info size={16} aria-hidden="true" />
      </button>
      {place && (
        <div
          id={id}
          role="note"
          style={{ top: place.top, left: place.left, width: place.width }}
          className="fixed z-40 rounded-lg border border-stone-200 bg-white p-3 text-xs leading-relaxed text-gray-700 shadow-lg"
        >
          {children}
        </div>
      )}
    </span>
  );
};

export default InfoTip;
