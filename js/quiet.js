// A quiet moment for heavy work (building the 3D suit): a frame has just been
// drawn and the page has not scrolled for a beat, so a stall lands where
// nothing on screen is moving rather than in the middle of a swipe.

const CALM = 180; // ms without a scroll

let lastScroll = -Infinity;
window.addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true, capture: true });

export function quiet() {
  return new Promise((resolve) => {
    const check = () => {
      const wait = CALM - (performance.now() - lastScroll);
      if (wait > 0) setTimeout(check, wait);
      else requestAnimationFrame(() => setTimeout(resolve, 0));
    };
    check();
  });
}
