// The three looks: Dark (the page as written), Light and Christmas, styled
// in css/themes.css. A script in each page's <head> has already named the
// look on <html data-theme> before the first paint: the visitor's last
// choice, or Christmas through December for someone who has not chosen.
// This builds the switches, remembers a choice on the device, and starts
// and stops Christmas's snow (js/snow.js, fetched only when it is needed).

import { isPaused, onMotion } from './pause.js';
import { quiet } from './quiet.js';

const THEMES = ['dark', 'light', 'xmas'];
const NAMES = { dark: 'Dark', light: 'Light', xmas: 'Christmas' };
// The browser's own bars, in each look's ground colour.
const CHROME = { dark: '#04070a', light: '#e6e9eb', xmas: '#091b12' };
const ICONS = {
  dark: '<path d="M20.4 14.4A8.6 8.6 0 0 1 9.6 3.6a8.6 8.6 0 1 0 10.8 10.8Z"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4 7 7M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6"/>',
  xmas: '<path d="M12 2.4v19.2M3.7 7.2l16.6 9.6M20.3 7.2 3.7 16.8"/><path d="m9.6 4 2.4 2.4L14.4 4M9.6 20l2.4-2.4 2.4 2.4M3.4 10.6l3.3-.9-.9-3.3M20.6 13.4l-3.3.9.9 3.3M20.6 10.6l-3.3-.9.9-3.3M3.4 13.4l3.3.9-.9 3.3"/>',
};

const root = document.documentElement;
const icon = (theme) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[theme]}</svg>`;
const current = () => (THEMES.includes(root.dataset.theme) ? root.dataset.theme : 'dark');
const following = (theme) => THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];

let snow = null;

function weather(theme) {
  if (theme === 'xmas' && !isPaused()) {
    import('./snow.js').then((module) => {
      snow = module;
      if (current() === 'xmas' && !isPaused()) module.startSnow();
    });
  } else {
    snow?.stopSnow();
  }
}

// Every switch on the page shows the look that is on.
function reflect() {
  const theme = current();
  document.querySelectorAll('[data-theme-set]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.themeSet === theme));
  });
  document.querySelectorAll('[data-theme-next]').forEach((button) => {
    button.innerHTML = icon(theme);
    button.setAttribute('aria-label', `Theme: ${NAMES[theme]}. Switch to ${NAMES[following(theme)]}.`);
  });
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CHROME[theme]);
}

function set(theme) {
  root.dataset.theme = theme;
  reflect();
  weather(theme);
}

// A choice opens the new look in a circle from the switch that was used,
// where the browser can; elsewhere it simply changes.
function choose(theme, button) {
  if (theme === current()) return;
  try {
    localStorage.setItem('theme', theme);
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
  if (!document.startViewTransition || document.hidden || isPaused()) {
    set(theme);
    return;
  }
  const box = button.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  root.style.setProperty('--theme-x', `${x}px`);
  root.style.setProperty('--theme-y', `${y}px`);
  root.style.setProperty('--theme-r', `${Math.ceil(reach)}px`);
  root.classList.add('theme-swap');
  const swap = document.startViewTransition(() => set(theme));
  swap.ready.catch(() => {});
  swap.finished.catch(() => {}).then(() => root.classList.remove('theme-swap'));
}

function row(named) {
  const group = document.createElement('div');
  group.className = named ? 'theme theme--named' : 'theme';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Theme');
  THEMES.forEach((theme) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme__opt';
    button.dataset.themeSet = theme;
    button.innerHTML = `${icon(theme)}<span${named ? '' : ' class="visually-hidden"'}>${NAMES[theme]}</span>`;
    if (!named) button.title = NAMES[theme];
    button.addEventListener('click', () => choose(theme, button));
    group.append(button);
  });
  return group;
}

function stepper() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-cycle';
  button.dataset.themeNext = '';
  button.addEventListener('click', () => choose(following(current()), button));
  return button;
}

export function initTheme() {
  if (!THEMES.includes(root.dataset.theme)) root.dataset.theme = 'dark';

  // The home page: the row of three in the hero (one button, on a phone).
  // Every page: one button on the rail (the top bar on a narrow screen).
  document.querySelector('#top .box')?.append(row(false), stepper());
  const rail = document.querySelector('.nav.rail');
  rail?.insertBefore(stepper(), rail.querySelector('.nav__menu'));
  // Every page's menu: the row, with each look named.
  const menu = document.querySelector('[data-menu]');
  if (menu) {
    const line = document.createElement('div');
    line.className = 'menu__theme';
    line.append(row(true));
    menu.append(line);
  }
  reflect();

  // Another tab changed the look: follow it.
  window.addEventListener('storage', (event) => {
    if (event.key === 'theme' && THEMES.includes(event.newValue) && event.newValue !== current()) set(event.newValue);
  });

  // Paused, the snow is cleared away; it falls again with the rest.
  onMotion(() => weather(current()));

  // The snow waits for the page to settle before it starts.
  if (current() === 'xmas') quiet().then(() => weather('xmas'));
}
