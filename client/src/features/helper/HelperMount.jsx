// Decides whether the helper bird is on screen: only on the shop's own screens,
// only when logged in, and only if the person has not switched it off. Its code
// is downloaded separately, and if anything goes wrong it just stays away.
import { Component, Suspense, lazy, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { HELPER_CHANGED, getHelper } from "./choice";

const Helper = lazy(() => import("./Helper").catch(() => ({ default: () => null })));

const SHOP_SCREENS = /^\/shop\/(dashboard|orders|products|customers|reports|staff|visitors|activity|settings|account|help)\/?$/;

// a broken bird must never break the shop's screens
class Quiet extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const HelperMount = () => {
  const { pathname } = useLocation();
  const [, setChanged] = useState(0);

  useEffect(() => {
    const redraw = () => setChanged((n) => n + 1);
    window.addEventListener(HELPER_CHANGED, redraw);
    return () => window.removeEventListener(HELPER_CHANGED, redraw);
  }, []);

  // read on every page, so another login on this device gets its own choice
  const kind = getHelper();
  if (kind === "off" || !SHOP_SCREENS.test(pathname) || !localStorage.getItem("token")) return null;
  return (
    <Quiet>
      <Suspense fallback={null}>
        <Helper kind={kind} />
      </Suspense>
    </Quiet>
  );
};

export default HelperMount;
