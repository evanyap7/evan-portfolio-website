// The pause motion button. Pressed, everything on the page that moves by
// itself stands still: the snow and the lights, the suit's idle sway, the
// arc reactor, the stage demos, the diagrams, E.G.O's avatar. What a visitor
// does with their own hand still answers (dragging the suit, charging the
// reactor, playing one diagram). Pressed again, it all starts up.
//
// The choice is kept on the device. <html> carries `motion-paused` while it
// is on, for the stylesheets (css/themes.css), and a `motion` event on the
// document tells the scripts when it changes. main.js imports this file
// first, so the class is there before any other part of the page starts.

const KEY = 'motion';
const root = document.documentElement;

let paused = false;
try {
  paused = localStorage.getItem(KEY) === 'paused';
} catch {
  // Private browsing: motion starts on, and the choice lasts for this page.
}
root.classList.toggle('motion-paused', paused);

export const isPaused = () => paused;
export const onMotion = (fn) => document.addEventListener('motion', fn);

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="motion-toggle__pause" d="M9 5.5v13M15 5.5v13"/><path class="motion-toggle__play" d="M8 5.2v13.6L18.6 12Z"/></svg>';

function reflect() {
  root.classList.toggle('motion-paused', paused);
  document.querySelectorAll('[data-motion-toggle]').forEach((button) => {
    button.setAttribute('aria-pressed', String(paused));
  });
  // An animated picture that comes with a still (a <source> for the device's
  // Reduce Motion setting) shows the still.
  document.querySelectorAll('picture source[media*="prefers-reduced-motion"], picture source[data-still]').forEach((source) => {
    source.dataset.still ??= source.media;
    source.media = paused ? 'all' : source.dataset.still;
  });
}

function set(next) {
  if (next === paused) return;
  paused = next;
  reflect();
  document.dispatchEvent(new CustomEvent('motion', { detail: { paused } }));
}

function toggle(named) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = named ? 'motion-toggle motion-toggle--named' : 'motion-toggle';
  button.dataset.motionToggle = '';
  button.innerHTML = `${ICON}<span${named ? '' : ' class="visually-hidden"'}>Pause motion</span>`;
  if (!named) button.title = 'Pause motion';
  button.addEventListener('click', () => {
    set(!paused);
    try {
      if (paused) localStorage.setItem(KEY, 'paused');
      else localStorage.removeItem(KEY);
    } catch {
      // Private browsing: the choice lasts for this page only.
    }
  });
  return button;
}

// Beside each theme switch (theme.js, set up before this): in the hero, on
// the rail (the top bar on a narrow screen) and in the menu.
export function initPause() {
  document.querySelector('#top .box')?.append(toggle(false));
  const rail = document.querySelector('.nav.rail');
  rail?.insertBefore(toggle(false), rail.querySelector('.nav__menu'));
  document.querySelector('.menu__theme')?.append(toggle(true));
  reflect();

  // Another tab changed it: follow it.
  window.addEventListener('storage', (event) => {
    if (event.key === KEY) set(event.newValue === 'paused');
  });
}
