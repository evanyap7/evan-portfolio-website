// "Beat the market" (js/market-game.js) opens in a window over the page from
// any "Play the game" button ([data-market-open]): one in the hero on a wide
// screen, and one on the Trading System's sheet (projects.js). The game is
// optional, so the game itself (its maths and interface) is fetched only
// when a button is pressed or a replay link (/?seed=8231) is opened. The
// window is built once and kept: closing it and opening it again keeps the
// market and its attempts.

// Where the bar chart and the same lesson are, if the game cannot load.
const CASE_STUDY = 'case-studies/trading-agent.html';

let made = null;   // the window, once asked for: a promise, so two quick presses share one
let opener = null; // the button that opened it, which has focus back as it closes

// Whether a press on the window landed on its backdrop: a press on the
// backdrop is a press on the dialog itself, outside its own box.
const outside = (dialog, event) => {
  const r = dialog.getBoundingClientRect();
  return event.target === dialog
    && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom);
};

async function build() {
  const [{ parseSeed, newSeed }, { createGame }] = await Promise.all([
    import('./market-math.js'),
    import('./market-game.js'),
  ]);
  const game = createGame({ seed: parseSeed(window.location.search) ?? newSeed() });

  const dialog = document.createElement('dialog');
  dialog.className = 'market-window';
  dialog.setAttribute('aria-labelledby', game.querySelector('.market__title').id);
  const close = document.createElement('button');
  close.className = 'pill market-window__close';
  close.type = 'button';
  close.dataset.marketClose = '';
  close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  dialog.append(close, game);

  // A backdrop press closes it, but only one that began there too: a slider
  // dragged out past the window's edge ends with a click on the dialog.
  let downOutside = false;
  dialog.addEventListener('pointerdown', (event) => { downOutside = outside(dialog, event); });
  dialog.addEventListener('click', (event) => {
    if (downOutside && outside(dialog, event)) dialog.close();
    downOutside = false;
  });
  // Back, or any other change of the address's #, moves the page behind the
  // window, so the window closes with it.
  window.addEventListener('hashchange', () => {
    if (dialog.open) dialog.close();
  });
  // Escape, the button, the backdrop and Back all end here. The event comes on
  // the next frame, so a window opened again before then keeps the page held.
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.documentElement.classList.remove('market-open');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });

  document.body.append(dialog);
  return dialog;
}

const theWindow = () => {
  made ??= build().catch((error) => {
    made = null;
    throw error;
  });
  return made;
};

const show = (dialog) => {
  if (dialog.open) return;
  // The page behind is held still (glide.js leaves the wheel alone then),
  // and keeps the width its scrollbar took, so nothing moves sideways.
  const root = document.documentElement;
  root.style.setProperty('--scrollbar', `${window.innerWidth - root.clientWidth}px`);
  root.classList.add('market-open');
  // A closing dialog may hand focus back to whatever had it as it opened,
  // before the close handler can (Chrome does). Where a press does not focus
  // its button (Safari and Firefox on a Mac, or a script's click), that
  // could be the hero's button from an earlier visit, and a focused hero
  // brings itself into view (js/deck.js), scrolling the page away. So the
  // button that was pressed has focus as the window opens. (A replay link
  // has none.)
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  dialog.showModal();
};

export function initMarket() {
  // Only the home page has a way in (the hero's button is in the HTML, the
  // sheet's is added by projects.js before this runs).
  if (!document.querySelector('[data-market-open]')) return;

  // Without this script neither button shows.
  document.querySelectorAll('[data-market-open][hidden]').forEach((button) => { button.hidden = false; });

  // One listener for every button, so a sheet's button made later works too.
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-market-open]');
    if (!button) return;
    opener = button;
    theWindow().then(show, () => window.location.assign(CASE_STUDY));
  });

  // A replay link opens the game on its market. Anything that looks like a
  // number is loaded and judged by parseSeed; a market it refuses opens nothing.
  const asked = new URLSearchParams(window.location.search).get('seed');
  if (!asked || !/^\d+$/.test(asked)) return;
  import('./market-math.js')
    .then(({ parseSeed }) => parseSeed(window.location.search) !== null && theWindow().then(show))
    .catch(() => {
      // A replay link that cannot load leaves the page as it is.
    });
}
