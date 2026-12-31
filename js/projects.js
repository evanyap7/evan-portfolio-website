// Projects: one chapter, one Mark per project (js/marks.js). Three have a
// stage of their own; the rest are rows in the index below the last of them.
// A screen without the track (a phone, a tablet) shows one Mark's sheet at a
// time, so there the other staged Marks are rows in the index too.
// Choosing a Mark, in the chapter's picker or the rail's, changes the words
// on the stage and the light sheet below it, and tells the suit (suit.js)
// which armour to assemble. The page marks itself `marks-on`; without this
// script the chapter shows Mark I, and the list of every project below it.

import { showDemo } from './demo.js';
import { hasChip } from './kitpick.js';
import { MARKS } from './marks.js';

// Which Mark each project's old card (#work-<slug>) belongs to, so a link to
// a project lands on its Mark.
const SLUGS = {
  'trading-agent': 0,
  chaperone: 1,
  'deck-builder': 2,
  valley: 3,
  'parallel-match': 4,
  'assistant-bot': 5,
  'website-revamp': 6,
  'research-agent': 7,
  'v-bay': 8,
  airborne: 9,
  kenacheck: 10,
  watchpartyyy: 11,
  others: 11,
};
// A role that opens with a result ("2nd place", "Top 5", "People’s Choice")
// is split into the result and the rest, so an index row can set it apart.
// The result is read from the role itself, so a project the updater adds or
// rewords needs nothing more.
const AWARD = /^(?:People’s Choice|Winner|Finalist|\d+(?:st|nd|rd|th) place|Top \d+(?: of \d+\+?)?(?: finalist)?)$/i;
export function award(role) {
  const [first, ...rest] = role.split(' · ');
  return rest.length && AWARD.test(first) ? [first, rest.join(' · ')] : [null, role];
}
// The Marks with a stage of their own, in the order the chapter shows them
// (`stage` in js/marks.js), and the rest, which the index below them lists.
const ALL = MARKS.map((p, i) => i);
const STAGED = ALL.filter((i) => MARKS[i].stage).sort((a, b) => MARKS[a].stage - MARKS[b].stage);
const ORDER = STAGED.length ? STAGED : ALL;
const MORE = ALL.filter((i) => !ORDER.includes(i));
const FIRST = ORDER[0];
const ROWS = ALL.filter((i) => i !== FIRST);
const LAST = MARKS.at(-1).mark;
const SWAP_MS = 230;

const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

export function initProjects() {
  const chapter = document.getElementById('work');
  const stage = chapter?.querySelector('.opener__stage');
  const name = document.getElementById('p-name');
  const marksBox = chapter?.querySelector('[data-marks]');
  if (!chapter || !stage || !name || !marksBox) return;

  const root = document.documentElement;
  const still = window.matchMedia('not all').matches;
  const narrow = window.matchMedia('(max-width: 1023px)');
  const phone = window.matchMedia('(max-width: 719px)');
  const $ = (id) => document.getElementById(id);
  const fig = chapter.querySelector('.opener__suit');
  const stats = [...chapter.querySelectorAll('.stat')];
  const swatches = [...chapter.querySelectorAll('.swatch i')];
  const art = $('p-art');
  const artImg = art?.querySelector('img');
  const paper = chapter.querySelector('.paper');
  const pinned = window.matchMedia('(min-width: 1024px) and (min-height: 700px)');
  const onTrack = () => root.classList.contains('marks-track');
  let current = FIRST;
  let swapTimer = 0;

  // A sheet's words: the line, the links, the points and the stack, found by
  // class so the track's copies (which carry no ids) fill the same way.
  const fill = (sheet, p) => {
    const head = sheet.querySelector('.paper__mark');
    if (head) head.textContent = `Mark ${p.mark}, ${p.name}`;
    sheet.querySelector('.paper__line').textContent = p.line.join('');
    sheet.querySelector('.paper__sub').textContent = p.sub;
    sheet.querySelector('.ctas').replaceChildren(...p.links.map(([text, href]) => {
      const a = el('a', `${text} `, 'cta');
      a.href = href;
      const arrow = el('span', '→');
      arrow.setAttribute('aria-hidden', 'true');
      a.append(arrow);
      return a;
    }));
    if (p.source) {
      const a = el('a', 'Source ', 'pill');
      a.href = p.source;
      a.target = '_blank';
      a.rel = 'noopener';
      const arrow = el('span', '↗');
      arrow.setAttribute('aria-hidden', 'true');
      a.append(arrow, el('span', ` for ${p.name} (opens in a new tab)`, 'visually-hidden'));
      sheet.querySelector('.ctas').append(a);
    }
    // The project itself, where there is a picture of it (`shot`, js/marks.js):
    // under the links, in the column that otherwise ends there. It is looked
    // for beside the links, not in the whole sheet: off the track the index's
    // rows are inside the sheet, each with a picture of its own.
    const links = sheet.querySelector('.ctas');
    links.parentElement.querySelector(':scope > .paper__shot')?.remove();
    if (p.shot) {
      const figure = el('figure', null, 'paper__shot');
      const img = el('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      const [width, height] = p.shot.size || [1440, 900];
      img.width = width;
      img.height = height;
      // A tall picture (a phone's screen) is set narrower than the column.
      figure.classList.toggle('paper__shot--tall', height > width);
      img.alt = p.shot.alt;
      img.src = `img/previews/${p.shot.file}`;
      figure.append(img, el('figcaption', p.shot.caption));
      links.after(figure);
    }
    // The way into the market game (`play`), after the picture. Its button
    // is found by js/market-open.js's one listener, so a copy works too.
    links.parentElement.querySelector(':scope > .paper__play')?.remove();
    if (p.play) {
      const play = el('div', null, 'paper__play');
      const button = el('button', 'Play the game', 'pill');
      button.type = 'button';
      button.dataset.marketOpen = '';
      play.append(el('p', p.play), button);
      (links.parentElement.querySelector(':scope > .paper__shot') ?? links).after(play);
    }
    sheet.querySelector('.points').replaceChildren(...p.rows.map(([head, body]) => {
      const li = el('li');
      li.append(el('h4', head), el('p', body));
      return li;
    }));
    const stack = sheet.querySelector('.stack');
    stack.replaceChildren(...p.stack.map((item) => el('li', item)));
    stack.hidden = !p.stack.length;
    // Where the Toolkit's filter has a chip for this project, the stack ends
    // in a link that lands there with the project picked (js/kitpick.js).
    if (hasChip(p.mark)) {
      const more = el('li', null, 'stack__more');
      const a = el('a', 'See these in my toolkit ');
      const arrow = el('span', '↓');
      arrow.setAttribute('aria-hidden', 'true');
      a.href = '#toolkit';
      a.dataset.kitpickFor = p.mark;
      a.append(arrow);
      more.append(a);
      stack.append(more);
    }
  };

  // The name fills the stage: one word across it, or a long name on two
  // lines. Never three: the size comes down until it holds to two.
  const fitName = () => {
    if (!stage.clientWidth) return;
    const cs = getComputedStyle(stage);
    const full = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    // Beside a demo (demo.js), on a wide screen, the name has the left of the
    // stage to itself: it is fitted to that, and a short name may stand
    // taller in it. A narrower screen puts the demo under the name.
    const beside = chapter.classList.contains('has-demo') && !narrow.matches;
    const w = beside ? Math.min(full, name.clientWidth) : full;
    // On a phone the name shares the first screen with the figures, so it
    // stays to two short lines.
    const h = phone.matches ? 108 : narrow.matches ? 168 : (stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) * 0.9;
    let lo = 32;
    let hi = Math.max(lo, Math.min(phone.matches ? 76 : 520, w * (beside ? 0.5 : 0.36)));
    for (let i = 0; i < 9; i += 1) {
      const mid = (lo + hi) / 2;
      name.style.fontSize = `${mid}px`;
      // Two lines of the name's own leading (0.84, editions.css) and a little slack.
      // Beside a demo the column is narrow, so a long name may take three.
      if (name.scrollWidth <= Math.ceil(w) + 1 && name.offsetHeight <= Math.min(h, mid * (beside ? 2.8 : 1.9))) lo = mid;
      else hi = mid;
    }
    name.style.fontSize = `${Math.floor(lo)}px`;
  };

  const render = (p) => {
    $('p-mark').textContent = `Mark ${p.mark} of ${LAST}`;
    const [won, rest] = award(p.role);
    $('p-role').replaceChildren(...(won ? [el('b', won), ' · '] : []), rest);
    name.textContent = p.name;
    stats.forEach((stat, i) => {
      const chip = p.chips[i];
      stat.hidden = !chip;
      if (chip) {
        stat.children[0].textContent = chip[0];
        stat.children[1].textContent = chip[1];
      }
    });
    $('p-blurb').textContent = p.blurb;
    $('p-paint').textContent = p.paint;
    // The stage's own way to the project: from the keyboard, the sheet's link
    // is a long way past the picker.
    const read = $('p-read');
    read.href = p.links[0][1];
    read.setAttribute('aria-label', `${p.links[0][0]}: ${p.name}`);
    chapter.style.setProperty('--suit', p.colours[0]);
    chapter.style.setProperty('--suit-2', p.colours[1] || p.colours[0]);
    if (swatches[1]) swatches[1].hidden = !p.colours[1];
    if (art && artImg) {
      art.hidden = !p.art;
      if (p.art) {
        const src = `img/art/${p.art.file}`;
        if (!artImg.src.endsWith(src)) artImg.src = src;
        artImg.style.objectPosition = p.art.focus || '';
      }
    }
    // On the track every Mark has its own sheet; otherwise the one sheet
    // shows the chosen Mark.
    if (!onTrack()) fill(paper, p);
    fig?.classList.toggle('nostill', !p.still);
    showDemo(p.mark);
    fitName();
  };

  // The line under a row's name is the project's own, from its card in the
  // list of every project; a Mark that holds two projects has both.
  const lineOf = (i) => Object.keys(SLUGS).filter((slug) => SLUGS[slug] === i)
    .map((slug) => document.querySelector(`#work-${slug} .work__line`)?.textContent.trim())
    .filter(Boolean).join(' ');

  // The index: one row per project below the last stage's sheet. The ones
  // with a stage are hidden on the track, where each has a sheet. A row opens in place to the words a sheet carries, and
  // (where the browser groups <details> by name) closes the one open before.
  const more = MORE.length ? el('section', null, 'more') : null;
  if (more) {
    more.id = 'more-work';
    more.setAttribute('aria-labelledby', 'more-title');
    const title = el('h3', 'More projects', 'more__title');
    title.id = 'more-title';
    title.tabIndex = -1;
    more.append(title, ...ROWS.map((i) => {
      const p = MARKS[i];
      const row = el('details', null, 'more__row');
      row.setAttribute('name', 'more-work');
      row.dataset.more = i;
      row.classList.toggle('more__row--staged', ORDER.includes(i));
      const summary = el('summary');
      const sign = el('span', null, 'more__sign');
      sign.setAttribute('aria-hidden', 'true');
      // What the project won leads its role, set apart from the rest.
      const [won, rest] = award(p.role);
      const role = el('span', null, 'more__role');
      if (won) role.append(el('span', won, 'more__award'), ' ');
      role.append(rest);
      summary.append(el('span', p.mark, 'more__mark'), el('span', p.name, 'more__name'), role, sign);
      const line = lineOf(i);
      if (line) summary.append(el('span', line, 'more__line'));
      // Opening a row closes the one open before it, which may be above: the
      // row the visitor pressed stays where it was on the screen.
      summary.addEventListener('click', (event) => {
        event.preventDefault();
        const top = summary.getBoundingClientRect().top;
        row.open = !row.open;
        window.scrollBy({ top: summary.getBoundingClientRect().top - top, behavior: 'instant' });
      });
      const lead = el('div', null, 'more__lead');
      lead.append(el('p', p.blurb, 'more__blurb'), el('p', null, 'paper__sub'), el('div', null, 'ctas'));
      const stack = el('ul', null, 'stack');
      stack.setAttribute('aria-label', 'Stack');
      const facts = el('div');
      facts.append(el('ol', null, 'points'), stack);
      const body = el('div', null, 'more__body');
      body.append(el('p', null, 'paper__line'), lead, facts);
      fill(body, p);
      row.append(summary, body);
      return row;
    }));
  }
  // Opens a project's row in the index and brings it to the top of the screen.
  const openRow = (i) => {
    const row = more?.querySelector(`[data-more="${i}"]`);
    if (!row) return;
    row.open = true;
    row.scrollIntoView({ behavior: 'instant', block: 'start' });
  };
  // The way to the index from the picker and from the rail. Instant: gliding
  // there down the track would pass every Mark on the way.
  const toIndex = [];
  const toMore = (full) => {
    const link = el('a');
    toIndex.push(link);
    link.href = '#more-work';
    if (full) link.append(el('b', `+${MORE.length}`), el('span', 'More projects'));
    else {
      link.textContent = `+${MORE.length}`;
      link.setAttribute('aria-label', `${MORE.length} more projects`);
    }
    link.addEventListener('click', (event) => {
      event.preventDefault();
      more.scrollIntoView({ behavior: 'instant', block: 'start' });
      more.querySelector('.more__title').focus({ preventScroll: true });
    });
    return link;
  };

  const pickers = [];
  // On a phone the picker scrolls sideways: bring the chosen chip into the
  // row's view, moving only the row, never the page.
  const reveal = (i) => {
    const chip = marksBox.querySelector(`button[data-mark="${i}"]`);
    if (!chip || marksBox.scrollWidth <= marksBox.clientWidth) return;
    const pad = parseFloat(getComputedStyle(marksBox).paddingLeft) || 0;
    const left = chip.offsetLeft - marksBox.offsetLeft - pad;
    const right = left + chip.offsetWidth + 2 * pad + 28;
    if (left < marksBox.scrollLeft) marksBox.scrollTo({ left, behavior: still ? 'auto' : 'smooth' });
    else if (right > marksBox.scrollLeft + marksBox.clientWidth) marksBox.scrollTo({ left: right - marksBox.clientWidth, behavior: still ? 'auto' : 'smooth' });
  };
  const select = (i, { instant = false } = {}) => {
    if (i === current) return;
    current = i;
    const p = MARKS[i];
    pickers.forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.mark) === i)));
    reveal(i);
    window.clearTimeout(swapTimer);
    chapter.classList.remove('swap');
    if (still || instant) render(p);
    else {
      chapter.classList.add('swap');
      swapTimer = window.setTimeout(() => {
        render(p);
        chapter.classList.remove('swap');
      }, SWAP_MS);
    }
    document.dispatchEvent(new CustomEvent('mark', { detail: { spec: p.spec, hue: p.hue, line: i * 40 } }));
  };

  const picker = (p, i, full) => {
    const button = el('button');
    button.type = 'button';
    button.dataset.mark = i;
    button.setAttribute('aria-pressed', String(i === current));
    if (full) button.append(el('b', p.mark), el('span', p.name));
    else {
      button.textContent = p.mark;
      button.setAttribute('aria-label', `Mark ${p.mark}, ${p.name}`);
    }
    pickers.push(button);
    return button;
  };

  // The track: on a screen that pins the opener, the chapter is read by
  // scrolling. Each Mark has a sheet; the opener shows the Mark whose sheet
  // comes next, and changes while a sheet covers it whole (editions.css).
  const sheets = [paper];
  const showSheet = (parts) => {
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      seen.unobserve(entry.target);
    }));
    parts.forEach((part) => seen.observe(part));
  };
  const build = () => {
    if (sheets.length > 1) return;
    let last = paper;
    // The index is not part of a sheet's pattern: setTrack puts it back.
    more?.remove();
    ORDER.slice(1).forEach((i) => {
      const p = MARKS[i];
      const sheet = paper.cloneNode(true);
      sheet.querySelector('.paper__all')?.remove();
      sheet.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
      sheet.classList.add('paper--more');
      fill(sheet, p);
      last.after(sheet);
      last = sheet;
      sheets.push(sheet);
    });
    const parts = sheets.slice(1).flatMap((sheet) => [...sheet.querySelectorAll('[data-reveal]')]);
    parts.forEach((part) => part.classList.remove('is-visible'));
    if ('IntersectionObserver' in window && !still) showSheet(parts);
    else parts.forEach((part) => part.classList.add('is-visible'));
  };
  // Each sheet is named for a screen reader; the opener's name changes as
  // the page scrolls, so it cannot stand for the sheet below it.
  const mark = el('h3', null, 'paper__mark visually-hidden');
  paper.prepend(mark);

  // The Mark on show: one past each sheet that has passed the middle of the
  // stretch where it covers the screen whole. A sheet is taller than the
  // screen (editions.css), so a quick scroll still swaps the Mark unseen.
  const follow = () => {
    if (!onTrack()) return;
    const vh = window.innerHeight;
    select(ORDER[sheets.slice(0, -1).filter((sheet) => {
      const r = sheet.getBoundingClientRect();
      return r.top <= (vh - r.height) / 2;
    }).length], { instant: true });
    // The rail keeps the Mark of the sheet being read until the next stage
    // has half the screen.
    const read = ORDER[sheets.slice(0, -1).filter((sheet) => sheet.getBoundingClientRect().bottom <= vh / 2).length];
    railMarks.forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.mark) === read)));
  };
  // While the index is read (it starts above the middle of the screen and
  // still fills its top quarter: closed, it is shorter than a tall screen),
  // the way to it is where the reader is: the rail lights it (editions.css)
  // in place of the last stage, which the opener, covered, still shows.
  let atMore = false;
  const markIndex = () => {
    const r = more?.getBoundingClientRect();
    const vh = window.innerHeight;
    const here = Boolean(r) && onTrack() && r.top <= vh / 2 && r.bottom > vh / 4;
    if (here === atMore) return;
    atMore = here;
    root.classList.toggle('at-more', here);
    toIndex.forEach((link) => (here ? link.setAttribute('aria-current', 'location') : link.removeAttribute('aria-current')));
  };
  // To a Mark on the track: the start of the moment its opener shows whole.
  const goTo = (i) => {
    const y = window.scrollY;
    const at = ORDER.indexOf(i);
    const top = at <= 0 ? chapter.getBoundingClientRect().top : sheets[at - 1].getBoundingClientRect().bottom + 2;
    // Instant, past the page's smooth scrolling: gliding there would show
    // every Mark on the way.
    window.scrollTo({ top: Math.round(top + y), behavior: 'instant' });
  };
  const choose = (i) => {
    // Said only for a choice: scrolling down the track changes Mark too.
    $('p-status').textContent = `Mark ${MARKS[i].mark}, ${MARKS[i].name}`;
    if (!onTrack()) return select(i);
    select(i, { instant: true });
    goTo(i);
  };
  const setTrack = () => {
    const on = pinned.matches && !still;
    const changed = on !== onTrack();
    if (changed) {
      if (on) build();
      root.classList.toggle('marks-track', on);
      fill(paper, MARKS[on ? ORDER[0] : current]);
    }
    // The index follows the last stage's sheet, as part of it: on the first
    // call too, when a screen without the track has nothing to change.
    const home = on ? sheets.at(-1) : paper;
    if (more && more.parentElement !== home) home.append(more);
    if (changed && on) follow();
    markIndex();
  };

  const toChapter = () => chapter.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });

  marksBox.append(...ORDER.map((i) => picker(MARKS[i], i, true)));
  if (more) marksBox.append(toMore(true));
  marksBox.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) choose(Number(button.dataset.mark));
  });
  const rail = document.querySelector('[data-rail-marks]');
  const railMarks = rail ? ORDER.map((i) => picker(MARKS[i], i, false)) : [];
  rail?.append(...railMarks);
  if (more) rail?.append(toMore(false));
  rail?.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    choose(Number(button.dataset.mark));
    if (!onTrack()) toChapter();
  });

  root.classList.add('marks-on');
  render(MARKS[current]);
  setTrack();
  pinned.addEventListener('change', setTrack);

  let queued = 0;
  window.addEventListener('scroll', () => {
    if (queued || !onTrack()) return;
    queued = window.requestAnimationFrame(() => {
      queued = 0;
      follow();
      markIndex();
    });
  }, { passive: true });

  // A link to one project (#work-<slug>) picks its Mark. The old cards are
  // hidden while the picker is on, so the chapter is what the link lands on.
  const land = () => {
    const slug = window.location.hash.match(/^#work-(.+)$/)?.[1];
    if (!slug || !(slug in SLUGS)) return;
    const i = SLUGS[slug];
    if (!ORDER.includes(i)) {
      window.requestAnimationFrame(() => openRow(i));
      return;
    }
    select(i, { instant: true });
    window.requestAnimationFrame(() => (onTrack() ? goTo(i) : chapter.scrollIntoView({ behavior: 'auto' })));
  };
  land();
  window.addEventListener('hashchange', land);

  // A resize can cross the width a demo needs, which moves the name.
  window.addEventListener('resize', () => {
    showDemo(MARKS[current].mark);
    fitName();
  });
  document.fonts?.ready.then(fitName);

  // Into a project's page by a view transition (figures.css pairs the
  // names): where that page's title is the Mark's own name, the name on
  // screen becomes it as the page changes. Only a name the reader can see is
  // handed over: an open row's in the index, or the stage's own while no
  // sheet covers it. The trading case study's title is a sentence, and Other
  // builds has two pages, so theirs simply change.
  const opener = chapter.querySelector('.opener');
  const seen = (node, within) => {
    const r = node.getBoundingClientRect();
    if (!r.width || r.bottom <= 0 || r.top >= window.innerHeight) return false;
    const y = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
    return within.contains(document.elementFromPoint(r.left + r.width / 2, y));
  };
  let handed = null;
  window.addEventListener('pageswap', (event) => {
    if (!event.viewTransition) return;
    const to = event.activation?.entry?.url;
    const slug = to ? new URL(to).pathname.match(/\/work\/([a-z0-9-]+)\.html$/)?.[1] : null;
    const i = slug ? MARKS.findIndex((p) => p.links.length === 1 && p.links[0][1] === `work/${slug}.html`) : -1;
    if (i < 0) return;
    const row = more?.querySelector(`[data-more="${i}"]`);
    const node = row?.open && seen(row.querySelector('.more__name'), row) ? row.querySelector('.more__name')
      : current === i && opener && seen(name, opener) ? name : null;
    if (!node) return;
    node.style.viewTransitionName = `t-${slug}`;
    handed = node;
  });
  // Back on this page from the browser's cache, the name is its own again.
  window.addEventListener('pageshow', () => {
    handed?.style.removeProperty('view-transition-name');
    handed = null;
  });
}
