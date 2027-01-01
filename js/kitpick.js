// The Toolkit's project filter: a chip per project above the tools. Picking
// one brings the tools that project used to the front of each row and lets
// the rest step back; picking it again, or Everything, puts the list back.
// A chosen project also offers a link up to its Mark in Projects, and with a
// mouse, resting on a tool marks the chips of the projects that used it. The
// way back is in Projects: a sheet's stack ends in a link (js/projects.js
// adds it where `hasChip` says the project has a chip) that lands here with
// that project picked.
//
// The filter itself is plain DOM and works alone. GSAP (the import map in
// index.html) is fetched only once the Toolkit is near the screen and only
// adds the motion: its Flip plugin glides each tool from where it was to
// where it lands, across the wrapped lines, and the section plays in the
// first time it is scrolled to. If GSAP never arrives the filter still
// filters, at once.
//
// Nothing here is new content. A project's tools are the stack it lists in
// js/marks.js, matched to the Toolkit's names below.

import { MARKS } from './marks.js';

const REDUCE = window.matchMedia('not all');
const WIDE = window.matchMedia('(min-width: 720px)');
const FINE = window.matchMedia('(hover: hover) and (pointer: fine)');

// A stack entry, as marks.js words it, and the Toolkit tool it means. Entries
// that read the same in both need no line here. An entry that names a teammate
// (Parallel Match's MCP server) is theirs, so it is left unmatched on purpose.
const SAME_AS = {
  'Claude': 'Claude API',
  'Gemini (voice notes)': 'Google Gemini',
  'Groq (gpt-oss-120b) with Gemini fallback': 'Google Gemini',
  'Google Cloud Pub/Sub': 'Google Cloud',
  'Gmail and Sheets APIs': 'Gmail, Calendar and Sheets APIs',
  'Vanilla JavaScript': 'JavaScript',
  'Three.js (WebGL)': 'Three.js',
  'Vercel serverless functions': 'Vercel',
  'Financial modelling in Excel': 'Excel and Sheets',
  'Node': 'Node.js',
};

// A project gets a chip only if it lights up at least this many tools.
const ENOUGH = 3;

const nameOf = (item) => item.textContent.trim().replace(/\s+/g, ' ');

// The Marks that have a chip, by numeral, once the filter is up.
const chipMarks = new Set();
export const hasChip = (mark) => chipMarks.has(mark);

// A link to a project (#work-<slug>, the name of its page) picks its Mark in
// Projects: js/projects.js listens for it.
const hrefOf = (mark) => {
  const slug = mark.links?.[0]?.[1].match(/([^/]+)\.html$/)?.[1];
  return slug ? `#work-${slug}` : null;
};

export function initKitPick() {
  const picker = document.querySelector('[data-kitpick]');
  const section = picker?.closest('section');
  const chips = picker?.querySelector('.kitpick__chips');
  const all = picker?.querySelector('[data-kitpick-all]');
  const figure = picker?.querySelector('[data-kitpick-count]');
  const rest = picker?.querySelector('[data-kitpick-rest]');
  const status = picker?.querySelector('[data-kitpick-status]');
  const go = picker?.querySelector('[data-kitpick-go]');
  if (!section || !chips || !all || !figure || !rest || !status) return;

  // Each row of tools, with its tools in the order the page wrote them.
  const rows = [...section.querySelectorAll('.rows > div')].flatMap((row) => {
    const list = row.querySelector('.tools');
    return list ? [{ row, label: row.querySelector('dt'), list, order: [...list.children] }] : [];
  });
  const items = rows.flatMap((row) => row.order);
  const known = new Set(items.map(nameOf));
  const total = items.length;

  const projects = MARKS
    .map((mark) => ({
      mark: mark.mark,
      name: mark.name,
      href: hrefOf(mark),
      tools: new Set(mark.stack.map((entry) => SAME_AS[entry] || entry).filter((tool) => known.has(tool))),
    }))
    .filter((project) => project.tools.size >= ENOUGH);
  // With no project to pick, the lone Everything chip would filter nothing.
  if (!projects.length) {
    picker.hidden = true;
    return;
  }

  const buttons = [all, ...projects.map((project) => {
    const button = document.createElement('button');
    const mark = document.createElement('span');
    button.className = 'kitpick__chip';
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    mark.className = 'kitpick__mark';
    mark.textContent = project.mark;
    button.append(mark, project.name);
    button.addEventListener('click', () => pick(project, button));
    chips.append(button);
    return button;
  })];
  all.addEventListener('click', () => pick(null, all));
  figure.textContent = String(total);
  projects.forEach((project) => chipMarks.add(project.mark));

  // A link elsewhere on the page that names a Mark (data-kitpick-for) lands
  // on the Toolkit with that project picked. The jump is instant: gliding
  // there from Projects would pass every Mark on the way. On a phone the
  // Toolkit is unfolded first.
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-kitpick-for]');
    const i = link ? projects.findIndex((project) => project.mark === link.dataset.kitpickFor) : -1;
    if (i < 0) return;
    event.preventDefault();
    const toggle = section.querySelector('[data-kit-toggle]');
    if (toggle && !toggle.hidden && toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
    window.history.pushState(null, '', `#${section.id}`);
    section.scrollIntoView({ behavior: 'instant' });
    const button = buttons[i + 1];
    if (button.getAttribute('aria-pressed') !== 'true') pick(projects[i], button);
    button.focus({ preventScroll: true });
  });

  // The same link pressed twice changes no hash, so the Mark is asked for
  // again by hand.
  go?.addEventListener('click', (event) => {
    if (window.location.hash !== go.hash) return;
    event.preventDefault();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

  // With a mouse, resting on a tool marks the chips of the projects that
  // used it. The tools are not controls, so a keyboard has nothing to rest
  // on here: it reads the same thing by picking a project.
  if (FINE.matches) {
    const mark = (event, on) => {
      const item = event.target.closest?.('.tools li');
      if (!item || item.contains(event.relatedTarget)) return;
      const tool = nameOf(item);
      projects.forEach((project, i) => {
        if (project.tools.has(tool)) buttons[i + 1].classList.toggle('is-hit', on);
      });
    };
    section.addEventListener('pointerover', (event) => mark(event, true));
    section.addEventListener('pointerout', (event) => mark(event, false));
  }

  let motion = null; // set once GSAP has arrived
  let intro = null;
  let glide = null;
  const shown = { value: total };

  function pick(project, button) {
    // A second press on the chosen project goes back to everything.
    if (project && button.getAttribute('aria-pressed') === 'true') {
      pick(null, all);
      return;
    }
    // A pick during the entrance ends it; one made while the last is still
    // gliding starts from wherever the tools are now.
    intro?.progress(1);
    glide?.kill();
    buttons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    if (chips.scrollWidth > chips.clientWidth) button.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    const state = motion?.Flip.getState(items, { props: 'opacity' });
    let on = 0;
    rows.forEach(({ row, list, order }) => {
      const used = order.filter((item) => !project || project.tools.has(nameOf(item)));
      const unused = order.filter((item) => !used.includes(item));
      list.append(...used, ...unused);
      used.forEach((item) => item.classList.remove('is-off'));
      unused.forEach((item) => item.classList.add('is-off'));
      row.classList.toggle('is-empty', !used.length);
      on += used.length;
    });

    if (go) {
      go.hidden = !project?.href;
      if (project?.href) go.href = project.href;
    }
    rest.textContent = project ? ` of ${total} tools, in ${project.name}` : ' tools';
    status.textContent = project ? `Showing ${on} of ${total} tools, used in ${project.name}.` : `Showing all ${total} tools.`;
    if (!motion) {
      shown.value = on;
      figure.textContent = String(on);
      return;
    }
    const { gsap, Flip } = motion;
    glide = Flip.from(state, {
      duration: 0.7,
      ease: 'power3.inOut',
      stagger: { amount: 0.14 },
      props: 'opacity',
      onComplete: () => gsap.set(items, { clearProps: 'transform,opacity' }),
    });
    gsap.to(shown, {
      value: on,
      duration: 0.6,
      ease: 'power2.out',
      snap: { value: 1 },
      overwrite: true,
      onUpdate: () => { figure.textContent = String(shown.value); },
    });
  }

  // The section plays in the first time it is scrolled to: the chips, then
  // each row's label, then its tools. Opacity only, never `visibility`, so
  // the Tab key still finds the chips before they have played in. Not on a
  // phone, where the Toolkit is folded behind its button, and not if the
  // picker is already on screen when GSAP arrives (a link to #toolkit).
  function enter(gsap) {
    if (!WIDE.matches || picker.getBoundingClientRect().top < window.innerHeight) return;
    const parts = [picker.querySelector('.kitpick__head'), ...buttons, ...items, ...rows.map((row) => row.label)];
    intro = gsap.timeline({
      paused: true,
      defaults: { ease: 'power3.out' },
      onComplete: () => {
        gsap.set(parts, { clearProps: 'transform,opacity' });
        intro = null;
      },
    });
    intro
      .from(parts[0], { opacity: 0, duration: 0.4 })
      .from(buttons, { opacity: 0, y: 14, duration: 0.5, stagger: 0.045 }, 0.05);
    rows.forEach(({ label, order }, i) => {
      const at = 0.25 + i * 0.09;
      intro
        .from(label, { opacity: 0, x: -14, duration: 0.5 }, at)
        .from(order, { opacity: 0, y: 16, duration: 0.55, stagger: 0.025 }, at + 0.05);
    });
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      intro?.play();
    }, { rootMargin: '0px 0px -18% 0px' });
    observer.observe(picker);
  }

  if (REDUCE.matches || !('IntersectionObserver' in window)) return;
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    Promise.all([import('gsap'), import('gsap/Flip')]).then(([{ gsap }, { Flip }]) => {
      gsap.registerPlugin(Flip);
      motion = { gsap, Flip };
      enter(gsap);
    }).catch(() => {});
  }, { rootMargin: '1500px' });
  near.observe(section);
}
