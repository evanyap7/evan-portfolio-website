// The site used to open behind a gate: dark, with an arc reactor as the way
// in. It no longer does; every visit opens on the content. These exports stay
// because other modules still import them: `whenActive` once waited for the
// gate and now runs its callback at once.

export function whenActive(fn) {
  fn();
}

export function initGate() {}
