// Contact's entrance. The first time the section is scrolled to, the invite,
// the address and the links arrive one after another, and the address
// decodes into place out of scrambled letters. The portrait below them suits
// up, once: the armour spreads out from the arc reactor when most of it is on
// screen, the end of what the hero only shows in part. On the wide layout live
// blocks build it (js/blocks.js); elsewhere, and wherever those cannot run, a
// mask opens over the picture (editions.css). The title keeps its own word
// rise (motion.js): splitting it into letters would cost it its kerning.
//
// GSAP and its ScrambleText plugin (the import map in index.html) are fetched
// only once Contact is near the screen. Without them, or when the section is
// already on screen as they arrive (a link to #contact), Contact simply
// stands as written.

import { wantsBlocks } from './capable.js';
import { CONTACT_EMAIL } from './config.js';
import { isPaused, onMotion } from './pause.js';

const REDUCE = window.matchMedia('not all');
// What the address is scrambled from: the characters an address is made of.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789@.';
const WIDE = window.matchMedia('(min-width: 1024px) and (min-height: 700px)'); // the portrait of blocks, as in index.html
const LEAST = 5; // px: the smallest block that still reads as one
const SUIT_TIME = 1800; // ms the blocks take to build the suit, as the mask does in css/editions.css
const STALL = 4000; // ms the suit waits for blocks still on their way, before the picture has it instead

export function initFinale() {
  const section = document.getElementById('contact');
  const address = section?.querySelector('.contact__address');
  const text = address?.querySelector('[data-contact-text]');
  const rows = section ? [...section.querySelectorAll('.contact__invite, .contact__email, .contact__links')] : [];
  if (REDUCE.matches || !('IntersectionObserver' in window)) return;
  suitUp(section?.querySelector('.contact__figure'));
  if (!address || !text || rows.length < 3) return;

  const stage = (gsap) => {
    if (section.getBoundingClientRect().top < window.innerHeight) return;
    gsap.set(rows, { opacity: 0, y: 18 });

    const play = () => {
      if (isPaused()) {
        gsap.set(rows, { clearProps: 'transform,opacity' });
        return;
      }
      // The scramble swaps letters of other widths in and out, so the address
      // holds its own width meanwhile and the Copy button beside it stays put.
      // A screen reader is given the real address throughout.
      text.style.width = `${text.getBoundingClientRect().width}px`;
      text.style.whiteSpace = 'nowrap';
      text.style.overflow = 'clip';
      address.setAttribute('aria-label', CONTACT_EMAIL);
      const settle = () => {
        text.textContent = CONTACT_EMAIL;
        text.style.width = '';
        text.style.whiteSpace = '';
        text.style.overflow = '';
        if (!text.getAttribute('style')) text.removeAttribute('style');
        address.removeAttribute('aria-label');
      };
      gsap.timeline({
        defaults: { duration: 0.7, ease: 'power3.out' },
        onComplete: () => gsap.set(rows, { clearProps: 'transform,opacity' }),
      })
        .to(rows, { opacity: 1, y: 0, stagger: 0.14 })
        .to(text, {
          duration: 1.1,
          ease: 'none',
          scrambleText: { text: CONTACT_EMAIL, chars: LETTERS, revealDelay: 0.3, speed: 0.4 },
          onComplete: settle,
        }, 0.14);
    };

    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      play();
    }, { rootMargin: '0px 0px -12% 0px' });
    seen.observe(rows[0]);
  };

  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    Promise.all([import('gsap'), import('gsap/ScrambleTextPlugin')]).then(([{ gsap }, { ScrambleTextPlugin }]) => {
      gsap.registerPlugin(ScrambleTextPlugin);
      stage(gsap);
    }).catch(() => {});
  }, { rootMargin: '1500px' });
  near.observe(section);
}

// The suit, held back until the figure is mostly on screen, then let out. A
// figure on screen as this runs stands suited as written. A link to #contact is
// not that case: the browser goes there later, so the suit is built. The
// classes have the picture do it; live blocks do it in their own canvas, and
// the picture under them is suited with them, so that it is right whenever
// they go.
function suitUp(figure) {
  if (!figure) return;
  const there = figure.getBoundingClientRect().top < window.innerHeight;
  let due = there; // the suit may come
  let canvas = null; // the blocks' own, from when they are asked for
  let blocks = null;
  let whole = false;
  let inView = false;
  let stall = 0;

  // They draw only while the suit is being built in plain sight.
  const attend = () => {
    if (due && !whole && inView && !document.hidden) blocks?.start();
    else blocks?.stop();
  };
  const finish = () => {
    if (!blocks || whole) return;
    whole = true;
    blocks.armed();
    attend();
    figure.classList.add('is-suited');
  };
  const suit = () => {
    due = true;
    if (!canvas) figure.classList.add('is-suited');
    // Still on their way, the blocks see that it is due. A download that never
    // ends must not keep the suit for good, so they are waited for only so long.
    if (canvas && !blocks) stall = setTimeout(drop, STALL);
    if (!blocks || whole) return;
    blocks.arm(SUIT_TIME).then(finish);
    attend();
  };
  // Back to the pictures, for good.
  const drop = () => {
    clearTimeout(stall);
    blocks?.destroy();
    canvas?.remove();
    blocks = null;
    canvas = null;
    delete figure.blocks;
    figure.classList.remove('is-blocks');
    figure.classList.add('is-armed');
    if (due) figure.classList.add('is-suited');
  };

  const build = async () => {
    const mine = document.createElement('canvas');
    mine.className = 'contact__blocks';
    mine.setAttribute('aria-hidden', 'true');
    figure.append(mine);
    canvas = mine;
    // Each layout has its own pictures, and only the wide one has blocks.
    WIDE.addEventListener('change', () => {
      if (!canvas) return;
      due = true;
      drop();
    }, { once: true });
    try {
      const [{ createBlocks }, { GRID, TILE }] = await Promise.all([import('./blocks.js'), import('./blocks-grid.js')]);
      if (canvas !== mine) return;
      const cell = figure.getBoundingClientRect().width / GRID.person.w;
      const made = await createBlocks({
        canvas: mine, box: () => figure.getBoundingClientRect(), ground: () => TILE, unit: Math.max(1, Math.ceil(LEAST / cell)), turns: false, onLost: drop,
      });
      if (canvas !== mine) {
        made?.destroy();
        return;
      }
      if (!made) {
        drop();
        return;
      }
      clearTimeout(stall);
      blocks = made;
      figure.blocks = made;
      figure.classList.add('is-blocks');
      attend();
      if (there || isPaused()) finish();
      else if (due) suit();
    } catch {
      // No script or no picture: the still has the suit, and there is nothing
      // for the visitor or the console to be told.
      if (canvas === mine) drop();
      return;
    }
    new ResizeObserver(() => {
      blocks?.resize();
      if (blocks?.pitch < LEAST) drop();
    }).observe(mine);
    new IntersectionObserver((entries) => {
      inView = entries.at(-1).isIntersecting;
      attend();
    }).observe(figure);
    document.addEventListener('visibilitychange', attend);
    onMotion(() => {
      if (isPaused()) finish();
    });
  };

  // A jump straight to Contact brings it near and on screen in one go, and the
  // two are then told in either order: whichever is first asks for the blocks.
  let asked = false;
  const ask = () => {
    if (!asked && wantsBlocks(WIDE.matches)) build();
    asked = true;
  };
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    ask();
  }, { rootMargin: '300px' });
  near.observe(figure);
  if (there) return;
  figure.classList.add('is-armed');
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    ask();
    suit();
  }, { threshold: 0.6 });
  seen.observe(figure);
}
