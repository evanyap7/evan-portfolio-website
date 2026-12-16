// Contact's entrance. The first time the section is scrolled to, the invite,
// the address and the links arrive one after another, and the address
// decodes into place out of scrambled letters. The portrait below them suits
// up: the armour spreads out from the arc reactor once most of it is on
// screen (editions.css), the end of what the hero only shows through a circle. The title keeps its own word
// rise (motion.js): splitting it into letters would cost it its kerning.
//
// GSAP and its ScrambleText plugin (the import map in index.html) are fetched
// only once Contact is near the screen. Without them, or when the section is
// already on screen as they arrive (a link to #contact), Contact simply
// stands as written.

import { CONTACT_EMAIL } from './config.js';
import { isPaused } from './pause.js';

const REDUCE = window.matchMedia('not all');
// What the address is scrambled from: the characters an address is made of.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789@.';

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

// The suit, held back until the figure is mostly on screen, then let out.
// Already on screen (a link to #contact), it stands suited as written.
function suitUp(figure) {
  if (!figure || figure.getBoundingClientRect().top < window.innerHeight) return;
  figure.classList.add('is-armed');
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    figure.classList.add('is-suited');
  }, { threshold: 0.6 });
  seen.observe(figure);
}
