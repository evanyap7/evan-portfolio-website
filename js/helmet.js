// The hero's suit: armour with the helmet open on the face. It lies over the
// portrait, taller and wider than it, and shows only through a circle (a CSS
// mask on .hero__helmet) that follows the pointer. Without this script it
// stays hidden.

import { isPaused } from './pause.js';

const EASE = 0.2; // share of the remaining distance covered per frame
const RADIUS = 0.46; // the circle's radius, as a share of the figure's width: the helmet down to the chest
const RISE = 0.08; // the circle sits this share of the figure's width above the pointer, so a pointer on the face takes in the top of the helmet
const HINT_DELAY = 1400; // ms after load before the one automatic sweep
const HINT_TIME = 1500; // ms the sweep takes
const TAP_TIME = 1300; // ms a tap keeps the circle open on a touch screen

export function initHelmet() {
  const figure = document.querySelector('[data-helmet]');
  const helmet = figure?.querySelector('.hero__helmet');
  const hero = figure?.closest('.hero');
  if (!figure || !helmet || !hero) return;

  let box = figure.getBoundingClientRect();
  let lift = 0; // how far the suit's top is above the figure's: it stands taller
  let shift = 0; // and how far its left edge is outside the figure's: it stands wider
  const at = { x: box.width * 0.52, y: box.height * 0.2 };
  const to = { ...at };
  let frame = 0;
  let hinting = false;
  let moved = false;
  let closeTimer = 0;

  const paint = () => {
    helmet.style.setProperty('--mx', `${(at.x + shift).toFixed(1)}px`);
    helmet.style.setProperty('--my', `${(at.y + lift - box.width * RISE).toFixed(1)}px`);
  };

  const size = () => {
    box = figure.getBoundingClientRect();
    const suit = helmet.getBoundingClientRect();
    lift = box.top - suit.top;
    shift = box.left - suit.left;
    helmet.style.setProperty('--r', `${Math.round(box.width * RADIUS)}px`);
  };

  const step = () => {
    at.x += (to.x - at.x) * EASE;
    at.y += (to.y - at.y) * EASE;
    paint();
    frame = Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.3 ? requestAnimationFrame(step) : 0;
  };

  const aim = (clientX, clientY, jump) => {
    // The figure moves with the page, so its place is read fresh each time.
    box = figure.getBoundingClientRect();
    to.x = clientX - box.left;
    to.y = clientY - box.top;
    if (jump) {
      at.x = to.x;
      at.y = to.y;
      paint();
    } else if (!frame) {
      frame = requestAnimationFrame(step);
    }
  };

  const open = () => figure.classList.add('is-revealing');
  const close = () => figure.classList.remove('is-revealing');

  hero.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      hinting = false;
      const first = !moved;
      moved = true;
      aim(event.clientX, event.clientY, first);
      open();
    },
    { passive: true },
  );
  hero.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') close();
  });

  // A finger has no hover: a tap on the portrait opens the circle there for a
  // moment.
  figure.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType !== 'touch') return;
      hinting = false;
      moved = true;
      aim(event.clientX, event.clientY, true);
      open();
      clearTimeout(closeTimer);
      closeTimer = setTimeout(close, TAP_TIME);
    },
    { passive: true },
  );

  // One sweep across the face after the page has settled, so the helmet is
  // found without being told about. It gives way to the first real pointer.
  const hint = () => {
    if (moved || window.scrollY > 40 || isPaused()) return;
    hinting = true;
    const from = { x: box.width * 0.3, y: box.height * 0.24 };
    const end = { x: box.width * 0.74, y: box.height * 0.17 };
    const start = performance.now();
    open();
    const tick = (now) => {
      if (!hinting) return;
      const t = Math.min(1, (now - start) / HINT_TIME);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      at.x = to.x = from.x + (end.x - from.x) * eased;
      at.y = to.y = from.y + (end.y - from.y) * eased - Math.sin(t * Math.PI) * box.height * 0.03;
      paint();
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        hinting = false;
        close();
      }
    };
    requestAnimationFrame(tick);
  };

  size();
  paint();
  new ResizeObserver(size).observe(figure);
  setTimeout(hint, HINT_DELAY);
}
