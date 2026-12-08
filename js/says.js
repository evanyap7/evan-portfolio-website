// A face that speaks when it is pressed (E.G.O's, on its page): the words in
// its `data-says` show in the bubble it controls for a moment, and a screen
// reader is told them. Pressed again while they show, they are said again.
const HOLD_MS = 2600;

export function initSays() {
  document.querySelectorAll('button[data-says]').forEach((button) => {
    const bubble = document.getElementById(button.getAttribute('aria-controls'));
    if (!bubble) return;
    let timer = 0;
    button.addEventListener('click', () => {
      window.clearTimeout(timer);
      // Emptied and filled again, so the words are announced each time and
      // the bubble's entrance (project.css) starts over.
      bubble.textContent = '';
      bubble.classList.remove('is-saying');
      void bubble.offsetWidth;
      bubble.textContent = button.dataset.says;
      bubble.classList.add('is-saying');
      // The words stay while the bubble fades; hidden, it is read by no one.
      timer = window.setTimeout(() => bubble.classList.remove('is-saying'), HOLD_MS);
    });
  });
}
