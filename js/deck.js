// The page as a deck of sheets (css/editions.css): one pass per scrolled
// frame. The rail docks once the hero has passed; on a screen that pins them,
// the hero and the Projects opener darken and draw back a little as the next
// sheet covers them; and the suit and its figures drift at their own rates.
// It also marks the page `hero-covered` once a sheet hides the hero.

import { whenActive } from './gate.js';

const unit = (value) => Math.max(0, Math.min(1, value));

export function initDeck() {
  const hero = document.getElementById('top');
  const about = document.getElementById('about');
  if (!hero || !about) return;

  const root = document.documentElement;
  const still = window.matchMedia('not all').matches;
  const pinned = window.matchMedia('(min-width: 1024px) and (min-height: 700px)');
  const narrow = window.matchMedia('(max-width: 1023px)');
  const opener = document.querySelector('#work .opener');
  const work = document.getElementById('work') || document.createElement('section');
  const stage = document.querySelector('#work .opener__stage');
  const drifters = still ? [] : [...document.querySelectorAll('[data-drift]')];
  let covered = null;

  // On a narrow screen the docked bar steps out of the way while the page is
  // read downward, and back the moment it scrolls up, as a phone's browser
  // bar does. Small moves (a finger settling) change nothing.
  let lastY = window.scrollY;
  let away = false;

  const frame = () => {
    const vh = window.innerHeight;
    const top = about.getBoundingClientRect().top;
    root.classList.toggle('docked', top < vh * 0.3);

    const y = window.scrollY;
    if (Math.abs(y - lastY) >= 8) {
      const next = narrow.matches && y > lastY && top < 0;
      lastY = y;
      if (next !== away) {
        away = next;
        root.classList.toggle('bar-away', next);
      }
    }

    const pin = pinned.matches && !still;
    hero.style.setProperty('--cover', (pin ? unit(1 - top / vh) : 0).toFixed(3));
    // How much of the screen the chapter's sheets cover: on the track
    // (projects.js) one sheet after another slides over the opener and away.
    let cover = 0;
    if (pin) {
      for (const sheet of work.querySelectorAll('.paper, .inter')) {
        const r = sheet.getBoundingClientRect();
        if (r.height) cover += Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / vh;
      }
      cover = unit(cover);
    }
    opener?.style.setProperty('--cover', cover.toFixed(3));

    // Once About's top has reached the top of the screen the hero is out of
    // sight, pinned under the sheets or scrolled away. A link to About stops
    // short of the top (its scroll margin clears a phone's bar), so a strip
    // that thin counts as covered.
    const now = top <= Math.min(96, vh * 0.12);
    if (now !== covered) {
      covered = now;
      root.classList.toggle('hero-covered', now);
    }

    if (!drifters.length || !stage) return;
    if (narrow.matches) {
      // The stacked layout: nothing floats.
      drifters.forEach((node) => { node.style.transform = ''; });
      return;
    }
    const r = stage.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) return;
    const off = Math.max(-360, Math.min(360, r.top + r.height / 2 - vh / 2)) + cover * 260;
    drifters.forEach((node) => {
      node.style.transform = `translate3d(0, ${(off * parseFloat(node.dataset.drift)).toFixed(1)}px, 0)`;
    });
  };

  let queued = 0;
  const schedule = () => {
    if (queued) return;
    queued = window.requestAnimationFrame(() => {
      queued = 0;
      frame();
    });
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  // Waking puts the sections back in the flow without a scroll or a resize.
  whenActive(schedule);

  // A pinned hero never leaves the screen; it is only covered. Focus that
  // moves into it (Shift+Tab back from About) brings it back into view. The
  // browser scrolls the focused element into view after `focusin`, so the
  // return waits a frame or that scroll would undo it.
  hero.addEventListener('focusin', () => {
    if (!pinned.matches || still) return;
    window.requestAnimationFrame(() => {
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' });
    });
  });

  frame();
}
