import { useEffect } from "react";

// The testing copy of the app (REACT_APP_ENV_NAME=dev) says so on every page,
// so it is never mistaken for the shop's real one. The live app shows nothing.
export const IS_DEV_COPY = process.env.REACT_APP_ENV_NAME === "dev";

const DevStrip = () => {
  // search engines must not list the testing copy
  useEffect(() => {
    if (!IS_DEV_COPY) return undefined;
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);

  if (!IS_DEV_COPY) return null;
  return (
    <>
      <p role="note" className="bg-orange-400 text-black text-center text-xs font-semibold py-1 px-2 print:hidden">
        DEV - test copy. Not the real shop.
      </p>
      {/* a thin line that stays in sight after scrolling, without covering any button */}
      <div aria-hidden="true" className="fixed inset-x-0 top-0 h-1 bg-orange-400 z-[100] pointer-events-none print:hidden" />
    </>
  );
};

export default DevStrip;
