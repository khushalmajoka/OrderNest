// Small helpers for page tests, made from what React itself gives (no extra library).
// Only test files import this.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { TextDecoder, TextEncoder } from "util";

// the router needs these, and the test browser does not have them
global.TextEncoder = global.TextEncoder || TextEncoder;
global.TextDecoder = global.TextDecoder || TextDecoder;
global.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
let box = null;

export const render = async (element) => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(element));
};

export const cleanup = async () => {
  if (root) await act(async () => root.unmount());
  box?.remove();
  root = null;
  box = null;
};

// let answered requests and timers show on the page
export const settle = async (ms = 0) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

export const text = () => document.body.textContent;

const all = (selector) => [...document.body.querySelectorAll(selector)];
const nameOf = (el) => (el.getAttribute("aria-label") || el.textContent).trim();
const matches = (value, name) => (name instanceof RegExp ? name.test(value) : value === name);

export const query = (selector) => document.body.querySelector(selector);
export const button = (name) => all("button").find((el) => matches(nameOf(el), name));
export const link = (name) => all("a").find((el) => matches(nameOf(el), name));

export const click = async (el) => {
  await act(async () => el.click());
};

// type into an input, textarea or select the way a person would (React notices it)
export const type = async (el, value) => {
  const proto = Object.getPrototypeOf(el);
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
};

export const submit = async (form) => {
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
};

export const fire = async (target, event) => {
  await act(async () => {
    target.dispatchEvent(event);
  });
};

export const key = (target, name) => fire(target, new KeyboardEvent("keydown", { key: name, bubbles: true }));
