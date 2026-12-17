// First: it says whether motion is paused before anything starts.
import { initPause } from './pause.js';
import { initAbout } from './about.js';
import { CONTACT_EMAIL } from './config.js';
import { initCopy } from './contact.js';
import { initCount } from './count.js';
import { initDeck } from './deck.js';
import { initFinale } from './finale.js';
import { initFx } from './fx.js';
import { initGate } from './gate.js';
import { initGlide } from './glide.js';
import { initHelmet } from './helmet.js';
import { initHud } from './hud.js';
import { initIndex } from './index.js';
import { initKit } from './kit.js';
import { initKitPick } from './kitpick.js';
import { initLab } from './lab.js';
import { initMarket } from './market-open.js';
import { initMenu } from './menu.js';
import { initMotion } from './motion.js';
import { initPageMark } from './pagemark.js';
import { initProjects } from './projects.js';
import { initReactor } from './reactor.js';
import { initReveal } from './reveal.js';
import { initSays } from './says.js';
import { initSuit } from './suit.js';
import { initTheme } from './theme.js';

// Every page loads this one script. Each part looks for its own markup and
// does nothing on a page without it.

function applyContactEmail() {
  document.querySelectorAll('[data-contact-link]').forEach((link) => {
    link.href = `mailto:${CONTACT_EMAIL}`;
  });
  document.querySelectorAll('[data-contact-text]').forEach((node) => {
    node.textContent = CONTACT_EMAIL;
  });
}

// The project diagrams are drawn finished in the HTML, so the player is only
// fetched once one is near the screen, and never with reduced motion.
// Browsers that cannot animate `scale` and `translate` keep the still.
function initReels() {
  const reels = document.querySelectorAll('[data-reel]');
  if (!reels.length || !('animate' in Element.prototype)) return;
  if (!window.CSS?.supports('scale', '1')) return;
  if (window.matchMedia('not all').matches) return;

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    import('./reel.js').then(({ startReels }) => startReels(reels));
  }, { rootMargin: '200px' });

  reels.forEach((reel) => observer.observe(reel));
}

// iOS Safari shows :active (the press feedback in css/layout.css) only where
// a touch listener is. Passive, so it never holds up a scroll.
document.addEventListener('touchstart', () => {}, { passive: true });

initGate();
initLab();
initHud();
applyContactEmail();
initMenu();
// After the menu: the switch adds its row to it.
initTheme();
// After the theme: its button stands beside each switch.
initPause();
initIndex();
initKit();
initKitPick();
initCount();
initCopy();
initReveal();
initSays();
initPageMark();
initAbout();
initReactor();
initMotion();
initFx();
initHelmet();
// The suit listens for the picker's choice, so it is set up first: a link to
// one project picks its Mark as the picker starts.
initSuit();
initProjects();
// After the projects: the Trading System's sheet has a button that opens the game.
initMarket();
initDeck();
initGlide();
initReels();
initFinale();
