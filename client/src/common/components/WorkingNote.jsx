import { useEffect, useState } from "react";

const secondsText = (s) => {
  const n = Math.max(1, Math.round(s));
  return n < 60 ? `${n} second${n === 1 ? "" : "s"}` : `${Math.floor(n / 60)} min ${n % 60} s`;
};

// Shows that something is being done, so nobody has to guess.
// With done + total: a real bar ("75 of 300"), the percent and about how long is left.
// Without them: a moving bar and how long it has been running.
// Quick jobs show nothing at all: with no total, the note appears only after `delay` ms (default 2 seconds).
const WorkingNote = ({ label, done, total, noun = "items", hint = "Please keep this window open until it is finished.", delay = 2000 }) => {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const known = typeof total === "number" && total > 0;
  const elapsed = (now - started) / 1000;
  if (!known && now - started < delay) return null;
  const percent = known ? Math.min(100, Math.round((done / total) * 100)) : null;
  const left = known && done > 0 ? (elapsed / done) * (total - done) : null;

  return (
    <div role="status" aria-live="polite" className="rounded-lg border border-orange-200 bg-orange-50 p-3 space-y-2">
      <p className="text-sm font-medium text-orange-900">
        {label}
        {known && (
          <span className="font-normal">
            {" "}
            {done} of {total} {noun} ({percent}%)
          </span>
        )}
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={known ? total : undefined}
        aria-valuenow={known ? done : undefined}
        className="h-2.5 w-full rounded-full bg-orange-100 overflow-hidden"
      >
        {known ? (
          <div className="h-full rounded-full bg-orange-600 transition-[width] duration-300" style={{ width: `${percent}%` }} />
        ) : (
          <div className="h-full w-full rounded-full bg-orange-500 animate-pulse motion-reduce:animate-none" />
        )}
      </div>
      <p className="text-xs text-orange-900">
        {known
          ? left !== null
            ? `About ${secondsText(left)} left. `
            : "Starting... "
          : `Working for ${secondsText(elapsed)}. `}
        {hint}
      </p>
    </div>
  );
};

export default WorkingNote;
