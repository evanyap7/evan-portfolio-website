// A project page's place among the Marks (css/project.css, css/rail.css).
//
// The page names its Mark on <body data-mark>. From the Marks themselves this
// writes the line beside the way back ("Mark VIII of IX" and its paint, as
// the Projects chapter on the home page shows them) and the rail's short
// list: each Mark with a stage of its own, then the rest as one link, with
// the one this page belongs to lit. Each staged Mark links to its own page,
// so the rail goes from project to project. All of it is read from
// js/marks.js, so a new Mark changes every page's count without an edit.

import { MARKS } from './marks.js';

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};

export function initPageMark() {
  const key = document.body.dataset.mark;
  if (!key) return;
  const at = MARKS.findIndex((p) => p.mark.toLowerCase() === key);
  if (at < 0) return;
  const here = MARKS[at];

  const line = document.querySelector('[data-page-mark]');
  if (line) {
    const paint = el('span', null, 'project__paint');
    here.colours.forEach((colour) => {
      const dot = el('i');
      dot.style.background = colour;
      dot.setAttribute('aria-hidden', 'true');
      paint.append(dot);
    });
    paint.append(here.paint);
    line.replaceChildren(el('span', `Mark ${here.mark} of ${MARKS.at(-1).mark}`), paint);
  }

  const rail = document.querySelector('[data-rail-marks]');
  if (!rail) return;
  const staged = MARKS.filter((p) => p.stage).sort((a, b) => a.stage - b.stage);
  const rest = MARKS.length - staged.length;
  const links = staged.map((p) => {
    const a = el('a', p.mark);
    a.href = `/${p.links[0][1]}`;
    a.setAttribute('aria-label', `Mark ${p.mark}, ${p.name}`);
    if (p === here) a.setAttribute('aria-current', 'page');
    return a;
  });
  if (rest > 0) {
    const more = el('a', `+${rest}`);
    more.href = '/#more-work';
    more.setAttribute('aria-label', `${rest} more projects`);
    if (!here.stage) more.setAttribute('aria-current', 'location');
    links.push(more);
  }
  rail.replaceChildren(...links);
}
