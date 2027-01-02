// The hero's suit: armour with the mask closed over the face. It lies over the
// portrait, taller and wider than it, and shows only where the pointer has
// dragged liquid ink: a canvas over the suit's box (js/ink.js) draws the
// suit's picture through the ink, which drains by itself. Until that engine is
// ready, and wherever it cannot run, the suit shows through a circle instead
// (a CSS mask on .hero__helmet) that follows the pointer. Without this script
// it stays hidden.

import { isPaused } from './pause.js';

const EASE = 0.2; // share of the remaining distance covered per frame
const RADIUS = 0.46; // the circle's radius, as a share of the figure's width: the helmet down to the chest
const RISE = 0.08; // the circle sits this share of the figure's width above the pointer, so a pointer on the face takes in the top of the helmet
const HINT_DELAY = 5600; // ms before the one automatic sweep: the face stays bare while the name, the pitch and the results are read
const SETTLED_BY = 4000; // ms: a page that settles later than this goes without the sweep, which would land on someone still reading
const HINT_TIME = 1500; // ms the sweep takes
const TAP_TIME = 1300; // ms a tap keeps the circle open on a touch screen
const TAP_SIZE = 2.4; // how much larger a tap's blot is than the ink under a mouse
const FADE_TIME = 400; // ms the circle is given to fade out before the ink takes over (0.35s in css/editions.css)
const WIDE = window.matchMedia('(min-width: 1024px) and (min-height: 700px)'); // the larger portrait, as in css/editions.css
const MARGIN = 8; // px between the hero's words and where the larger portrait's shoulders start to show beside them

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const frameDrawn = () => new Promise((resolve) => requestAnimationFrame(resolve));

// The page has loaded and has a moment to spare, so nothing the ink needs
// competes with the first paint.
async function settled() {
  if (document.readyState !== 'complete') {
    await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
  }
  await new Promise((resolve) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => resolve(), { timeout: 600 });
    else setTimeout(resolve, 200);
  });
}

export function initHelmet() {
  const figure = document.querySelector('[data-helmet]');
  const helmet = figure?.querySelector('.hero__helmet');
  const hero = figure?.closest('.hero');
  if (!figure || !helmet || !hero) return;
  const words = ['.hero__lede', '.hero__proof'].map((part) => hero.querySelector(part));

  let box = figure.getBoundingClientRect();
  let lift = 0; // how far the suit's top is above the figure's: it stands taller
  let shift = 0; // and how far its left edge is outside the figure's: it stands wider
  const at = { x: box.width * 0.52, y: box.height * 0.2 };
  const to = { ...at };
  let frame = 0;
  let hinting = false;
  let moved = false;
  let placed = false; // whether the circle has been under a pointer yet: the first time it goes straight there
  let closeTimer = 0;
  let ink = null; // the engine, once it has taken over from the circle
  let canvas = null;
  let last = null; // where the pointer last laid ink, or null when the next ink starts a stroke
  let handing = false; // the circle is fading out for the ink, and the pointer waits for it

  const paint = () => {
    helmet.style.setProperty('--mx', `${(at.x + shift).toFixed(1)}px`);
    helmet.style.setProperty('--my', `${(at.y + lift - box.width * RISE).toFixed(1)}px`);
  };

  // The larger portrait's shoulders pass behind the pitch and the results, and
  // its mask clears them there: where, in px from the figure's left and top.
  // Offsets, as the pitch may still be on its way in and the page scrolled; the
  // figure is centred by a translate, which its own offset leaves out.
  const clearWords = () => {
    const [pitch, results] = words;
    const left = figure.offsetLeft - figure.offsetWidth / 2;
    const fade = {
      '--fade-left': pitch.offsetLeft + pitch.offsetWidth + MARGIN - left,
      '--fade-right': results.offsetLeft - MARGIN - left,
      '--fade-top': Math.min(pitch.offsetTop, results.offsetTop) - figure.offsetTop,
    };
    for (const [name, px] of Object.entries(fade)) {
      if (WIDE.matches) figure.style.setProperty(name, `${Math.round(px)}px`);
      else figure.style.removeProperty(name);
    }
  };

  const size = () => {
    clearWords();
    if (ink) {
      ink.resize();
      return;
    }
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

  // A point of the window as fractions of the canvas. The canvas moves with
  // the page, so its place is read fresh each time.
  const place = (clientX, clientY) => {
    const sheet = canvas.getBoundingClientRect();
    return { u: (clientX - sheet.left) / sheet.width, v: (clientY - sheet.top) / sheet.height };
  };

  // Lay ink along the pointer's way. A stroke starts with a round blot.
  const draw = (clientX, clientY) => {
    const { u, v } = place(clientX, clientY);
    ink.splat(u, v, last ? u - last.u : 0, last ? v - last.v : 0);
    last = { u, v };
    open();
  };

  hero.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      // The hint's stroke is not the pointer's: the pointer starts its own.
      if (hinting) last = null;
      hinting = false;
      moved = true;
      if (handing) return;
      if (ink) {
        draw(event.clientX, event.clientY);
        return;
      }
      aim(event.clientX, event.clientY, !placed);
      placed = true;
      open();
    },
    { passive: true },
  );
  hero.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') return;
    // Ink already laid drains by itself, and the engine says when it has gone.
    last = null;
    if (!ink) close();
  });

  // A finger has no hover: a tap on the portrait lays one large blot there, or
  // opens the circle there for a moment.
  figure.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType !== 'touch') return;
      hinting = false;
      moved = true;
      if (handing) return;
      if (ink) {
        const { u, v } = place(event.clientX, event.clientY);
        ink.splat(u, v, 0, 0, TAP_SIZE);
        open();
        return;
      }
      aim(event.clientX, event.clientY, true);
      placed = true;
      open();
      clearTimeout(closeTimer);
      closeTimer = setTimeout(close, TAP_TIME);
    },
    { passive: true },
  );

  // One sweep across the face once the first screen has been read, so the
  // helmet is found without being told about. It gives way to the first real
  // pointer.
  const hint = () => {
    if (moved || window.scrollY > 40 || isPaused()) return;
    hinting = true;
    if (ink) box = figure.getBoundingClientRect();
    const from = { x: box.width * 0.3, y: box.height * 0.24 };
    const end = { x: box.width * 0.74, y: box.height * 0.17 };
    const start = performance.now();
    open();
    const tick = (now) => {
      if (!hinting) return;
      const t = Math.min(1, (now - start) / HINT_TIME);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const x = from.x + (end.x - from.x) * eased;
      const y = from.y + (end.y - from.y) * eased - Math.sin(t * Math.PI) * box.height * 0.03;
      if (ink) {
        draw(box.left + x, box.top + y);
      } else {
        at.x = to.x = x;
        at.y = to.y = y;
        paint();
      }
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        hinting = false;
        last = null;
        if (!ink) close();
      }
    };
    requestAnimationFrame(tick);
  };

  // Back to the circle for good: the engine could not be made, or its context
  // was lost.
  const dropInk = () => {
    ink = null;
    last = null;
    hinting = false;
    placed = false;
    delete figure.inkAt;
    delete figure.inkParams;
    figure.classList.remove('is-ink');
    close();
    canvas?.remove();
    canvas = null;
    size();
  };

  // The engine is fetched late on purpose: the circle already works, and
  // nothing here is worth slowing the page's opening for.
  const startInk = async () => {
    await settled();
    const [{ createInk }] = await Promise.all([import('./ink.js'), helmet.decode()]);
    // A hint already under way in the circle is left to finish there.
    while (hinting) await frameDrawn();
    canvas = document.createElement('canvas');
    canvas.className = 'hero__ink';
    canvas.setAttribute('aria-hidden', 'true');
    figure.append(canvas);
    ink = createInk({ canvas, image: helmet, onRest: close, onLost: dropInk });
    if (!ink) {
      canvas.remove();
      canvas = null;
      return;
    }
    // An open circle fades out before any ink is laid, so the suit is never
    // shown by both.
    clearTimeout(closeTimer);
    cancelAnimationFrame(frame);
    frame = 0;
    close();
    if (Number(getComputedStyle(helmet).opacity) > 0) {
      handing = true;
      await wait(FADE_TIME);
      handing = false;
      if (!ink) return; // the context was lost meanwhile
    }
    figure.inkAt = (clientX, clientY) => {
      const { u, v } = place(clientX, clientY);
      return ink.at(u, v);
    };
    // The engine's live tuning, for the checks: they quicken the drain so
    // they are not kept waiting on it at every size.
    figure.inkParams = ink.params;
    figure.classList.add('is-ink');
  };

  size();
  paint();
  new ResizeObserver(size).observe(figure);
  // Late type changes the words' size and not the figure's, and Christmas
  // raises them off its snow by their padding. A window made wider or narrower
  // moves them and can leave every size but the hero's own as it was.
  const typeset = new ResizeObserver(clearWords);
  [hero, ...words].forEach((part) => typeset.observe(part, { box: 'border-box' }));
  const begun = performance.now();
  settled().then(() => {
    const now = performance.now();
    if (now <= SETTLED_BY) setTimeout(hint, HINT_DELAY - (now - begun));
  });
  // No engine, no picture or no WebGL: the circle carries on, and there is
  // nothing for the visitor or the console to be told.
  startInk().catch(() => {
    handing = false;
    if (canvas) dropInk();
  });
}
