// How a screen talks to the helper bird without knowing whether it is there.
export const TIP_EVENT = "helper:tip";
export const CHEER_EVENT = "helper:cheer";

// point at one box and say what is wrong with it
export const helperTip = (element, message) =>
  window.dispatchEvent(new CustomEvent(TIP_EVENT, { detail: { element, message } }));

// something went well
export const helperCheer = () => window.dispatchEvent(new CustomEvent(CHEER_EVENT));
