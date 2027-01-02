import { CONTACT_EMAIL } from './config.js';

// The copy button beside the address in Contact. When the
// clipboard refuses (an older browser, or a page without focus) it selects
// the address instead, so it can be copied by hand.

export function initCopy() {
  const button = document.querySelector('[data-copy]');
  const address = document.querySelector('.contact__address');
  const status = document.querySelector('[data-copy-status]');
  if (!button || !address) return;

  let timer = 0;
  const say = (label, message) => {
    // The longer words keep to the width "Copy" has, with less room at each side: a
    // button that grew dropped to a line of its own, or came up to the suit beside it.
    button.style.width = getComputedStyle(button).width;
    button.textContent = label;
    if (status) status.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = 'Copy';
      button.style.width = '';
      if (status) status.textContent = '';
    }, 2000);
  };

  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      say('Copied', 'Email address copied');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(address.querySelector('[data-contact-text]') ?? address);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      say('Selected', 'Email address selected');
    }
  });
}
