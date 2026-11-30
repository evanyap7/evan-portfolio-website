// The home page's live mode. The head script puts `lab` on <html> before
// first paint where modules run, and takes it off again after 8 s unless
// `lab-ready` has arrived, so a page whose scripts never ran falls back to
// the plain page. This module is what says the scripts did run.
//
// It once built a photograph of a workshop behind the hero. The hero is now
// a portrait on a flat ground (css/editions.css, js/helmet.js), so all that
// is left is the state other parts read: `data-stop` (the fx layer's tint)
// and `door-open` (css/lab.css starts the grid and the readouts on it).

const root = document.documentElement;

export function initLab() {
  if (!root.classList.contains('lab')) return;
  if (!document.getElementById('top')) return;
  root.dataset.stop = 'top';
  root.classList.add('lab-ready', 'door-open');
}
