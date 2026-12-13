// Tiny shared helpers: DOM lookup, clamp, high-resolution time.
export function $(s) {
  return document.querySelector(s);
}
export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
export function now() {
  return performance.now();
}
