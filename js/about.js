// About me (css/editions.css): the parts of the section that move.
//
// The statement is split into words so that CSS can ink them in one at a time
// as it is scrolled to (the arc reactor beside it is js/reactor.js). The guitar
// strings ring, and sound (js/strum.js), when a pointer crosses them or a
// finger taps one, and strum once in silence the first time they are seen.
// A button under them turns the sound off and on, and the choice is kept.
// Drawings that loop (the barbell, the kopi) run only
// while on screen.

import { isPaused } from './pause.js';
import { createStrum } from './strum.js';

// Each word of the statement in a span numbered --i, of --n in all.
function splitSay(say) {
  if (!say || say.classList.contains('is-split')) return;
  const words = say.textContent.trim().split(/\s+/);
  say.textContent = '';
  words.forEach((word, i) => {
    const span = document.createElement('span');
    span.style.setProperty('--i', i);
    span.textContent = word;
    say.append(span, i < words.length - 1 ? ' ' : '');
  });
  say.style.setProperty('--n', words.length);
  say.classList.add('is-split');
}

// Six strings, the thinnest on top. A plucked string bows at the point it
// was touched and rings down: a damped wave, drawn as one curve.
const WIDTH = 1000;   // the drawing's own width (its viewBox)
const REST = 0.15;    // px: below this a string is at rest
const SOUND_KEY = 'strings-sound'; // 'off' once the visitor has turned it off

// A browser can refuse storage (a private window); the sound then starts on.
function soundOff() {
  try {
    return localStorage.getItem(SOUND_KEY) === 'off';
  } catch {
    return false;
  }
}
function keepSound(on) {
  try {
    if (on) localStorage.removeItem(SOUND_KEY);
    else localStorage.setItem(SOUND_KEY, 'off');
  } catch { /* the choice lasts for this visit only */ }
}

function initStrings(svg) {
  const paths = svg ? [...svg.querySelectorAll('path')] : [];
  if (!paths.length) return;
  // Until the page has been clicked a browser keeps it silent: the note under
  // the strings then asks for the click, and goes back once they can be heard.
  const say = svg.parentElement.querySelector('[data-strings-say]');
  const ask = svg.parentElement.querySelector('[data-strings-ask]');
  let on = !soundOff();
  const tell = (state) => {
    svg.dataset.sound = state;
    if (say && ask) {
      say.hidden = state === 'locked';
      ask.hidden = state !== 'locked';
    }
  };
  const strum = createStrum((state) => { if (on) tell(state); });
  const strings = paths.map((path, i) => ({
    path,
    i,
    y: 16 + i * 20,
    hz: 13 - i * 1.3,        // thicker strings swing slower
    life: 0.55 + i * 0.09,   // and ring longer
    amp: 0,
    at: 0.5,
    t0: 0,
  }));
  let frame = 0;

  const draw = (now) => {
    frame = 0;
    let ringing = false;
    for (const s of strings) {
      if (!s.amp) continue;
      const t = (now - s.t0) / 1000;
      const size = s.amp * Math.exp(-t / s.life);
      if (size < REST) {
        s.amp = 0;
        s.path.setAttribute('d', `M0 ${s.y} L${WIDTH} ${s.y}`);
        continue;
      }
      ringing = true;
      // A quadratic curve reaches half its control point's offset, hence the 2.
      const bow = 2 * size * Math.cos(2 * Math.PI * s.hz * t);
      s.path.setAttribute('d', `M0 ${s.y} Q${(s.at * WIDTH).toFixed(1)} ${(s.y + bow).toFixed(2)} ${WIDTH} ${s.y}`);
    }
    if (ringing) frame = requestAnimationFrame(draw);
  };

  // `heard`: the visitor did this, so it sounds as well.
  const pluck = (s, at, strength, heard) => {
    s.amp = Math.max(4, Math.min(16, strength));
    s.at = Math.max(0.08, Math.min(0.92, at));
    s.t0 = performance.now();
    if (!frame) frame = requestAnimationFrame(draw);
    if (heard && on) strum.pluck(s.i, s.at, (s.amp - 4) / 12);
  };
  // Low string to high, as a thumb goes down them. The first is plucked at
  // once, inside the press that asked for it, where a browser allows sound.
  const strumAll = (heard) => [...strings].reverse().forEach((s, i) => {
    const go = () => pluck(s, 0.3 + i * 0.03, 10, heard);
    if (i) setTimeout(go, i * 70);
    else go();
  });

  // The switch for the sound, shown where the browser can make any. Turned
  // on, it answers with a strum: the press is also what lets a page sound.
  const button = svg.parentElement.querySelector('[data-strings-sound]');
  const label = button?.querySelector('[data-strings-sound-text]');
  const show = () => {
    button.dataset.sound = on ? 'on' : 'off';
    label.textContent = on ? 'Sound on' : 'Sound off';
  };
  if (button && label && strum.can) {
    show();
    if (!on) tell('off');
    button.hidden = false;
    button.addEventListener('click', () => {
      on = !on;
      keepSound(on);
      show();
      if (on) {
        strumAll(true);
      } else {
        strum.hush();
        tell('off');
      }
    });
  }

  // The pointer's place in the drawing's own units.
  const place = (event) => {
    const box = svg.getBoundingClientRect();
    return { at: (event.clientX - box.left) / box.width, y: ((event.clientY - box.top) / box.height) * 132 };
  };
  let lastY = null;
  let lastScreenY = null;
  svg.addEventListener('pointermove', (event) => {
    const { at, y } = place(event);
    // A page scrolled under a still pointer bows the strings without a sound.
    const moved = event.clientY !== lastScreenY;
    if (lastY !== null) {
      for (const s of strings) {
        if ((lastY - s.y) * (y - s.y) < 0) pluck(s, at, 5 + Math.abs(y - lastY) * 0.8, moved);
      }
    }
    lastY = y;
    lastScreenY = event.clientY;
  });
  svg.addEventListener('pointerdown', (event) => {
    const { at, y } = place(event);
    const nearest = strings.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
    pluck(nearest, at, 13, true);
    lastY = y;
    lastScreenY = event.clientY;
  });
  const leave = () => { lastY = null; lastScreenY = null; };
  svg.addEventListener('pointerleave', leave);
  svg.addEventListener('pointercancel', leave);

  // One strum, low string to high, the first time the strings are seen.
  if (!('IntersectionObserver' in window)) return;
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    if (!isPaused()) strumAll(false);
  }, { threshold: 0.9 });
  seen.observe(svg);
}

// Looping drawings run only while they are on screen.
function initLive(nodes) {
  if (!('IntersectionObserver' in window)) {
    nodes.forEach((node) => node.classList.add('is-live'));
    return;
  }
  const watch = new IntersectionObserver((entries) => {
    entries.forEach((entry) => entry.target.classList.toggle('is-live', entry.isIntersecting));
  });
  nodes.forEach((node) => watch.observe(node));
}

export function initAbout() {
  const about = document.getElementById('about');
  if (!about) return;
  splitSay(about.querySelector('[data-say]'));
  initStrings(about.querySelector('[data-strings]'));
  initLive(about.querySelectorAll('[data-live]'));
}
