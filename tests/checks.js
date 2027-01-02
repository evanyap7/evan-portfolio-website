// Checks the portfolio against its spec. Each check gets the window of the
// page loaded in an iframe of a set size, and the iframe itself, and returns
// a list of { name, pass, detail }. run.js decides which checks run where.

const WIDE = 1024;
// The sections in page order. The hero is the dark ground; the rest are
// sheets laid over it.
const SECTIONS = ['top', 'about', 'work', 'experience', 'toolkit', 'contact'];
const CARDS = ['kenacheck', 'trading-agent', 'chaperone', 'deck-builder', 'valley', 'parallel-match', 'assistant-bot', 'website-revamp', 'research-agent', 'v-bay', 'airborne', 'watchpartyyy', 'others'];
// The Mark each old card link (#work-<slug>) picks in the Projects picker
// (js/projects.js), and the Mark shown first.
const MARK_OF = {
  'trading-agent': 0, chaperone: 1, 'deck-builder': 2, valley: 3,
  'parallel-match': 4, 'assistant-bot': 5, 'website-revamp': 6, 'research-agent': 7,
  'v-bay': 8, airborne: 9, kenacheck: 10, watchpartyyy: 11,
  others: 11,
};
const FIRST_MARK = 0;
// The Marks with a stage of their own (`stage` in js/marks.js), in the order
// the chapter shows them. Every other Mark is a row in the index below them.
const STAGED = [0, 1, 5];
// The drawing-set palette (paper, desk, ink, accent) and the pastels before it.
const OLD_COLOURS = /#(fafaf7|e6e5e0|111214|4f5156|6c6e72|2541e6|ffb7d5|ffd98e|a9ddff|b9f2df|ff8fb1|ffe446|cdf5e6|ff9fb6|3a4a86|9b3158)\b|rgba\(17,\s*18,\s*20|rgba\(37,\s*65,\s*230/i;

const result = (name, pass, detail = '') => ({ name, pass: Boolean(pass), detail: String(detail) });
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const shown = (el) => {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};
// Where his head is in the portrait, as shares of the figure's box, and that
// box for a figure on the page. The same for the cutout and its blocks.
const HEAD = { x: 0.3557, y: 0.006, w: 0.3307, h: 0.409 };
const headOf = (box) => {
  const left = box.left + box.width * HEAD.x;
  const top = box.top + box.height * HEAD.y;
  const width = box.width * HEAD.w;
  const height = box.height * HEAD.h;
  return { left, top, width, height, right: left + width, bottom: top + height };
};
// What the hero's words keep clear of. On the wide layout that is the head, as
// the shoulders fade out behind the words there; elsewhere the whole portrait.
const portraitOf = (win) => (win.innerWidth >= WIDE && win.innerHeight >= 700
  ? headOf(win.document.querySelector('#top .hero__figure').getBoundingClientRect())
  : win.document.querySelector('#top .hero__portrait').getBoundingClientRect());
const until = async (test, ms) => {
  for (let t = 0; t < ms && !test(); t += 100) await wait(100);
  return test();
};
// The page has drawn a frame, and whatever it does on that frame is done; false
// if none came in `ms`. The CI runner draws 3D in software and can go many
// seconds without a frame while timers still run, so a check of something the
// page does on a frame waits for the frame, not for a length of time.
const drawn = (win, ms = 60000) => Promise.race([
  new Promise((done) => { win.requestAnimationFrame(() => setTimeout(() => done(true))); }),
  wait(ms).then(() => false),
]);
// The same as `until`, for something the page works towards a frame at a time
// (ink draining): it gives up only once `ms` have passed and `frames` have
// been drawn, so a runner that draws one frame a second gets its frames. A
// page that has stopped drawing is given up on after `most` ms.
const untilDrawn = async (win, test, ms, frames, most = 90000) => {
  const start = Date.now();
  for (let n = 0; !test(); n += 1) {
    const spent = Date.now() - start;
    if ((spent >= ms && n >= frames) || spent >= most) break;
    await drawn(win, most - spent);
  }
  return test();
};
// Whether this browser can run the hero's ink: WebGL2 that can draw into a
// float buffer (the same test as js/ink.js makes).
const canInk = (win) => {
  const gl = win.document.createElement('canvas').getContext('webgl2');
  const able = Boolean(gl && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')));
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return able;
};
// Whether the hero shows its live blocks here: the wide layout, and a graphics
// card to draw them (the same test as js/capable.js makes).
const canBlocks = (win) => {
  if (win.innerWidth < WIDE || win.innerHeight < 700) return false;
  const gl = win.document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const drawer = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'software';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(drawer);
};
// The game's window has shut and the page is let go. Chrome sends a dialog's
// `close` on the next frame, and the hero brings itself into view a frame
// after it has focus (js/deck.js), so this waits for frames too.
const letGo = async (win, dialog) => {
  const shut = await until(() => !dialog.open && !win.document.documentElement.classList.contains('market-open'), 60000);
  await drawn(win);
  return shut;
};
// A colour as [r, g, b, alpha], read back through a probe, so a token in any
// form the browser resolves to rgb (hsl, a name) gives its numbers.
const colourOf = (win, value) => {
  const probe = win.document.createElement('i');
  probe.style.color = value;
  win.document.body.append(probe);
  const parts = win.getComputedStyle(probe).color.match(/[\d.]+/g).map(Number);
  probe.remove();
  return [...parts.slice(0, 3), parts[3] ?? 1];
};
// WCAG's relative luminance of [r, g, b], and the contrast of two colours.
const relativeLuminance = ([r, g, b]) => [r, g, b]
  .map((c) => c / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrastRatio = (a, b) => {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Six sections in story order, one h1, and headings that never skip a level.
export function structure(win) {
  const ids = [...win.document.querySelectorAll('main > section')].map((section) => section.id).join(',');
  return [result('six sections in story order', ids === SECTIONS.join(','), ids)];
}

export function headings(win) {
  const levels = [...win.document.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName[1]));
  const skips = levels.filter((level, i) => i > 0 && level > levels[i - 1] + 1);
  return [
    result('one h1', levels.filter((level) => level === 1).length === 1 && levels[0] === 1, levels.join('')),
    result('headings never skip a level', skips.length === 0, levels.join('')),
  ];
}

// The drawing set and the rounds before it are gone.
export function removed(win) {
  const doc = win.document;
  const gone = [
    '.sheet', '.sheet__label', '.sheet__next', '.ticks', '.bar__index', '[data-where-n]', '.titleblock',
    '.mark', '.mark__stroke', '.ambient', '.project__row', '.project__panel', '.project__icons', '.others__icons',
    '.keyboard', '.marquee', '[data-kinetic]', '[data-shader]', '[data-tabs]', '.chip', '.credentials',
    '[data-wave]', '.wave', '.tag img',
    // The stage the arc reactor had in the hero, and its colour cells. (The
    // reactor itself is back, in About: see aboutSelf.)
    '.hero__stage', '[data-hue]', '.cells', '#top [data-reactor]',
  ];
  const files = ['sheets.css', 'keyboard.css', 'marquee.css', 'hero.css', 'sections.css', 'contact.css', 'motion.css', 'reactor.css'];
  const hrefs = [...doc.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.getAttribute('href'));
  const scripts = win.performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => /\/(lean|work|wave)\.js/.test(name));
  const blurred = [...doc.querySelectorAll('body *')].filter((el) => {
    const style = win.getComputedStyle(el);
    return (style.backdropFilter && style.backdropFilter !== 'none') || (style.webkitBackdropFilter && style.webkitBackdropFilter !== 'none');
  });
  const fonts = [...doc.querySelectorAll('link[rel="stylesheet"]')].some((link) => /switzer|Fragment\+Mono/i.test(link.href));
  return [
    ...gone.map((selector) => result(`removed: ${selector}`, !doc.querySelector(selector))),
    result('removed: old stylesheets', !hrefs.some((href) => files.some((file) => href.endsWith(file))), hrefs.join(' ')),
    result('removed: lean.js, work.js, wave.js and the reactor scripts', scripts.length === 0, scripts.join(' ')),
    result('removed: Switzer and Fragment Mono', !fonts),
    result('no backdrop-filter', blurred.length === 0, `${blurred.length} elements`),
  ];
}

// Measured against the visible width (no scrollbar), so a few px of sideways overflow still counts.
export function overflow(win) {
  const root = win.document.documentElement;
  return [result('no horizontal scroll', root.scrollWidth <= root.clientWidth, `scroll ${root.scrollWidth} vs client ${root.clientWidth}`)];
}

export function fonts(win) {
  const loaded = [...win.document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replace(/"/g, ''));
  return ['Instrument Sans', 'Satoshi']
    .map((family) => result(`${family} loaded`, loaded.includes(family), [...new Set(loaded)].join(', ')));
}

// Below 1024px, every control a thumb needs is at least 44 × 44. The diagram
// pause button is 32px drawn with a 48px hit area (a pseudo-element), so
// it is measured by that area.
export function targets(win) {
  if (win.innerWidth >= WIDE) return [];
  const selector = '.nav a, .nav button, .menu a, .pill, .work__card, .box__nav a, .hero__proof a, .marks button, .marks a, .more__row summary, .kitpick__chip, .stack__more a, .cta, [data-copy], .contact__address, .back, .next, .footer a';
  // Layout sizes, so a rise animation's transform mid-flight cannot round a
  // 44px pill down to 43.99.
  const small = [...win.document.querySelectorAll(selector)].filter(shown).filter((el) => el.offsetWidth < 44 || el.offsetHeight < 44);
  const toggles = [...win.document.querySelectorAll('.reel__toggle')].filter(shown).filter((el) => {
    const after = win.getComputedStyle(el, '::after');
    const grow = -parseFloat(after.top) * 2;
    const box = el.getBoundingClientRect();
    return box.width + grow < 44 || box.height + grow < 44;
  });
  return [result('tap targets at least 44px', small.length + toggles.length === 0,
    [...small, ...toggles].map((el) => {
      return `${el.textContent.trim().slice(0, 24) || el.className} ${el.offsetWidth}×${el.offsetHeight}`;
    }).join(' | '))];
}

// No paper, desk or pastel colour survives in a stylesheet or a diagram,
// and the page is near-black.
export function palette(win) {
  const doc = win.document;
  let css = '';
  [...doc.styleSheets].forEach((sheet) => {
    try {
      if (sheet.href && !sheet.href.startsWith(win.location.origin)) return;
      css += [...sheet.cssRules].map((rule) => rule.cssText).join('\n');
    } catch {
      // A cross-origin sheet (the fonts) cannot be read; it holds no colours.
    }
  });
  const stale = [...doc.querySelectorAll('svg [fill], svg [stroke]')]
    .filter((el) => OLD_COLOURS.test(`${el.getAttribute('fill')} ${el.getAttribute('stroke')}`));
  const match = css.match(OLD_COLOURS);
  return [
    result('stylesheets use only the new palette', !match, match?.[0] ?? ''),
    result('diagrams use only the new palette', stale.length === 0, `${stale.length} old colours`),
    result('page background is near-black', (() => {
      const [r, g, b] = win.getComputedStyle(doc.body).backgroundColor.match(/[\d.]+/g).map(Number);
      return Math.max(r, g, b) <= 16;
    })(), win.getComputedStyle(doc.body).backgroundColor),
  ];
}

// Every text grey passes 4.5:1 on every surface it sits on, computed from
// the tokens: the four greys on the ink sheets, their bands and the head of
// a card; the titanium paper sheets' greys and accent on the paper, and
// their dark pills; and the focus ring at 3:1 on both.
export function contrast(win) {
  const doc = win.document;
  const rgb = (value) => colourOf(win, value).slice(0, 3);
  const ratio = (a, b) => contrastRatio(rgb(a), rgb(b));
  const tokens = (el) => {
    const style = win.getComputedStyle(el);
    return (name) => style.getPropertyValue(name).trim();
  };
  const out = [];
  const pair = (label, fg, bg, min) => {
    const value = ratio(fg, bg);
    out.push(result(`${label} at least ${min}:1`, value >= min, `${fg} on ${bg}: ${value.toFixed(2)}:1`));
  };

  const dark = tokens(doc.documentElement);
  const surfaces = ['--bg', '--grey-900', '--grey-850', '--card-top'];
  ['--text', '--text-2', '--muted', '--dim'].forEach((fg) => {
    surfaces.forEach((bg) => pair(`${fg} on ${bg}`, dark(fg), dark(bg), 4.5));
  });
  pair('focus ring on --bg', dark('--focus'), dark('--bg'), 3);
  pair('focus ring on --card-top', dark('--focus'), dark('--card-top'), 3);
  pair('solid pill text', dark('--bg'), dark('--text'), 4.5);

  const sheet = doc.querySelector('.slab--paper');
  if (!sheet) return [...out, result('paper sheets present', false)];
  const paper = tokens(sheet);
  ['--text', '--text-2', '--muted', '--dim', '--accent'].forEach((fg) => pair(`paper ${fg}`, paper(fg), paper('--bg'), 4.5));
  pair('paper solid pill text', paper('--bg'), paper('--text'), 4.5);
  pair('paper focus ring', paper('--focus'), paper('--bg'), 3);
  // The sheets alternate as designed: About, Experience and Contact on paper,
  // Toolkit and the Projects chapter on ink.
  const papers = [...doc.querySelectorAll('main > .slab--paper')].map((s) => s.id).join(',');
  out.push(result('paper sheets are About, Experience and Contact', papers === 'about,experience,contact', papers));
  const painted = rgb(win.getComputedStyle(doc.getElementById('contact')).backgroundColor).join(',');
  out.push(result('Contact is painted in the paper', painted === rgb(paper('--bg')).join(','), painted));
  return out;
}

// Visitor-facing text has no em dashes: the body, the title and the meta.
export function emDash(win) {
  const doc = win.document;
  const meta = [...doc.querySelectorAll('meta[content]')].map((m) => m.content).join(' ');
  const text = `${doc.title} ${meta} ${doc.body.textContent} ${[...doc.querySelectorAll('[aria-label], [alt]')].map((el) => el.getAttribute('aria-label') ?? el.getAttribute('alt')).join(' ')}`;
  const found = text.match(/.{0,24}—.{0,24}/);
  return [result('no em dashes', !found, found?.[0] ?? '')];
}

// About me (js/about.js): no photo; it opens with what he studies, does and is
// looking for; the statement is whole and inks in fully once scrolled to; the
// creed is there in Evan's words; the reactor fires a pulse when pressed and let
// go; a tapped guitar string rings, then comes to rest.
export async function aboutSelf(win) {
  const doc = win.document;
  const about = doc.getElementById('about');
  const say = about?.querySelector('[data-say]');
  const core = about?.querySelector('[data-reactor]');
  const hit = core?.querySelector('[data-reactor-hit]');
  const strings = about?.querySelector('[data-strings]');
  if (!say || !hit || !strings) return [result('About: its parts are there', false, 'missing')];
  const words = [...say.querySelectorAll('span')];
  const text = say.textContent.replace(/\s+/g, ' ').trim();

  say.scrollIntoView({ behavior: 'instant', block: 'start' });
  await wait(150);
  const inked = words.every((word) => win.getComputedStyle(word).opacity === '1');

  core.scrollIntoView({ behavior: 'instant', block: 'center' });
  await wait(100);
  const press = (type) => hit.dispatchEvent(new win.PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: 0, clientY: 0 }));
  press('pointerdown');
  await wait(120);
  press('pointerup');
  const pulsed = Boolean(core.querySelector('.reactor__wave'));
  const settled = await until(() => !core.querySelector('.reactor__wave'), 4000);

  strings.scrollIntoView({ behavior: 'instant', block: 'center' });
  // The strum on first sight rings out before one string is tapped.
  const atRest = () => [...strings.querySelectorAll('path')].every((path) => !path.getAttribute('d').includes('Q'));
  await wait(200);
  await until(atRest, 6000);
  // Tapped with the sound off: a pluck that could not sound is kept, and any
  // later press plays it once the page has had a real gesture (each progress
  // read by tests/ci.mjs counts as one). The note under the strings then takes
  // a second line on a 320px screen, and moves a page being measured by then.
  strings.parentElement.querySelector('[data-strings-sound]')?.click();
  win.localStorage.removeItem('strings-sound');
  const box = strings.getBoundingClientRect();
  strings.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
  const rang = await until(() => !atRest(), 1000);
  const rested = await until(atRest, 6000);

  // The one photograph in About is the team's. It is lazy, so it is
  // scrolled to and waited for before it is measured.
  const photos = [...about.querySelectorAll('img:not(.reactor__poster)')];
  const photo = photos[0];
  photo?.scrollIntoView({ behavior: 'instant', block: 'center' });
  const photoLoaded = Boolean(photo) && await until(() => photo.complete && photo.naturalWidth > 0, 4000);
  const photoBox = photo?.getBoundingClientRect();

  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  const first = about.querySelector('.about')?.firstElementChild;
  return [
    result('About: it opens with what he studies, where he works and what he is looking for', Boolean(first?.matches('.about__now')) && ['SUTD', 'Univers', 'internships'].every((word) => first.textContent.includes(word)), first?.textContent.slice(0, 60) ?? 'missing'),
    result('About: one photo, the team’s, loaded, described and in its own proportions', photos.length === 1 && Boolean(photo?.closest('.about__team')) && photoLoaded && photo.alt.trim().length > 20
      && Math.abs(photoBox.width / photoBox.height - photo.naturalWidth / photo.naturalHeight) < 0.02 && photoBox.left >= -1 && photoBox.right <= doc.documentElement.clientWidth + 1,
      `${photos.length} images, loaded ${photoLoaded}, drawn ${Math.round(photoBox?.width ?? 0)}×${Math.round(photoBox?.height ?? 0)}`),
    result('About: the statement is whole, a word to a span', text.startsWith('I build things because I love solving problems.') && words.length === text.split(' ').length, `${words.length} spans: ${text}`),
    result('About: scrolled to, the statement is fully inked', inked, words.map((word) => win.getComputedStyle(word).opacity).join(' ')),
    result('About: the creed is in his words', about.querySelector('.about__creed')?.textContent.trim() === 'I love Jesus, and everything I have is from Him.', about.querySelector('.about__creed')?.textContent ?? 'missing'),
    result('About: the reactor fires a pulse when pressed and let go, and settles', pulsed && settled && hit.getAttribute('aria-label')?.length > 10 && about.querySelector('.reactor__poster')?.getAttribute('alt') === '', `pulsed ${pulsed}, settled ${settled}`),
    result('About: a tapped string rings, then comes to rest', strings.querySelectorAll('path').length === 6 && rang && rested, `rang ${rang}, rested ${rested}`),
    result('About: its drawings are hidden from a screen reader', [strings, ...about.querySelectorAll('.glyph')].every((el) => el?.getAttribute('aria-hidden') === 'true')),
  ];
}

// The strings' sound (js/strum.js). Each string's ring is at its note of the
// G chord, dies away and closes on silence; six strings struck hard together
// are heard and do not clip (rendered offline, through the same nodes the
// page uses); and a pluck on a page that has not been clicked makes no sound
// and asks for the click.
export async function stringsSound(win) {
  const { NOTES, sustain, ring, board, voice } = await import('../js/strum.js');
  const rate = 44100;
  const rms = (data, from, to) => {
    let sum = 0;
    for (let n = from; n < to; n += 1) sum += data[n] * data[n];
    return Math.sqrt(sum / (to - from));
  };
  // The period that best lines a stretch of the ring up with itself, to a
  // fraction of a sample.
  const pitch = (data, hz) => {
    const from = Math.round(rate * 0.2);
    const span = 8192;
    const match = (lag) => {
      let sum = 0;
      for (let n = from; n < from + span; n += 1) sum += data[n] * data[n + lag];
      return sum;
    };
    const near = rate / hz;
    let best = 0;
    let top = -Infinity;
    for (let lag = Math.floor(near * 0.94); lag <= Math.ceil(near * 1.06); lag += 1) {
      const value = match(lag);
      if (value > top) { top = value; best = lag; }
    }
    const [a, b, c] = [match(best - 1), top, match(best + 1)];
    return rate / (best + (a - c) / (2 * (a - 2 * b + c)));
  };

  const rings = NOTES.map((hz, i) => ring(rate, hz, sustain(i), i + 1));
  const off = rings.map((data, i) => Math.abs(1200 * Math.log2(pitch(data, NOTES[i]) / NOTES[i])));
  const sane = rings.every((data) => data.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
  const fades = rings.map((data) => rms(data, Math.floor(data.length * 0.9), data.length) / rms(data, 0, Math.floor(data.length * 0.1)));
  const ends = rings.map((data) => Math.abs(data[data.length - 1]));

  const ctx = new OfflineAudioContext(2, rate * 3, rate);
  const out = board(ctx);
  rings.forEach((data, i) => {
    const buffer = ctx.createBuffer(1, data.length, rate);
    buffer.getChannelData(0).set(data);
    voice(ctx, out, buffer, NOTES[i], 0.5, 1, 0.05 + (5 - i) * 0.012);
  });
  const mix = (await ctx.startRendering()).getChannelData(0);
  let peak = 0;
  for (let n = 0; n < mix.length; n += 1) peak = Math.max(peak, Math.abs(mix[n]));
  const loud = rms(mix, Math.round(rate * 0.05), Math.round(rate * 1.05));
  const quietBefore = rms(mix, 0, Math.round(rate * 0.04));

  const strings = win.document.querySelector('[data-strings]');
  const say = win.document.querySelector('[data-strings-say]');
  const ask = win.document.querySelector('[data-strings-ask]');
  if (!strings || !say || !ask) return [result('strings: the note that asks for a click is there', false, 'missing')];
  strings.scrollIntoView({ behavior: 'instant', block: 'center' });
  await wait(200);
  const box = strings.getBoundingClientRect();
  strings.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
  await until(() => strings.dataset.sound, 2000);
  const state = strings.dataset.sound;
  // A made-up event is no click, so here the page is still locked; opened by
  // hand and clicked first, the same pluck is heard instead.
  const told = state === 'locked' ? say.hidden && !ask.hidden : state === 'on' && !say.hidden && ask.hidden;

  // The switch under the strings: off silences them and takes the prompt
  // away, on answers with a strum, and the choice is kept. The frames share
  // one storage, so the choice is put back to on whatever happens.
  const button = win.document.querySelector('[data-strings-sound]');
  const label = button?.querySelector('[data-strings-sound-text]');
  const atRest = () => [...strings.querySelectorAll('path')].every((path) => !path.getAttribute('d').includes('Q'));
  const reads = () => `${label?.textContent} ${button?.dataset.sound}`;
  let switched = { starts: reads(), shown: Boolean(button) && !button.hidden && button.offsetHeight >= 44 };
  try {
    if (button && label) {
      button.click();
      await wait(150);
      switched.off = reads() === 'Sound off off' && win.localStorage.getItem('strings-sound') === 'off' && strings.dataset.sound === 'off' && !say.hidden && ask.hidden;
      await until(atRest, 6000);
      strings.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: box.left + box.width / 2, clientY: strings.getBoundingClientRect().top + 60 }));
      await wait(600);
      switched.quiet = strings.dataset.sound === 'off' && ask.hidden;
      await until(atRest, 6000);
      button.click();
      switched.on = reads() === 'Sound on on' && win.localStorage.getItem('strings-sound') === null;
      switched.strums = await until(() => strings.querySelectorAll('path[d*="Q"]').length >= 3, 1500);
      await until(atRest, 7000);
    }
  } finally {
    win.localStorage.removeItem('strings-sound');
  }
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [
    result('strings: each rings at its note of the G chord, within 5 cents', NOTES.length === 6 && off.every((cents) => cents < 5), off.map((cents) => cents.toFixed(1)).join(' ')),
    result('strings: each ring dies away and closes on silence', sane && fades.every((left) => left < 0.03) && ends.every((last) => last < 0.001), `left ${fades.map((left) => left.toFixed(3)).join(' ')}, last ${ends.map((last) => last.toFixed(4)).join(' ')}`),
    result('strings: six struck hard together are heard, and stay well under full volume', peak < 0.6 && loud > 0.04 && quietBefore < 0.001, `peak ${peak.toFixed(3)}, rms ${loud.toFixed(3)}, before ${quietBefore.toFixed(4)}`),
    result('strings: unclicked, a pluck is silent and the note asks for a click; clicked, it sounds', told, `state ${state}, say hidden ${say.hidden}, ask hidden ${ask.hidden}`),
    result('strings: a 44px switch under them reads Sound on', switched.shown && switched.starts === 'Sound on on', `${switched.starts}, shown ${switched.shown}`),
    result('strings: switched off, a pluck asks for nothing and the choice is kept; switched on, they strum', switched.off && switched.quiet && switched.on && switched.strums, JSON.stringify(switched)),
  ];
}

// How many Marks js/marks.js holds. tests/ci.mjs reads that file in Node and
// passes the count as /tests/?marks=N, so the harness never imports site code
// at load. Opened by hand without it, the count is read from the file then,
// inside the one check that needs it.
async function markCount() {
  const given = Number(new URLSearchParams(globalThis.location?.search ?? '').get('marks'));
  if (Number.isInteger(given) && given > 0) return given;
  try {
    return (await import('../js/marks.js')).MARKS.length;
  } catch {
    return NaN;
  }
}

// The Projects chapter: one h2 titled Projects, a picker with one button per
// Mark in js/marks.js and one pressed, the Mark's name whole on its stage, and
// the light sheet's link to the project's page, which exists.
export async function opener(win) {
  const doc = win.document;
  const expected = await markCount();
  const title = doc.getElementById('work-title');
  const buttons = [...doc.querySelectorAll('#work .marks button')];
  const pressed = buttons.filter((b) => b.getAttribute('aria-pressed') === 'true');
  // On the track a staged Mark has its own sheet, so its row steps out;
  // elsewhere only the first Mark, which the stage opens on, has no row.
  const rows = [...doc.querySelectorAll('#more-work .more__row')].filter(shown).length;
  const due = expected - (doc.documentElement.classList.contains('marks-track') ? STAGED.length : 1);
  const stage = doc.querySelector('#work .opener__stage');
  const name = doc.getElementById('p-name');
  const role = doc.getElementById('p-role');
  const cta = doc.querySelector('#work .paper .cta');
  const code = cta ? await win.fetch(cta.href, { cache: 'no-store' }).then((response) => response.status, () => 0) : 0;
  const s = stage?.getBoundingClientRect();
  const n = name?.getBoundingClientRect();
  // The suit's canvas reaches past the suit, over the figures and the demo
  // beside it, so they stand above it (or the code it forms from crosses them).
  const layer = (el) => Number(win.getComputedStyle(el).zIndex) || 0;
  const suit = stage?.querySelector('.opener__suit');
  const beside = [...(stage?.querySelectorAll('.stat, .opener__demo') ?? [])].filter(shown);
  const under = beside.filter((el) => layer(el) <= layer(suit));
  // From 720px up the picker is one row of every Mark, however many there are
  // (below that it is a sideways-scrolling row of chips).
  const tops = [...new Set(buttons.map((b) => b.offsetTop))];
  const oneRow = win.innerWidth >= 720
    ? [result('Projects: every staged Mark in the picker on one row', buttons.length > 0 && tops.length === 1, `${buttons.length} marks on ${tops.length} row(s), tops ${tops.join(',')}`)]
    : [];
  return [
    ...oneRow,
    result('Projects: one chapter, titled Projects', title?.tagName === 'H2' && title.textContent.trim() === 'Projects' && Boolean(title.closest('#work')), title?.textContent),
    result('Projects: every staged Mark in the picker, one pressed', buttons.map((b) => b.dataset.mark).join(',') === STAGED.join(',') && pressed.length === 1, `marks ${buttons.map((b) => b.dataset.mark).join(',')}, ${pressed.length} pressed`),
    result('Projects: every other Mark is a row in the index', rows === due, `${rows} rows for ${expected} marks, ${due} due`),
    result('Projects: the Mark\'s name sits whole on its stage', Boolean(s && n) && n.left >= s.left - 1 && n.right <= s.right + 1 && name.scrollWidth <= name.clientWidth + 1,
      n ? `name ${Math.round(n.left)}–${Math.round(n.right)} in stage ${Math.round(s.left)}–${Math.round(s.right)}` : 'missing'),
    result('Projects: the figures and the demo stand over the suit\'s canvas, not under it', Boolean(suit) && under.length === 0, `${beside.length} beside the suit, ${under.length} under it`),
    result('Projects: the sheet links to a project page that exists', code === 200, cta?.getAttribute('href')),
    result('Projects: Evan\'s part in the Mark is on its stage', Boolean(role) && shown(role) && role.textContent.trim() !== '' && role.scrollWidth <= role.clientWidth + 1, role?.textContent),
  ];
}

// The old cards stay in the page as the list of every project: what shows
// without the picker's script, and where #work-… ids still live. Each is one
// link to a page that exists, named by its title.
export async function workCards(win) {
  const doc = win.document;
  const cards = [...doc.querySelectorAll('#work .work__card')];
  const ids = cards.map((card) => card.id.replace('work-', '')).join(',');
  const list = doc.querySelector('#work .paper__all');
  const picking = doc.documentElement.classList.contains('marks-on');
  const out = [
    result('the list of every project hides while the picker runs', Boolean(list) && (!picking || !shown(list)), picking ? 'picker on' : 'no picker'),
    result('every work card, in order', ids === CARDS.join(','), ids),
    result('cards hold no nested links or buttons', cards.every((card) => !card.querySelector('a, button'))),
    result('cards hold a counting figure', cards.every((card) => card.querySelector('.work__figure [data-count]'))),
  ];
  const named = cards.every((card) => {
    const title = card.querySelector('h3')?.textContent.trim();
    const label = (card.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => doc.getElementById(id)?.textContent.trim()).join(' ');
    return title && label.startsWith(title);
  });
  out.push(result('each card is named by its title', named));
  const codes = await Promise.all(cards.map((card) => win.fetch(card.href, { cache: 'no-store' }).then((response) => response.status, () => 0)));
  out.push(result('each card opens a page that exists', codes.every((code) => code === 200), codes.join(' ')));
  return out;
}

// The project pages and the case study: the way back and the next project,
// which leads on to another project page that exists.
export async function projectPage(win) {
  const doc = win.document;
  const back = doc.querySelector('main .back');
  const next = doc.querySelector('main .next');
  const code = next ? await win.fetch(next.href, { cache: 'no-store' }).then((response) => response.status, () => 0) : 0;
  // The head's field is painted out past its own box, up behind the way
  // back. A positioned head would paint it over that link, and no hit test
  // sees paint, so the cause is what is checked.
  const head = doc.querySelector('.project__head');
  const placed = head ? win.getComputedStyle(head).position : 'missing';
  const out = [
    result('page: link back to all work', back?.getAttribute('href') === '/#work'),
    result('page: the head is not positioned, so its field stays behind the way back', placed === 'static', placed),
    result('page: next project exists', code === 200, next?.getAttribute('href')),
    result('page: big figures or none', [...doc.querySelectorAll('.stats dd')].every((dd) => dd.querySelector('[data-count]'))),
  ];
  // The page wears the home page's rail (css/rail.css): docked from the
  // start, Projects lit, and under the sections the Marks (js/pagemark.js),
  // the one this page belongs to lit. A wide screen has it down the left
  // edge, clear of the page's column; a narrow one along the top, with the
  // menu. Nothing in the row above the head is positioned either.
  const rail = doc.querySelector('header.nav.rail');
  const wide = win.innerWidth >= WIDE;
  const marks = [...doc.querySelectorAll('[data-rail-marks] a')];
  const lit = marks.filter((a) => a.hasAttribute('aria-current'));
  await until(() => rail && win.getComputedStyle(rail).translate === 'none', 1500);
  const box = rail?.getBoundingClientRect();
  const column = doc.querySelector('main.project')?.getBoundingClientRect();
  const stands = Boolean(rail) && shown(rail) && win.getComputedStyle(rail).visibility === 'visible'
    && (wide ? box.left === 0 && box.height >= win.innerHeight - 1 && column.left >= box.right
      : box.top === 0 && box.width >= win.innerWidth - 20 && shown(rail.querySelector('[data-menu-button]')) && (back?.getBoundingClientRect().top ?? 0) >= box.bottom);
  const codes = await Promise.all(marks.map((a) => win.fetch(a.href, { cache: 'no-store' }).then((response) => response.status, () => 0)));
  const line = doc.querySelector('[data-page-mark]');
  const mark = doc.body.dataset.mark?.toUpperCase();
  const top = doc.querySelector('.project__top');
  const resumes = [...doc.querySelectorAll('a[href*="resume/"]')].filter((a) => shown(a) && win.getComputedStyle(a).visibility === 'visible' && a.getBoundingClientRect().top < win.innerHeight);
  const flat = Boolean(top) && [top, ...top.children].every((node) => win.getComputedStyle(node).position === 'static');
  out.push(
    result('page: the rail is its navigation, docked from the start', stands, box ? `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}, column from ${Math.round(column?.left ?? -1)}` : 'missing'),
    result('page: the rail lights Projects', rail?.querySelector('.nav__links a[aria-current="true"]')?.getAttribute('href') === '/#work'),
    result('page: the rail lists the Marks, this page’s lit, each a page that exists', marks.length >= 2 && lit.length === 1 && codes.every((code) => code === 200),
      `${marks.map((a) => a.textContent).join(' ')}; lit ${lit.map((a) => a.textContent).join(' ')}; ${codes.join(' ')}`),
    result('page: nothing in the row above the head is positioned', flat),
    result('page: the first screen has the resume once, in the rail', resumes.length === 1 && Boolean(resumes[0].closest('.nav.rail')), `${resumes.length}`),
    result('page: the head ends with its Mark and its paint', Boolean(line) && shown(line) && line === doc.querySelector('.project__head')?.lastElementChild && new RegExp(`^Mark ${mark} of [IVX]+`).test(line.textContent) && line.querySelectorAll('.project__paint i').length >= 1,
      line?.textContent),
  );
  // The first line of the head is where it was, what it won and when: over the
  // title, bold, in the page's full ink.
  const lead = doc.querySelector('.project__head > .label');
  const name = doc.querySelector('.project__head > h1');
  const ink = lead && win.getComputedStyle(lead);
  out.push(result('page: over the title, in full ink, where it was and what it won',
    Boolean(lead && name) && shown(lead) && lead === lead.parentElement.firstElementChild
      && lead.getBoundingClientRect().bottom <= name.getBoundingClientRect().top
      && Number(ink.fontWeight) >= 600 && ink.color === win.getComputedStyle(name).color,
    lead ? `${lead.textContent}; weight ${ink.fontWeight}, ${ink.color}` : 'missing'));
  // The dots between its parts are drawn to the left of each part and cut at
  // the label's edge, so no line of it starts or ends with one.
  const parts = [...(lead?.children ?? [])];
  const opening = parts.filter((part, i) => i > 0 && part.getBoundingClientRect().top > parts[i - 1].getBoundingClientRect().top + 4);
  out.push(result('page: a dot stands only between two parts on one line of that label',
    parts.length > 1 && !lead.textContent.includes('·') && ink.overflowX === 'clip'
      && parts.slice(1).every((part) => win.getComputedStyle(part, '::before').content.includes('·'))
      && opening.every((part) => Math.abs(part.getBoundingClientRect().left - lead.getBoundingClientRect().left) < 1),
    `${parts.length} parts, ${opening.length + 1} lines, overflow ${ink?.overflowX}`));
  // css/project.css keeps the paints by numeral, so a reordered Mark can leave
  // a page in another project's colour: compare it with the Mark's own swatch.
  const paintOf = (value) => {
    const probe = doc.createElement('i');
    probe.style.color = value;
    doc.body.append(probe);
    const colour = win.getComputedStyle(probe).color;
    probe.remove();
    return colour;
  };
  const swatch = line?.querySelector('.project__paint i');
  const own = win.getComputedStyle(doc.body).getPropertyValue('--suit').trim();
  const onward = doc.querySelector('a.next[data-mark]');
  const target = onward && await win.fetch(onward.href, { cache: 'no-store' }).then((response) => response.text(), () => '');
  const targetMark = target?.match(/<body[^>]*data-mark="([ivx]+)"/)?.[1];
  out.push(
    result('page: its colour is its own Mark’s paint', Boolean(swatch && own) && paintOf(own) === win.getComputedStyle(swatch).backgroundColor, `--suit ${own || 'unset'}, swatch ${swatch?.style.background}`),
    result('page: the link onward carries the numeral of the page it opens', Boolean(onward) && onward.dataset.mark === targetMark, `${onward?.dataset.mark}, opens ${targetMark}`),
  );
  // Who it is by and where to see it, before any figures: the head carries
  // the links the write-up ends with, the first one solid. Below the write-up,
  // when Evan is free, with the resume and an email link.
  const hrefs = (selector) => [...doc.querySelectorAll(selector)].map((a) => a.getAttribute('href')).join(' ');
  const foot = hrefs('.project__body .links a, .case__links a');
  const heads = [...doc.querySelectorAll('.project__head .project__links a')];
  const first = doc.querySelector('.project__head .stats');
  const by = doc.querySelector('.project__head .project__by');
  const above = (node) => !first || Boolean(node.compareDocumentPosition(first) & win.Node.DOCUMENT_POSITION_FOLLOWING);
  const hire = doc.querySelector('main .hire');
  const pills = [...(hire?.querySelectorAll('a.pill') ?? [])];
  out.push(
    result('page: the head says who it is by', Boolean(by) && shown(by) && /Evan Yap/.test(by.textContent) && above(by), by?.textContent.trim()),
    result('page: the links at the end are in the head too, the first one solid', hrefs('.project__head .project__links a') === foot
      && heads.every((a, i) => shown(a) && above(a) && a.classList.contains('pill--solid') === (i === 0)), `${heads.length} in the head; ${foot || 'none at the end'}`),
    result('page: after the write-up, when Evan is free, with the resume and an email link', Boolean(hire) && shown(hire)
      && /Part-time or remote from Feb 2027, full-time from Aug 2027\./.test(hire.textContent) && Boolean(hire.compareDocumentPosition(next) & win.Node.DOCUMENT_POSITION_FOLLOWING)
      && pills.length === 2 && pills[0].pathname.endsWith('.pdf') && pills[1].protocol === 'mailto:', pills.map((a) => a.textContent.trim()).join(' | ')),
  );
  // A face that speaks (js/says.js): pressed, its words show in its bubble.
  const face = doc.querySelector('button[data-says]');
  if (face) {
    const bubble = doc.getElementById(face.getAttribute('aria-controls'));
    face.click();
    const said = await until(() => bubble?.textContent === face.dataset.says && win.getComputedStyle(bubble).visibility === 'visible', 1000);
    out.push(result('page: its face says its words when pressed', said, bubble?.textContent));
  }
  return out;
}

// Diagram notes are large enough to read: the smallest renders at least 9px
// from 1280px wide, 8px from 1024px and 7px below.
export function figureText(win) {
  const doc = win.document;
  const min = win.innerWidth >= 1280 ? 9 : win.innerWidth >= WIDE ? 8 : 7;
  const notes = [...doc.querySelectorAll('.reel__text--note')].filter((text) => text.getBBox().width > 0);
  if (!notes.length) return [];
  const sizes = notes.map((text) => parseFloat(win.getComputedStyle(text).fontSize) * text.ownerSVGElement.getScreenCTM().a);
  const smallest = Math.min(...sizes);
  return [result(`diagram notes at least ${min}px`, smallest >= min - 0.05, `${smallest.toFixed(1)}px`)];
}

// Experience carries the honours after the roles, each tier under its own
// heading (awards, the scholarship, certificates, schooling), and Toolkit has
// no tabs: its project filter (kitPick, below) is a row of toggle buttons
// over the one list.
export function honours(win) {
  const doc = win.document;
  const shelf = doc.querySelector('#experience [data-shelf]');
  const tiers = [...(shelf?.querySelectorAll('.honours__tier') ?? [])];
  const names = tiers.map((h) => h.textContent.trim()).join(',');
  const ids = tiers.map((h) => h.closest('[id]')?.id).join(',');
  const rows = tiers.map((h) => h.nextElementSibling?.querySelectorAll(':scope > div').length ?? 0).join(',');
  return [
    result('honours: four tiers in Experience, in order', names === 'Awards,Scholarship,Certifications,Education', names || 'none'),
    result('honours: each tier keeps its old link', ids === 'recognition,scholarship,certifications,education', ids),
    result('honours: 6 awards, 1 scholarship, 2 certificates, 3 schools', rows === '6,1,2,3', rows),
    result('honours: Toolkit has no tabs', !doc.querySelector('#toolkit [role="tablist"], #toolkit [role="tab"], [data-kit]')),
  ];
}

// An old link to #education or #certifications lands on that tier, now in
// Experience, on screen.
export async function honoursLink(win) {
  await wait(800);
  let last = -1;
  for (let i = 0; i < 40 && win.scrollY !== last; i += 1) {
    last = win.scrollY;
    await wait(150);
  }
  const id = win.location.hash.slice(1);
  const tier = win.document.getElementById(id);
  const top = tier?.getBoundingClientRect().top ?? -1;
  return [result(`#${id} lands on its tier in Experience`, Boolean(tier?.closest('#experience')) && shown(tier) && top >= 0 && top < win.innerHeight, `top ${Math.round(top)}`)];
}

// An old project link such as #work-trading-agent picks that project's Mark
// and lands on the Projects chapter. Without the picker it lands on the card.
export async function deepLink(win) {
  // Give the browser time to start the jump before waiting for it to settle.
  await wait(800);
  let last = -1;
  for (let i = 0; i < 40 && win.scrollY !== last; i += 1) {
    last = win.scrollY;
    await wait(150);
  }
  const doc = win.document;
  const id = win.location.hash.slice(1);
  const key = id.replace(/^work-/, '');
  if (!doc.documentElement.classList.contains('marks-on')) {
    const card = doc.getElementById(id);
    const top = card?.getBoundingClientRect().top ?? -1;
    return [result(`#${id} lands on its card`, card?.matches('.work__card') && top >= 0 && top < win.innerHeight / 2, `top ${Math.round(top)}`)];
  }
  const want = MARK_OF[key];
  // A project without a stage: its row in the index is open, at the top.
  if (!STAGED.includes(want)) {
    const row = doc.querySelector(`#more-work .more__row[data-more="${want}"]`);
    const at = row?.getBoundingClientRect().top ?? -1;
    return [
      result(`#${id} opens its row in the index`, row?.open === true, row?.querySelector('.more__name')?.textContent ?? 'missing'),
      result(`#${id} lands on that row`, at > -2 && at < win.innerHeight / 2, `top ${Math.round(at)}`),
    ];
  }
  const button = doc.querySelector(`#work .marks button[data-mark="${want}"]`);
  // The opener, not the chapter: on the track a Mark's place is far down it.
  const top = doc.querySelector('#work .opener').getBoundingClientRect().top;
  return [
    result(`#${id} picks Mark ${want + 1}`, button?.getAttribute('aria-pressed') === 'true', button?.textContent.trim()),
    result(`#${id} lands on Projects`, top > -2 && top < win.innerHeight / 2, `top ${Math.round(top)}`),
  ];
}

// The nav marks the section on screen.
export async function navIndex(win) {
  const doc = win.document;
  doc.getElementById('experience').scrollIntoView({ behavior: 'instant' });
  await wait(300);
  const current = [...doc.querySelectorAll('.nav__links a[aria-current="true"], .menu__links a[aria-current="true"]')].map((a) => a.getAttribute('href'));
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(400); // an observer turn, even on a busy machine
  const top = doc.querySelectorAll('[aria-current="true"]').length;
  return [
    result('nav marks the section on screen', current.length === 2 && current.every((href) => href === '#experience'), current.join(' ')),
    result('nav marks nothing in the hero', top === 0, `${top} marked`),
  ];
}

// The home page at its top, the rail gone: it slides away over some frames, and
// until it has its links are still there to press and to Tab to.
async function atFirstScreen(win) {
  const rail = win.document.querySelector('.nav.rail');
  win.scrollTo({ top: 0, behavior: 'instant' });
  await untilDrawn(win, () => !rail || win.getComputedStyle(rail).visibility === 'hidden', 2000, 3);
}

// The resume stays in the rail on every page (css/rail.css): the file the page
// links elsewhere, whole on the screen with every control beside it. A phone's
// bar steps away while the page is read down, so the last move here is up.
export async function railResume(win) {
  const doc = win.document;
  const rail = doc.querySelector('.nav.rail');
  const link = rail?.querySelector('.rail__resume');
  const start = doc.getElementById('experience');
  if (start) {
    start.scrollIntoView({ behavior: 'instant' });
    await drawn(win);
    win.scrollBy({ top: -60, behavior: 'instant' });
  }
  await untilDrawn(win, () => rail && win.getComputedStyle(rail).translate === 'none' && Math.abs(rail.getBoundingClientRect().top) < 1, 2000, 3);
  const wide = win.innerWidth >= WIDE;
  const box = link?.getBoundingClientRect();
  const other = [...doc.querySelectorAll('main a')].find((a) => a.href === link?.href);
  const controls = [...(rail?.children ?? [])].filter(shown).map((el) => el.getBoundingClientRect());
  const outside = controls.filter((b) => b.left < 0 || b.top < 0 || b.right > win.innerWidth || b.bottom > win.innerHeight);
  const over = controls.filter((a, i) => controls.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
  // In the bar the controls stand in a row: space between each two, and more
  // after the name, which other machines draw a little wider.
  const row = wide ? [] : [...controls].sort((a, b) => a.left - b.left);
  const gaps = row.slice(1).map((b, i) => Math.round((b.left - row[i].right) * 10) / 10);
  if (start) await atFirstScreen(win);
  return [
    result('rail: the resume is in it, the file the page links elsewhere, in a new tab',
      Boolean(link && other) && shown(link) && link.pathname.endsWith('/resume/Evan-Yap-Resume.pdf') && link.target === other.target && link.rel === other.rel && link.textContent.includes('opens in a new tab'),
      link ? `${link.href}; elsewhere ${Boolean(other)}` : 'missing'),
    result('rail: the resume is easy to press, and every control is on the screen, clear of the next',
      Boolean(box) && (wide ? box.width >= 32 && box.height >= 44 : box.width >= 44 && box.height >= 44) && outside.length === 0 && over.length === 0,
      box ? `resume ${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}; ${outside.length} off the screen, ${over.length} overlapping` : 'missing'),
    result('rail: a phone\'s bar keeps its controls apart, with room to spare after the name',
      wide || (gaps.length >= 3 && gaps[0] >= 16 && gaps.slice(1).every((gap) => gap >= (win.innerWidth < 600 ? 6 : 4))), wide ? 'a rail here' : gaps.join(' ')),
  ];
}

// The page scrolls to the hash smoothly, so wait for it to stop first.
export async function hashSection(win) {
  let last = -1;
  for (let i = 0; i < 40 && win.scrollY !== last; i += 1) {
    last = win.scrollY;
    await wait(150);
  }
  const current = win.document.querySelector('.nav__links a[aria-current="true"]')?.getAttribute('href');
  return [result('arriving at #toolkit marks Toolkit', current === '#toolkit', current)];
}

// The scroll progress line is decorative and follows the page.
export async function progress(win) {
  const line = win.document.querySelector('[data-progress]');
  win.scrollTo({ top: win.document.documentElement.scrollHeight, behavior: 'instant' });
  await wait(150);
  // Computed, so it reads the same whether CSS (a scroll timeline) or index.js drives it.
  const end = line ? new win.DOMMatrixReadOnly(win.getComputedStyle(line).transform).a : 0;
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  const start = line ? new win.DOMMatrixReadOnly(win.getComputedStyle(line).transform).a : 1;
  return [result('progress line follows the scroll', line?.getAttribute('aria-hidden') === 'true' && end > 0.999 && start < 0.001, `scaleX ${end.toFixed(3)} at the end, ${start.toFixed(3)} at the top`)];
}

export function menu(win) {
  const doc = win.document;
  const button = doc.querySelector('[data-menu-button]');
  const panel = doc.getElementById('menu');
  if (win.innerWidth >= WIDE) return [result('menu button hidden on wide screens', button && !shown(button))];
  const out = [
    result('menu button shown', button && shown(button)),
    result('menu starts closed', panel?.hidden),
  ];
  button.click();
  const main = doc.getElementById('main');
  const footer = doc.querySelector('body > .footer');
  out.push(result('menu opens over an inert page and footer', !panel.hidden && shown(panel) && button.getAttribute('aria-expanded') === 'true' && main.inert === true && footer?.inert === true, `inert ${main.inert} ${footer?.inert}`));
  panel.querySelector('a').focus();
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  out.push(result('Escape closes it and returns focus', panel.hidden && button.getAttribute('aria-expanded') === 'false' && main.inert === false && footer?.inert === false && doc.activeElement === button, `inert ${main.inert}`));
  button.blur();
  return out;
}

// In an unfocused iframe the clipboard refuses, so either outcome passes. The
// menu check leaves its button focused, and a focused frame leaves the
// clipboard waiting for a real click, so hand focus back to the page first.
export async function copy(win, frame) {
  const button = win.document.querySelector('[data-copy]');
  if (!button || button.hidden) return [result('copy button shown', false, 'missing or hidden')];
  frame.blur();
  button.click();
  await wait(150);
  return [result('copy button responds', /Copied|Selected/.test(button.textContent), button.textContent)];
}

// The masked title reveal splits each title into word spans, but the text a
// screen reader gets must read exactly as written, nothing in a heading may
// be aria-hidden, and once a title has been seen every word is in place.
const TITLES = {
  'hero-title': 'Evan Yap',
  'about-title': 'About me',
  'experience-title': 'Experience',
  'work-title': 'Projects',
  'toolkit-title': 'Toolkit',
  'contact-title': 'Let’s talk',
};

export async function titles(win) {
  const doc = win.document;
  const heads = [...doc.querySelectorAll('.hero__title, .title, .project__title, #work-title')];
  const read = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const out = [
    result('titles: nothing inside a title is aria-hidden', heads.every((head) => !head.querySelector('[aria-hidden]'))),
  ];
  const wrong = heads.filter((head) => TITLES[head.id] && read(head) !== TITLES[head.id]);
  if (heads.some((head) => TITLES[head.id])) {
    out.push(result('titles: text reads exactly as written', wrong.length === 0, wrong.map(read).join(' | ')));
  } else {
    out.push(result('titles: text has no doubled or missing spaces', heads.every((head) => !/\s{2}|\S /.test(head.textContent.replace(/\n\s*/g, ' ').replace(/\s+/g, ' ')) && read(head).length > 2), heads.map(read).join(' | ')));
  }
  for (const head of heads) {
    head.scrollIntoView({ behavior: 'instant', block: 'center' });
    await wait(250); // long enough for an IntersectionObserver turn in every engine
  }
  await wait(1500);
  const hidden = [...doc.querySelectorAll('.word__in')].filter((word) => {
    const matrix = new win.DOMMatrixReadOnly(win.getComputedStyle(word).transform);
    return Math.abs(matrix.m42) > 0.5 || Math.abs(matrix.m21) > 0.01;
  });
  out.push(result('titles: every word ends in place once seen', hidden.length === 0, `${hidden.length} still moving or hidden`));
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(50);
  return out;
}

// The magnetic pills only exist for a fine pointer that
// can hover; on touch screens no listener is attached.
export function pointerOnly(win) {
  const fine = win.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const marked = win.document.querySelectorAll('[data-pointer]').length;
  return [result('magnets only with a fine pointer', fine ? marked > 0 : marked === 0, `fine ${fine}, ${marked} marked`)];
}

// The Experience timeline: a fill line that is whole once the section has
// scrolled past, and a node per role that lights as the role is seen.
export async function timeline(win) {
  const doc = win.document;
  const line = doc.querySelector('[data-timeline]');
  const fill = line?.querySelector('.timeline__fill');
  if (!fill) return [result('timeline present', false)];
  // Scroll down through it as a reader would, then past it.
  const top = win.scrollY + line.getBoundingClientRect().top;
  const height = line.getBoundingClientRect().height;
  for (let y = top - win.innerHeight; y <= top + height; y += win.innerHeight / 3) {
    win.scrollTo({ top: y, behavior: 'instant' });
    await wait(60);
  }
  // Poll rather than wait a fixed beat: a slow runner can be late with the IntersectionObserver turn.
  const allLit = () => [...line.querySelectorAll('.role')].every((role) => role.classList.contains('is-visible'));
  for (let waited = 0; waited < 3000 && !allLit(); waited += 100) await wait(100);
  await wait(300);
  const matrix = new win.DOMMatrixReadOnly(win.getComputedStyle(fill).transform);
  const lit = allLit();
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(50);
  return [
    result('timeline is whole once Experience has scrolled past', matrix.d > 0.99, `scaleY ${matrix.d.toFixed(3)}`),
    result('timeline nodes light as each role is seen', lit),
  ];
}

// The site is open on load: no gate, nothing hidden, inert or scroll locked,
// and the resume and email are in reach on the first screen. A fresh visit
// (no session) gets exactly what a return visit gets.
export async function gate(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const hidden = (el) => !el || win.getComputedStyle(el).visibility === 'hidden' || !shown(el) || Boolean(el.closest('[inert]'));
  const reachable = (el) => {
    if (hidden(el)) return false;
    const box = el.getBoundingClientRect();
    const top = doc.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(top && (top === el || el.contains(top)));
  };
  const locked = [root, doc.body].some((el) => win.getComputedStyle(el).overflowY === 'hidden');
  // The hero wipes in from the top over its first second, so its bottom row
  // is not yet drawn, and cannot be hit, until that has run. "At once" means
  // with no gate to pass, so the links are tested once the entrance is over.
  const entering = () => (doc.querySelector('#top .box')?.getAnimations() ?? []).some((animation) => animation.playState === 'running');
  await until(() => !entering(), 3000);
  return [
    result('open: no gate markup or "offline" copy', !doc.querySelector('[data-gate], .gate, [data-gate-meter]') && !/systems offline/i.test(doc.body.textContent)),
    result('open: never gated', !root.classList.contains('gated') && !root.classList.contains('gate-ready')),
    // The rail docks once the hero is passed (the hero's own row of links is
    // the nav on the first screen), but it is never inert or taken out.
    result('open: nav not inert', !doc.querySelector('.nav').inert && !doc.querySelector('.nav').closest('[inert]') && win.getComputedStyle(doc.querySelector('.nav')).display !== 'none'),
    result('open: every section shown and not inert', [...doc.querySelectorAll('main > section')].every((section) => !section.inert && win.getComputedStyle(section).visibility !== 'hidden' && win.getComputedStyle(section).display !== 'none')),
    result('open: the page scrolls', !locked && doc.documentElement.scrollHeight > win.innerHeight * 2),
    result('open: name, pitch and nav on the first screen', ['.hero__title', '.hero__lede', '#top .box__nav'].every((selector) => !hidden(doc.querySelector(selector)))),
    result('open: resume reachable at once', reachable(doc.querySelector('.hero__actions a[href$=".pdf"]'))),
    result('open: email reachable at once', reachable(doc.querySelector('.hero__actions [data-contact-link]'))),
  ];
}

// Nothing waits on the visitor: with no input at all the page stays open,
// and a scroll, a click elsewhere or typing changes nothing.
export async function gateWaits(win) {
  const doc = win.document;
  const root = doc.documentElement;
  doc.dispatchEvent(new win.WheelEvent('wheel', { deltaY: 120, bubbles: true }));
  doc.body.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, button: 0 }));
  [...'xego'].forEach((key) => doc.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true })));
  await wait(2500);
  return [
    result('open: still open after a wait, a scroll, a click and typing', !root.classList.contains('gated') && !doc.querySelector('.nav').inert),
  ];
}

// Search engines can find every page: robots.txt points at a sitemap that
// lists the main page and every project page by its canonical address, and
// the main page says who it is about in JSON-LD.
export async function discovery(win) {
  const doc = win.document;
  const home = doc.querySelector('link[rel="canonical"]')?.href ?? '';
  const get = async (path) => {
    try {
      const response = await win.fetch(path, { cache: 'no-store' });
      return response.ok ? await response.text() : '';
    } catch {
      return '';
    }
  };
  const robots = await get('/robots.txt');
  const sitemap = await get('/sitemap.xml');
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const pages = [...doc.querySelectorAll('.work__grid a.work__card')]
    .map((a) => new URL(a.getAttribute('href'), home).href.replace(/\.html$/, ''));
  const expected = [home, ...pages];
  const missing = expected.filter((url) => !listed.includes(url));
  let person = null;
  try {
    person = JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? 'null');
  } catch {
    person = null;
  }
  // A GitHub link two names deep is a repository, not a profile.
  const profiles = [...doc.querySelectorAll('a[href*="github.com/"], a[href*="linkedin.com/in/"]')].map((a) => a.href)
    .filter((href) => !/github\.com\/[^/]+\/[^/]+/.test(href));
  const sameAs = person?.sameAs ?? [];
  return [
    result('robots.txt allows crawling and names the sitemap', robots.includes(`Sitemap: ${home}sitemap.xml`) && !/^Disallow:\s*\/\s*$/m.test(robots)),
    result('sitemap lists the main page and every project page', listed.length === expected.length && missing.length === 0, missing.join(' ') || `${listed.length} urls`),
    result('JSON-LD names the person behind the site', person?.['@type'] === 'Person' && person?.name === 'Evan Yap' && person?.url === home),
    result('JSON-LD links the same profiles as the page', profiles.length > 0 && profiles.every((href) => sameAs.includes(href)), sameAs.join(' ')),
  ];
}

// The hero: the portrait stands in front of the name on a flat ground, with
// no scene behind it. A suit with its mask closed lies over the portrait
// (taller and wider than it, by the helmet and the shoulders), out
// of sight until a pointer is over the hero or a finger taps the portrait.
// Then it shows only where there is ink: a liquid trail behind the pointer,
// drawn in a canvas over the suit (js/ink.js), which drains by itself. Where
// the ink cannot run, it shows through a circle at that spot instead. On the wide
// layout, with a graphics card for it, the portrait is live blocks (js/blocks.js)
// and those under the pointer turn to armour. All three are right, each in its
// place, so the checks hold whichever one this browser got, and say which.
export async function hero(win, frame) {
  const doc = win.document;
  const root = doc.documentElement;
  const ready = await until(() => root.classList.contains('lab-ready'), 6000);
  const top = doc.getElementById('top');
  const figure = doc.querySelector('#top [data-helmet]');
  const portrait = figure?.querySelector('.hero__portrait');
  const helmet = figure?.querySelector('.hero__helmet');
  if (!portrait || !helmet) return [result('hero: the portrait and its suit are there', false, 'missing')];
  win.scrollTo({ top: 0, behavior: 'instant' });
  const revealing = () => figure.classList.contains('is-revealing');
  const opacity = () => Number(win.getComputedStyle(helmet).opacity);
  const leave = () => top.dispatchEvent(new win.PointerEvent('pointerleave', { pointerType: 'mouse' }));
  const inked = () => figure.classList.contains('is-ink');
  const blocky = () => figure.classList.contains('is-blocks');
  const mode = () => (blocky() ? 'blocks' : inked() ? 'ink' : 'circle');
  const inkAt = (px, py) => figure.inkAt?.(px, py) ?? NaN;
  // The ink's script is fetched once the page has settled, so it gets its
  // chance first, unless this browser has nothing to run it on. So do the blocks.
  const solid = canBlocks(win);
  const able = inked() || canInk(win);
  if (solid) await untilDrawn(win, blocky, 20000, 60, 30000);
  else if (able) await untilDrawn(win, inked, 8000, 60, 30000);
  const count = (kind) => figure.querySelectorAll(`canvas.hero__${kind}`).length;
  const through = (detail) => result('hero: the suit shows through blocks, through ink, or through a circle where neither can run',
    solid ? blocky() && count('blocks') === 1 && count('ink') === 0 && figure.querySelector('canvas.hero__blocks').getAttribute('aria-hidden') === 'true' : !blocky(),
    solid ? `${detail}, where there is a graphics card for the blocks: ${count('blocks')} canvases of blocks, ${count('ink')} of ink` : detail);
  // The ink takes about 2.5 s to drain, and this check waits for that three
  // or four times at every size. It drains the same way here, only sooner.
  const tuning = figure.inkParams;
  const fade = tuning?.fade;
  if (tuning) tuning.fade = 0.94;
  // The portrait has settled from its entrance, or it is measured on its way.
  await until(() => !portrait.getAnimations().some((animation) => animation.playState === 'running'), 4000);
  // An earlier check's pointer, or the one sweep after load, may have it open.
  leave();
  await untilDrawn(win, () => !revealing(), 6000, 120);
  const name = doc.querySelector('.hero__title').getBoundingClientRect();
  const a = portrait.getBoundingClientRect();
  const b = helmet.getBoundingClientRect();
  // The suit shares the portrait's foot, starts above its head and stands a
  // little past its sides, by the shoulders.
  const same = Math.abs(a.bottom - b.bottom) <= 1
    && b.top < a.top && a.top - b.top < a.height * 0.2
    && b.left < a.left && a.left - b.left < a.width * 0.25
    && b.right > a.right && b.right - a.right < a.width * 0.35;
  // A mouse over the face.
  const x = a.left + a.width * 0.52;
  const y = a.top + a.height * 0.2;
  const move = (px, py) => figure.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: px, clientY: py }));
  const tap = (px, py) => figure.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: px, clientY: py }));
  const inCircle = async () => {
    const rest = await until(() => opacity() === 0, 1000);
    const restOpacity = opacity();
    const style = win.getComputedStyle(helmet);
    const masked = /radial-gradient/.test(`${style.maskImage} ${style.webkitMaskImage}`);
    const at = () => parseFloat(helmet.style.getPropertyValue('--mx'));
    move(x, y);
    const opened = revealing() && await until(() => opacity() > 0.9, 1000);
    // The circle's place is counted from the suit's own left edge.
    const placed = await until(() => Math.abs(at() - (x - b.left)) <= 2, 1500);
    leave();
    const closed = !revealing();
    tap(x, y);
    const tapped = revealing();
    const tapClosed = await until(() => !revealing(), 2500);
    return [
      through(able ? 'circle: the ink did not start' : 'circle: no WebGL2 float buffer here'),
      result('hero: the suit is out of sight at rest', rest, `opacity ${restOpacity}`),
      result('hero: the suit only shows through a circle', masked),
      result('hero: a pointer over the hero uncovers it there', opened && placed, `opened ${opened}, at ${at()} of ${Math.round(x - b.left)}`),
      result('hero: it hides again when the pointer leaves', closed),
      result('hero: a tap on the portrait uncovers it for a moment', tapped && tapClosed, `opened ${tapped}, closed ${tapClosed}`),
    ];
  };
  // Ink and blocks each draw the suit in a canvas of their own over its box.
  const inCanvas = async (kind) => {
    // What shows is read at the collar under the chin, where the suit is solid.
    const collar = a.top + a.height * 0.47;
    const drains = () => untilDrawn(win, () => !revealing(), 6000, 120);
    const canvas = figure.querySelector(`canvas.hero__${kind}`);
    const c = canvas?.getBoundingClientRect();
    const over = Boolean(c) && ['left', 'right', 'top', 'bottom'].every((side) => Math.abs(c[side] - b[side]) <= 1);
    // On a page just opened the one sweep after load may still be to come. A
    // real pointer calls it off; then the ink drains, and the hero is at rest.
    if (win.performance.now() < 11000) {
      move(x, y);
      leave();
      await drains();
    }
    // The picture under the ink fades out if the ink took over mid-circle.
    await until(() => opacity() === 0, 1000);
    const rest = { shows: revealing(), opacity: opacity(), ink: inkAt(x, collar) };
    // A short stroke across the face and down to the collar, a frame between
    // moves.
    const from = x - a.width * 0.15;
    const seen = [];
    for (let i = 0; i <= 8; i += 1) {
      move(from + ((x - from) * i) / 8, y + ((collar - y) * i) / 8);
      await drawn(win);
      seen.push(opacity());
    }
    const opened = revealing();
    const end = inkAt(x, collar);
    // A far corner, and straight below the stroke at the foot of the chest.
    const corner = inkAt(a.left + 2, a.bottom - 2);
    const chest = inkAt(x, a.top + a.height * 0.9);
    leave();
    const drained = await drains();
    const after = inkAt(x, collar);
    // A finger on the portrait, where its blot can be read.
    tap(x, collar);
    await drawn(win);
    seen.push(opacity());
    const tapped = revealing();
    const blot = inkAt(x, collar);
    // The next check starts with the ink gone.
    const tapDrained = await drains();
    if (tuning) tuning.fade = fade;
    return [
      through(kind),
      result(`hero: the ${kind === 'ink' ? 'ink lies' : 'blocks lie'} over the suit, hidden from readers and out of the way`,
        over && canvas.getAttribute('aria-hidden') === 'true' && win.getComputedStyle(canvas).pointerEvents === 'none',
        c ? `${kind} ${Math.round(c.left)}–${Math.round(c.right)} by ${Math.round(c.top)}–${Math.round(c.bottom)}` : 'no canvas'),
      result('hero: the suit is out of sight at rest', !rest.shows && rest.opacity === 0 && rest.ink === 0, `revealing ${rest.shows}, opacity ${rest.opacity}, ${kind} ${rest.ink}`),
      ...(kind === 'ink' ? [result('hero: the suit only shows through the ink', seen.every((value) => value === 0), `opacity ${Math.max(...seen)} under the ink`)] : []),
      result('hero: a pointer over the hero uncovers it there', opened && end > 0.5 && corner === 0 && chest === 0,
        `opened ${opened}, ${kind} ${end} at the pointer, ${corner} at the corner, ${chest} on the chest`),
      result('hero: it hides again by itself when the pointer leaves', drained && after === 0, `drained ${drained}, ${kind} ${after}`),
      result('hero: a tap on the portrait uncovers it for a moment', tapped && blot > 0.5 && tapDrained, `opened ${tapped}, ${kind} ${blot}, drained ${tapDrained}`),
    ];
  };
  // The ink may start late, or lose its context and hand back to the circle,
  // part way through; what was read then belongs to neither, so read it again.
  let suit;
  for (let tries = 0, was = null; tries < 3 && was !== mode(); tries += 1) {
    was = mode();
    suit = was === 'circle' ? await inCircle() : await inCanvas(was);
  }
  // On a phone the hero is one screen: the pitch and both actions are there
  // without a scroll, and the two actions share a row down to 320 wide.
  const phone = [];
  if (win.innerWidth < 600 && win.innerHeight > win.innerWidth) {
    const pills = [...doc.querySelectorAll('#top .hero__actions .pill')].map((pill) => pill.getBoundingClientRect());
    const tall = top.getBoundingClientRect().height;
    phone.push(result('hero: on a phone it is one screen tall, with both actions on one row',
      pills.length === 2 && tall <= win.innerHeight + 1 && Math.abs(pills[0].top - pills[1].top) <= 1 && pills.every((pill) => pill.height >= 44),
      `${Math.round(tall)} of ${win.innerHeight}, actions at ${pills.map((pill) => Math.round(pill.top)).join(' and ')}`));
    // Resume is drawn first there, and the Tab key follows where the browser can.
    const { readingFlow } = win.getComputedStyle(doc.querySelector('#top .hero__actions'));
    phone.push(result('hero: on a phone the Tab key takes the actions in the order they are drawn',
      pills[1].left < pills[0].left && (readingFlow === undefined || readingFlow === 'flex-visual'),
      `reading-flow ${readingFlow}`));
  }
  // What the work has won: four links at the foot of the hero, each to a
  // project on the page and each naming its event where it can be read, the
  // first two their project and what it is as well. They
  // sit between the pitch and the actions on a narrow screen; on a wide one,
  // under the name, right of the portrait's body (16px from its head where the
  // portrait is the large one) and above the theme switch. A phone, or a tablet
  // on its side, shows the first two, a short phone the first, and a phone too
  // small for a line of it none.
  const proof = [...doc.querySelectorAll('#top .hero__proof a')];
  const proofOn = proof.filter(shown).map((link) => link.getBoundingClientRect());
  const lands = proof.length === 4 && proof.every((link) => {
    const href = link.getAttribute('href');
    return /^#work-./.test(href) && doc.getElementById(href.slice(1)) && /^[^,]+, \S/.test(link.textContent);
  }) && ['1st place, KenaCheck at Daytona HackSprint Singapore', 'People’s Choice, Valley at Indigitous #HACK SG'].every((line, i) => {
    const said = proof[i].cloneNode(true);
    said.querySelector('.hero__what')?.remove();
    return said.textContent === line;
  });
  // The first two say what the project is, in words its own page has too: both
  // where there is the height for two more lines, a phone's first alone before that.
  const what = proof.map((link) => link.querySelector('.hero__what')?.lastChild.textContent.trim() ?? '');
  const pages = await Promise.all(proof.map((link, i) => (what[i]
    ? win.fetch(`work/${link.getAttribute('href').replace('#work-', '')}.html`).then((response) => response.text(), () => '')
    : '')));
  const own = what.map((words, i) => (words ? pages[i].includes(words) : i > 1));
  const lede = doc.querySelector('#top .hero__lede').getBoundingClientRect();
  const row = [...doc.querySelectorAll('#top .hero__actions .pill')].map((pill) => pill.getBoundingClientRect().top);
  const swatch = doc.querySelector('#top .box > .theme');
  const { innerWidth: across, innerHeight: down } = win;
  const body = across >= WIDE && down >= 700 ? portraitOf(win).right + 16 : a.left + a.width * 0.87;
  const room = across >= WIDE ? 4
    : across >= 600 ? (down >= 900 ? 4 : 2)
      : across < 350 || down < 600 ? 0 : down < 700 ? 1 : 2;
  const short = across >= 1280 && down >= 580 && down < (across >= 1360 ? 700 : 620);
  const lines = across >= WIDE ? (short || (across >= 1100 && down >= 700 && across > down) ? 2 : 0)
    : across >= 600 ? (down >= 900 ? 2 : 0)
      : across >= 350 && down >= 840 ? 2
        : across >= 360 && down >= 650 && (down < 700 || down >= 760) ? 1 : 0;
  const said = proof.map((link) => link.querySelector('.hero__what')).filter((el) => el && shown(el));
  const events = proof.filter(shown).filter((link) => {
    const event = link.querySelector('.hero__where');
    const box = event?.getBoundingClientRect();
    return box?.width > 100 && box.height > 10 && win.getComputedStyle(event).clipPath === 'none' && box.left >= 0 && box.right <= across;
  });
  const texts = proof.filter(shown).map((link) => {
    const range = doc.createRange();
    range.selectNodeContents(link);
    return range.getBoundingClientRect();
  });
  const between = texts.slice(1).map((box, i) => box.top - texts[i].bottom);
  const placed3 = win.innerWidth < WIDE
    ? proofOn.every((box) => box.top >= lede.bottom - 1 && box.bottom <= Math.min(...row) + 1 && box.height >= 44)
    : proofOn.every((box) => (win.innerHeight > win.innerWidth || box.left >= body) && box.top >= name.bottom
      && (!swatch || !shown(swatch) || box.bottom <= swatch.getBoundingClientRect().top));
  // The mask is closed: the suit's picture is solid over the brow, the nose and
  // the mouth of the portrait under it, so no ink there leaves the face showing.
  const cover = await (async () => {
    const loaded = await until(() => helmet.complete && helmet.naturalWidth > 0, 4000);
    if (!loaded) return [];
    const size = 256;
    const canvas = doc.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(helmet, 0, 0, size, size);
    return [0.2, 0.26, 0.31].map((down) => {
      const u = (a.left + a.width * 0.52 - b.left) / b.width;
      const v = (a.top + a.height * down - b.top) / b.height;
      return ctx.getImageData(Math.floor(u * size), Math.floor(v * size), 1, 1).data[3];
    });
  })();
  // These change the page, so they come last.
  const changes = blocky() ? await changeBlocks(win, frame) : [];
  // A narrow screen has the photo and the whole suit, and fetches nothing of the blocks.
  const wide = win.innerWidth >= WIDE && win.innerHeight >= 700;
  await until(() => wide || (portrait.currentSrc && helmet.currentSrc), 4000);
  const used = [portrait, helmet].map((img) => img.currentSrc.split('/').pop());
  const urls = [...win.performance.getEntriesByType('resource').map((entry) => entry.name), ...[...doc.images].map((img) => img.currentSrc)];
  const blocksUsed = [...new Set(urls.filter((url) => /evan-blocks/.test(url)).map((url) => url.split('/').pop()))];
  return [
    ...phone,
    result('hero: on a narrow screen the pictures are the photo and its suit, and none is of blocks',
      wide || (used[0] === 'evan-holo.webp' && /^evan-suit-mk7-mask/.test(used[1]) && blocksUsed.length === 0),
      `${used.join(', ')}; of blocks: ${blocksUsed.join(', ') || 'none'}`),
    result('hero: the suit\'s mask is closed over the face', cover.length === 3 && cover.every((alpha) => alpha >= 250), `alpha ${cover.join(', ') || 'not read'} of 255`),
    result('hero: four results, each a link to its project that names its event, the first two their project', lands, proof.map((link) => `${link.getAttribute('href')} ${link.textContent}`).join(' | ')),
    result('hero: every result shown has its event beside it, as many as the screen has room for', proofOn.length === room && events.length === room, `${proofOn.length} shown, ${events.length} with an event, room for ${room}`),
    result('hero: the results stand evenly, one under the other', Math.max(0, ...between) - Math.min(...between, Infinity) <= 5, between.map((gap) => gap.toFixed(1)).join(' ')),
    result('hero: the first two results say what the project is in its own page\'s words, where there is room', own.every(Boolean) && said.length === lines
      && said.every((el) => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= across; }),
      `${what.filter(Boolean).join(' | ')}: ${said.length} shown, room for ${lines}`),
    ...(across < WIDE && proofOn.length ? [result('hero: under the pitch each result is bold with one underline, its other lines plain and starting where it does', proof.filter(shown).every((link) => {
      const [won, ...rest] = [...link.children].filter(shown);
      const style = win.getComputedStyle(won);
      const start = won.getBoundingClientRect().left;
      return style.fontWeight === '600' && style.textDecorationLine === 'underline' && win.getComputedStyle(link).textDecorationLine === 'none'
        && rest.every((el) => win.getComputedStyle(el).fontWeight === '400' && win.getComputedStyle(el).textDecorationLine === 'none'
          && (el.getBoundingClientRect().top < won.getBoundingClientRect().bottom - 4 || Math.abs(el.getBoundingClientRect().left - start) <= 1));
    }))] : []),
    result('hero: the results stand clear of the name, the portrait, the pitch and the switches', placed3,
      `${proofOn.length} shown, from ${Math.round(Math.min(...proofOn.map((box) => box.left)))}, body to ${Math.round(body)}`),
    result('hero is ready within 6 s', ready && root.classList.contains('lab')),
    result('hero: no scene behind it', !doc.querySelector('.scene, .scene__video, [data-scene-pause]')),
    result('hero: the portrait is loaded, shown and described', portrait.complete && portrait.naturalWidth > 0 && shown(portrait) && portrait.alt.trim().length > 0,
      `${portrait.naturalWidth}×${portrait.naturalHeight}`),
    result('hero: the portrait stands over the foot of the name', a.top < name.bottom && a.bottom > name.bottom,
      `portrait ${Math.round(a.top)}–${Math.round(a.bottom)}, name to ${Math.round(name.bottom)}`),
    result('hero: the suit lies over the portrait, hidden from readers', same && helmet.getAttribute('aria-hidden') === 'true' && helmet.alt === '',
      `portrait ${Math.round(a.left)}–${Math.round(a.right)} by ${Math.round(a.top)}–${Math.round(a.bottom)}, suit ${Math.round(b.left)}–${Math.round(b.right)} by ${Math.round(b.top)}–${Math.round(b.bottom)}`),
    ...suit,
    ...changes,
  ];
}

// The live blocks when the page changes under them: the window made narrow and
// wide again, then their graphics context lost. Made narrow and wide once more at
// the end, so the checks after this one have live blocks too.
async function changeBlocks(win, frame) {
  const figure = win.document.querySelector('#top [data-helmet]');
  const portrait = figure.querySelector('.hero__portrait');
  const canvases = () => figure.querySelectorAll('canvas.hero__blocks');
  const has = (name) => figure.classList.contains(name);
  const state = () => ({ blocks: has('is-blocks'), canvases: canvases().length });
  const bare = () => win.getComputedStyle(portrait).opacity === '1';
  const { width, height } = frame;
  const resize = (w, h) => {
    frame.width = w;
    frame.height = h;
    return drawn(win);
  };

  const box = figure.getBoundingClientRect();
  const live = figure.blocks.headRect();
  const head = headOf(box);
  const near = Math.max(3, box.width * 0.003);
  const hidden = !bare() && win.getComputedStyle(figure.querySelector('.hero__helmet')).opacity === '0';

  // The ink keeps the suit's picture it is given when it starts, and the two
  // layouts have one each.
  const inks = canInk(win);
  const gl = win.WebGL2RenderingContext.prototype;
  const { texImage2D } = gl;
  let given = '';
  gl.texImage2D = function note(...args) {
    if (args.at(-1) instanceof win.HTMLImageElement) given = args.at(-1).currentSrc;
    return texImage2D.apply(this, args);
  };
  await resize('900', '800');
  await until(() => !has('is-blocks') && (!inks || has('is-ink')), 20000);
  gl.texImage2D = texImage2D;
  const narrow = { ...state(), photo: bare() && /evan-holo/.test(portrait.currentSrc), ink: inks ? given.split('/').pop() : 'cannot run' };

  await resize(width, height);
  await until(() => has('is-blocks'), 20000);
  const wide = state();

  let errors = 0;
  const count = () => { errors += 1; };
  for (const kind of ['error', 'unhandledrejection']) win.addEventListener(kind, count);
  canvases()[0]?.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
  await until(() => !has('is-blocks'), 5000);
  await drawn(win);
  const spot = { bubbles: true, pointerType: 'mouse', clientX: head.left + head.width / 2, clientY: head.top + head.height / 2 };
  figure.dispatchEvent(new win.PointerEvent('pointermove', spot));
  await drawn(win);
  const lost = { ...state(), still: bare(), revealing: has('is-revealing'), errors };
  for (const kind of ['error', 'unhandledrejection']) win.removeEventListener(kind, count);
  figure.closest('.hero').dispatchEvent(new win.PointerEvent('pointerleave', { pointerType: 'mouse' }));

  // Widened only once the narrow layout has come, or the page may see no change.
  await resize('900', '800');
  const away = await until(() => /evan-holo/.test(portrait.currentSrc) && (!inks || has('is-ink')), 20000);
  await resize(width, height);
  await until(() => has('is-blocks'), 20000);
  const last = state();
  return [
    result('hero: the blocks draw where the still was', Math.abs(live.left - head.left) <= near && Math.abs(live.top - head.top) <= near && Math.abs(live.width - head.width) <= near, `${Math.round(live.left)}, ${Math.round(live.top)} against ${Math.round(head.left)}, ${Math.round(head.top)}`),
    result('hero: while the blocks are live, both stills are out of sight', hidden),
    result('hero: narrowed, the blocks give way to the photo and the ink', !narrow.blocks && narrow.canvases === 0, `is-blocks ${narrow.blocks}, ${narrow.canvases} canvases`),
    result('hero: narrowed, the photo is back, and the ink has the suit that goes with it', narrow.photo && (!inks || /evan-suit-mk7-mask/.test(narrow.ink)), `photo ${narrow.photo}, ink ${narrow.ink}`),
    result('hero: widened again, the blocks come back, once', wide.blocks && wide.canvases === 1, `is-blocks ${wide.blocks}, ${wide.canvases} canvases`),
    result('hero: the graphics context lost, the still and the circle carry on', lost.still && !lost.blocks && lost.revealing && lost.errors === 0, `still ${lost.still}, is-blocks ${lost.blocks}, circle ${lost.revealing}, errors ${lost.errors}`),
    result('hero: narrowed and widened after that, the blocks are back, once', away && last.blocks && last.canvases === 1, `narrow first ${away}, is-blocks ${last.blocks}, ${last.canvases} canvases`),
  ];
}

// On the wide layout the portrait is larger; nothing else in the hero moves for it.
export async function heroStays(win) {
  if (win.innerWidth < WIDE || win.innerHeight < 700) return [];
  const root = win.document.documentElement;
  const parts = ['.box__role', '.box__nav', '.hero__actions', '.hero__title', '.hero__lede', '.hero__more', '.hero__proof'];
  const boxes = () => parts.map((s) => win.document.querySelector(`#top ${s}`).getBoundingClientRect());
  const now = boxes();
  root.classList.add('blocks-off'); await drawn(win);
  const before = boxes();
  root.classList.remove('blocks-off'); await drawn(win);
  const moved = parts.filter((_, i) => ['left', 'top', 'width', 'height'].some((k) => Math.abs(now[i][k] - before[i][k]) > 1));
  return [result('hero: the larger portrait moves nothing else', moved.length === 0, moved.join(', ') || 'all in place')];
}

// The larger portrait's side fades, with the window as it is now. `off`: how far
// each of the three properties js/helmet.js sets is from where the words put it
// (left, right, top; 8px beside the pitch and the awards, and from the top of
// the higher of the two). `cut`: how far the fades reach into the head's width,
// read from the masks as the browser draws them.
const fadesOf = (win) => {
  const [figure, pitch, awards, ...layers] = ['figure', 'lede', 'proof', 'portrait', 'helmet', 'blocks'].map((part) => win.document.querySelector(`#top .hero__${part}`)).filter(Boolean);
  const [f, p, a] = [figure, pitch, awards].map((el) => el.getBoundingClientRect());
  const want = { left: p.right + 8 - f.left, right: a.left - 8 - f.left, top: Math.min(p.top, a.top) - f.top };
  const off = Object.entries(want).map(([side, px]) => Math.round(parseFloat(win.getComputedStyle(figure).getPropertyValue(`--fade-${side}`)) - px));
  const cut = Math.max(...layers.flatMap((layer) => {
    const sides = win.getComputedStyle(layer).maskImage.split('90deg')[1] ?? '';
    const [, from, to] = [...sides.matchAll(/(-?[\d.]+)px/g)].map(([, px]) => Number(px) + layer.offsetLeft);
    return [from - f.width * HEAD.x, f.width * (HEAD.x + HEAD.w) - to];
  }));
  return { off, cut: Math.round(cut) };
};

// The head is as wide as the window allows, inside the screen, and clear of
// every word and button. The fades behind the words follow them when only the
// window's width changes, which need not change the size of the portrait or of
// any of the words, and they never reach the head.
export async function heroHead(win, frame) {
  if (win.innerWidth < WIDE || win.innerHeight < 700) return [];
  const doc = win.document;
  const head = headOf(doc.querySelector('#top .hero__figure').getBoundingClientRect());
  const want = Math.min(win.innerWidth * 0.33, win.innerHeight * 0.367);
  const clear = (a, b) => a.right + 16 <= b.left || b.right + 16 <= a.left || a.bottom + 16 <= b.top || b.bottom + 16 <= a.top;
  const texts = [...doc.querySelectorAll('#top .hero__lede, #top .hero__more .pill, #top .hero__proof a, #top .hero__actions > *, #top .box__nav a, #top .box__role')].filter(shown);
  const hits = texts.filter((el) => !clear(head, el.getBoundingClientRect())).map((el) => el.textContent.trim().slice(0, 20));
  const name = doc.querySelector('#hero-title').getBoundingClientRect();
  const wide = win.innerWidth;
  // 160px, as a larger step also breaks the awards onto other lines on a wide
  // screen, and their new size would hide fades that only follow sizes.
  const other = wide - 160 >= WIDE ? wide - 160 : wide + 160;
  const fades = [[wide, fadesOf(win)]];
  for (const width of [other, wide]) {
    frame.width = String(width);
    await drawn(win);
    fades.push([win.innerWidth, fadesOf(win)]);
  }
  return [
    result('hero: the head is the size the window allows', Math.abs(head.width - want) <= 6, `${Math.round(head.width)} wide, ${Math.round(want)} wanted`),
    result('hero: the head is inside the window', head.left >= 0 && head.right <= win.innerWidth && head.top >= 0 && head.bottom <= win.innerHeight, `${Math.round(head.left)} to ${Math.round(head.right)} by ${Math.round(head.top)} to ${Math.round(head.bottom)}`),
    result('hero: the head stands 16px clear of every word and button', hits.length === 0, hits.join(', ') || 'clear'),
    result('hero: the top of the hair is part way down the name', head.top > name.top && head.top < name.bottom, `hair at ${Math.round(head.top)}, name ${Math.round(name.top)} to ${Math.round(name.bottom)}`),
    result('hero: the portrait fades where the words are, also once the window is wider or narrower',
      fades.map(([width]) => width).join() === [wide, other, wide].join() && fades.every(([, { off }]) => off.every((px) => Math.abs(px) <= 2)),
      `left, right and top off by ${fades.map(([width, { off }]) => `${off.join(', ')} at ${width} wide`).join('; ')}`),
    result('hero: the fades beside the words leave the whole head at full strength',
      fades.every(([, { cut }]) => cut <= 1),
      fades.map(([width, { cut }]) => `${cut > 0 ? `${cut}px into the head` : `${-cut}px clear`} at ${width} wide`).join('; ')),
  ];
}

// Once a sheet covers the hero the page is marked `hero-covered`; back at
// the top the mark is gone.
export async function heroCover(win) {
  const doc = win.document;
  const root = doc.documentElement;
  await until(() => root.classList.contains('lab-ready'), 6000);
  doc.getElementById('experience').scrollIntoView({ behavior: 'instant' });
  const covered = await until(() => root.classList.contains('hero-covered'), 1500);
  win.scrollTo({ top: 0, behavior: 'instant' });
  const uncovered = await until(() => !root.classList.contains('hero-covered'), 1500);
  return [
    result('cover: a sheet over the hero marks it covered', covered),
    result('cover: back at the top it is uncovered', uncovered),
  ];
}

// The page is lit from the start: nothing has to be pressed first.
export async function gateDoor(win) {
  const root = win.document.documentElement;
  await until(() => root.classList.contains('lab-ready'), 6000);
  const open = await until(() => root.classList.contains('door-open'), 2000);
  return [
    result('door: open on load, with nothing pressed',open || !root.classList.contains('lab')),
  ];
}

// A link into the page, or a visitor already let in this session, finds the
// door already open, with the hero as the page's stop.
export async function sceneDoor(win) {
  const root = win.document.documentElement;
  await until(() => root.classList.contains('lab-ready'), 6000);
  const first = root.classList.contains('door-open');
  return [
    result('door: already open', first),
    result('door: the hero is the stop', root.dataset.stop === 'top', String(root.dataset.stop)),
  ];
}

// On a wide screen the suit's stage is whole on screen when the Projects
// chapter is; on a phone it is shown in the stacked layout.
export async function openerStage(win) {
  const doc = win.document;
  const stage = doc.querySelector('#work .opener__stage');
  if (!stage) return [result('stage: the suit\'s stage is in Projects', false, 'missing')];
  if (win.innerWidth < WIDE) return [result('stage: the suit\'s stage is in Projects', shown(stage))];
  doc.getElementById('work').scrollIntoView({ behavior: 'instant' });
  await wait(300);
  const box = stage.getBoundingClientRect();
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [
    result('stage: the suit is whole on screen', box.top >= -1 && box.bottom <= win.innerHeight + 1 && box.right <= win.innerWidth && box.width >= 300,
      `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}`),
  ];
}

// Every tile in the picker, "+N More projects" too, takes a click anywhere on
// it. The suit's stage sits beside the row, and in a short window its box
// (hidden suit pictures included) once lay over the right-hand tiles and took
// their clicks. A tile's own click() skips this, so the screen is hit-tested.
export async function pickerHits(win) {
  const doc = win.document;
  const work = doc.getElementById('work');
  if (!work) return [result('picker: every tile takes its own clicks', false, 'no #work')];
  work.scrollIntoView({ behavior: 'instant' });
  await wait(300);
  const tiles = [...doc.querySelectorAll('#work .marks button, #work .marks a')].filter(shown);
  const missed = tiles.flatMap((tile) => {
    const box = tile.getBoundingClientRect();
    // Inside a rounded corner (a phone's pill-shaped tile too): a point d in
    // from both edges is within a corner of radius r once d >= 0.293r.
    const radius = Math.min(parseFloat(win.getComputedStyle(tile).borderTopLeftRadius) || 0, box.width / 2, box.height / 2);
    const inset = Math.max(6, Math.ceil(radius * 0.3) + 2);
    const points = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + inset, box.top + inset], [box.right - inset, box.top + inset],
      [box.left + inset, box.bottom - inset], [box.right - inset, box.bottom - inset],
    ].filter(([x, y]) => x >= 0 && y >= 0 && x < win.innerWidth && y < win.innerHeight);
    return points.flatMap(([x, y]) => {
      const top = doc.elementFromPoint(x, y);
      return top && (top === tile || tile.contains(top)) ? [] : [`${tile.textContent.trim().slice(0, 16)} at ${Math.round(x)},${Math.round(y)} under ${top?.tagName}.${String(top?.className).slice(0, 20)}`];
    });
  });
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [result('picker: every tile takes its own clicks', tiles.length > 0 && missed.length === 0, missed.join('; ') || `${tiles.length} tiles`)];
}

// The picker: the hint says only that the suit can be turned; choosing a Mark
// names it, says so to a screen reader, and presses the same Mark in the rail.
export async function picker(win) {
  const doc = win.document;
  const button = doc.querySelector('#work .marks button[data-mark="1"]');
  if (!button) return [result('picker: Mark II is in the picker', false, 'missing')];
  const hint = doc.querySelector('.opener__hint')?.textContent.trim();
  button.click();
  const named = await until(() => doc.getElementById('p-name')?.textContent.trim() === 'Chaperone', 2000);
  const status = doc.getElementById('p-status')?.textContent.trim();
  const rail = [...doc.querySelectorAll('[data-rail-marks] button')];
  const railNow = () => rail.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.mark).join(',');
  const railPressed = railNow();
  const pressed = [...doc.querySelectorAll('#work .marks button[aria-pressed="true"]')].map((b) => b.dataset.mark).join(',');
  // On the track the stage changes behind Chaperone's sheet; the rail waits
  // until that sheet has left half the screen.
  const sheet = doc.documentElement.classList.contains('marks-track') && rail.length ? doc.querySelectorAll('#work .paper')[1] : null;
  const leave = (foot) => win.scrollBy({ top: sheet.getBoundingClientRect().bottom - win.innerHeight * foot, behavior: 'instant' });
  const reading = [];
  if (sheet) {
    leave(0.7);
    await until(() => doc.getElementById('p-name').textContent.trim() === 'E.G.O', 2000);
    reading.push(railNow());
    leave(0.3);
    await until(() => railNow() === '5', 2000);
    reading.push(railNow());
  }
  doc.querySelector(`#work .marks button[data-mark="${FIRST_MARK}"]`)?.click();
  await until(() => doc.getElementById('p-name')?.textContent.trim() === 'Systematic Trading System', 2000);
  return [
    result('picker: the hint says only Drag to turn, no render passes', hint === 'Drag to turn' && !doc.querySelector('.hall__pass'), hint),
    result('picker: choosing Mark II names it', named && pressed === '1', `${doc.getElementById('p-name')?.textContent.trim()} (pressed ${pressed})`),
    result('picker: a screen reader is told which Mark', status === 'Mark II, Chaperone', status),
    result('picker: the rail presses the same Mark', rail.length === 0 || railPressed === '1', railPressed),
    ...(sheet ? [result('picker: down the track the rail marks the project being read', reading.join(' then ') === '1 then 5', reading.join(' then '))] : []),
  ];
}

// The picker's names stay inside their buttons however many Marks share the
// row: no label is wider than its button's content box. (From 720 to 1023px
// the names are hidden and only the numerals show, so those are skipped.)
export async function pickerLabels(win) {
  const doc = win.document;
  await until(() => doc.querySelectorAll('#work .marks button').length > 0, 2000);
  const buttons = [...doc.querySelectorAll('#work .marks button')];
  const over = buttons.flatMap((b) => {
    const span = b.querySelector('span');
    if (!span || win.getComputedStyle(span).position === 'absolute') return [];
    const style = win.getComputedStyle(b);
    const content = b.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return span.scrollWidth > content + 1 ? [`${span.textContent.trim()} ${span.scrollWidth}px in ${content.toFixed(1)}px`] : [];
  });
  return [result('picker: every Mark\'s name fits inside its button', buttons.length > 0 && over.length === 0, over.join('; ') || `${buttons.length} marks`)];
}

// The Toolkit's project filter (js/kitpick.js): a chip per project. Picking
// one brings that project's tools to the front of each row and lets the rest
// step back; Everything puts the list back as the page wrote it. A chosen
// project links to its own card's address (#work-<slug>), which Projects
// turns into its Mark, and with a mouse a tool marks the chips of the
// projects that used it. On a phone the Toolkit is unfolded first, since the
// filter folds away with it. The
// filter is plain DOM, so this passes with or without GSAP, which only adds
// the glide: `settled` waits out the entrance or a glide when it is there.
export async function kitPick(win) {
  const doc = win.document;
  const picker = doc.querySelector('[data-kitpick]');
  if (!picker) return [result('kit filter: it is in the Toolkit', false, 'missing')];
  const toggle = doc.querySelector('[data-kit-toggle]');
  const folded = toggle && !toggle.hidden && toggle.getAttribute('aria-expanded') !== 'true';
  if (folded) toggle.click();
  doc.getElementById('toolkit').scrollIntoView({ behavior: 'instant' });

  const tools = () => [...doc.querySelectorAll('#kit-tools .tools li')];
  const nameOf = (li) => li.textContent.trim().replace(/\s+/g, ' ');
  const pressed = () => [...picker.querySelectorAll('.kitpick__chip[aria-pressed="true"]')].map((chip) => chip.textContent.trim()).join(',');
  const settled = () => tools().every((li) => !li.style.transform && !li.style.opacity);
  const count = picker.querySelector('[data-kitpick-count]');
  const go = picker.querySelector('[data-kitpick-go]');
  await until(settled, 4000);

  const chips = [...picker.querySelectorAll('.kitpick__chip')];
  const before = tools().map(nameOf);
  const start = `${pressed()} ${count.textContent}`;
  const small = chips.filter((chip) => chip.offsetWidth < 44 || chip.offsetHeight < 44).map((chip) => `${chip.textContent.trim()} ${chip.offsetWidth}×${chip.offsetHeight}`);
  const ego = chips.find((chip) => chip.textContent.trim().endsWith('E.G.O'));
  const trading = chips.some((chip) => chip.textContent.trim().endsWith('Systematic Trading System'));

  // Each project in turn: its link is shown and points at its own card.
  const unlinked = chips.slice(1).filter((chip) => {
    chip.click();
    return !go || go.hidden || !/^#work-/.test(go.hash) || !doc.getElementById(go.hash.slice(1));
  }).map((chip) => chip.textContent.trim());
  chips[0].click();
  const noLink = Boolean(go) && go.hidden;

  // With a mouse, resting on a tool marks the projects that used it.
  const fine = win.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const hits = () => chips.filter((chip) => chip.classList.contains('is-hit')).map((chip) => chip.textContent.trim());
  const typescript = tools().find((li) => nameOf(li) === 'TypeScript');
  typescript?.dispatchEvent(new win.PointerEvent('pointerover', { bubbles: true }));
  const hit = hits();
  typescript?.dispatchEvent(new win.PointerEvent('pointerout', { bubbles: true }));
  const unhit = hits().length;

  ego?.click();

  // The order and the classes change at once; the count and the glide follow.
  const lit = tools().filter((li) => !li.classList.contains('is-off')).map(nameOf);
  const fronted = [...doc.querySelectorAll('#kit-tools .tools')].every((list) => {
    const off = [...list.children].map((li) => li.classList.contains('is-off'));
    return !off.includes(true) || !off.slice(off.indexOf(true)).includes(false);
  });
  const status = picker.querySelector('[data-kitpick-status]').textContent.trim();
  await until(() => settled() && count.textContent === String(lit.length), 3000);
  const counted = count.textContent;
  const chosen = pressed();
  const root = doc.documentElement;
  const fits = root.scrollWidth <= root.clientWidth;

  chips[0].click();
  await until(() => settled() && count.textContent === String(before.length), 3000);
  const after = tools().map(nameOf);
  const left = doc.querySelectorAll('#kit-tools .is-off, #kit-tools .is-empty').length;
  const back = pressed();
  const still = settled();

  if (folded) toggle.click();
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [
    result('kit filter: Everything and at least one project, Everything pressed, every tool counted', chips.length > 1 && start === `Everything ${before.length}`, `${chips.length} chips, ${start}`),
    result('kit filter: chips at least 44px', small.length === 0, small.join(' | ')),
    result('kit filter: the Trading System has a chip', trading),
    result('kit filter: every project links to its own card, and Everything to none', unlinked.length === 0 && noLink, unlinked.join(' | ') || `link hidden ${noLink}`),
    result('kit filter: a tool marks the projects that used it, with a mouse only', (fine ? hit.some((name) => name.endsWith('E.G.O')) : hit.length === 0) && unhit === 0, `fine ${fine}: ${hit.join(', ') || 'none'}; ${unhit} left marked`),
    result('kit filter: E.G.O lights its own tools, Claude API among them, and not Python', Boolean(ego) && lit.includes('TypeScript') && lit.includes('Claude API') && !lit.includes('Python'), lit.join(', ')),
    result('kit filter: the tools used come first in every row', fronted),
    result('kit filter: the count and a screen reader say how many', counted === String(lit.length) && status === `Showing ${lit.length} of ${before.length} tools, used in E.G.O.`, `${counted}; ${status}`),
    result('kit filter: only the chosen chip is pressed', /^VI\s*E\.G\.O$/.test(chosen), chosen),
    result('kit filter: no horizontal scroll with a project chosen', fits, `scroll ${root.scrollWidth} vs client ${root.clientWidth}`),
    result('kit filter: Everything puts the list back as it was written', after.join('|') === before.join('|') && left === 0 && back === 'Everything' && still, `${left} left stepped back, pressed ${back}, settled ${still}`),
  ];
}

// Contact's entrance (js/finale.js): the invite, the address and the links
// arrive in turn and the address decodes out of scrambled letters. Once it
// has played, or where it never does, the address reads exactly as its link
// and nothing of the entrance is left on the section.
export async function finale(win) {
  const doc = win.document;
  const contact = doc.getElementById('contact');
  const address = contact?.querySelector('.contact__address');
  const text = address?.querySelector('[data-contact-text]');
  if (!text) return [result('contact entrance: the address is in Contact', false, 'missing')];
  const rows = [...contact.querySelectorAll('.contact__invite, .contact__email, .contact__links')];
  contact.scrollIntoView({ behavior: 'instant' });
  const reads = () => `mailto:${text.textContent}` === address.getAttribute('href');
  const clean = () => rows.every((row) => !row.style.opacity && !row.style.transform) && !text.style.width && !address.hasAttribute('aria-label');
  await until(() => reads() && clean(), 5000);
  const shownRows = rows.map((row) => win.getComputedStyle(row).opacity).join(',');
  const out = [
    result('contact entrance: the address ends reading exactly as its link', reads(), `${text.textContent.length} characters`),
    result('contact entrance: the invite, the address and the links end fully shown, with nothing left on them', clean() && shownRows === '1,1,1', `opacity ${shownRows}, clean ${clean()}`),
  ];
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return out;
}

// The way back from Projects (js/projects.js, js/kitpick.js): where the
// Toolkit's filter has a chip for a project, its sheet's stack ends in a link
// that lands on the Toolkit with that project picked and its chip focused,
// unfolding the Toolkit on a phone. V-Bẫy (Mark IX) has no chip, so no link.
export async function kitFrom(win) {
  const doc = win.document;
  // Off the pinned track one sheet shows the chosen Mark, so choose E.G.O first.
  const choose = (i) => doc.querySelector(`#work .marks button[data-mark="${i}"]`)?.click();
  const ego = () => doc.querySelector('#work a[data-kitpick-for="VI"]');
  if (!ego()) {
    choose(MARK_OF['assistant-bot']);
    await until(ego, 2000);
  }
  const link = ego();
  if (!link) return [result('kit link: E.G.O\'s sheet links to the Toolkit', false, 'missing')];
  const stray = doc.querySelectorAll('#work a[data-kitpick-for="IX"]').length;
  const size = `${link.offsetWidth}×${link.offsetHeight}`;
  const tall = !shown(link) || win.innerWidth >= WIDE || (link.offsetWidth >= 44 && link.offsetHeight >= 44);
  const toggle = doc.querySelector('[data-kit-toggle]');
  const folded = toggle && !toggle.hidden && toggle.getAttribute('aria-expanded') !== 'true';
  link.click();
  await wait(300);
  const top = Math.round(doc.getElementById('toolkit').getBoundingClientRect().top);
  const chip = doc.querySelector('.kitpick__chip[aria-pressed="true"]');
  const pressed = chip?.textContent.trim() ?? '';
  const focused = Boolean(chip) && doc.activeElement === chip && shown(chip);

  doc.querySelector('[data-kitpick-all]')?.click();
  await until(() => [...doc.querySelectorAll('#kit-tools .tools li')].every((li) => !li.style.transform && !li.style.opacity), 3000);
  if (folded) toggle.click();
  choose(FIRST_MARK);
  await until(() => doc.getElementById('p-name')?.textContent.trim() === 'Systematic Trading System', 2000);
  win.history.replaceState(null, '', win.location.pathname + win.location.search);
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [
    result('kit link: it lands on the Toolkit', top >= -1 && top <= 120, `top ${top}`),
    result('kit link: E.G.O is picked and its chip has the focus', /^VI\s*E\.G\.O$/.test(pressed) && focused, `${pressed}, focused ${focused}`),
    result('kit link: at least 44px to tap, and none for a project without a chip', tall && stray === 0, `${size}, ${stray} for Mark IX`),
  ];
}

// The stage's demos (js/demo.js): at every size, the stages of the Trading
// System, E.G.O and Chaperone each play their project at work at full
// strength. From 1024px wide the name keeps to the left and the demo to the
// right; narrower, the demo comes under the name, clear of the suit. Neither
// runs into the other or off the stage, every step ends up shown, and a
// screen reader is given the whole of it as one picture.
export async function stageDemo(win) {
  const doc = win.document;
  const work = doc.getElementById('work');
  const box = doc.querySelector('[data-demo]');
  const pick = (i) => doc.querySelector(`#work .marks button[data-mark="${i}"]`);
  const named = (name) => until(() => doc.getElementById('p-name')?.textContent.trim() === name, 2000);
  if (!work || !box || !pick(FIRST_MARK)) return [result('demo: its place is on the stage', false, 'missing')];
  const beside = win.innerWidth >= 1024;
  const onTrack = () => doc.documentElement.classList.contains('marks-track');
  // Playing each demo through takes seconds, so it is waited for at one size
  // of each kind (wide, short desktop, tablet, phone). Where the demo sits does
  // not depend on how far it has played, so the layout is checked at every size.
  const plays = [[1440, 800], [1024, 700], [768, 1024], [393, 852]].some(([w, h]) => win.innerWidth === w && win.innerHeight === h);

  const out = [];
  let typed = '';
  const pickerAt = new Set();
  const bold = {};
  // The Trading System last, so the chapter is left on the Mark the other checks expect.
  for (const [i, title, says] of [[5, 'E.G.O', 'log lunch $14 and split $60 dinner with Sam'], [1, 'Chaperone', 'it comes back BLOCK'], [FIRST_MARK, 'Systematic Trading System', 'state/KILL stops orders']]) {
    pick(i).click();
    await named(title);
    // Off the track the picker changes the Mark in place, wherever the page
    // is: bring the demo itself on screen, since a narrow stage is taller.
    if (!onTrack()) box.scrollIntoView({ behavior: 'instant', block: 'center' });
    const played = plays ? await until(() => box.classList.contains('is-played'), 9000) : null;
    if (!plays) await until(() => Boolean(box.querySelector('.demo')?.getAttribute('aria-label')?.includes(says)), 2000);
    const stage = doc.querySelector('#work .opener__stage').getBoundingClientRect();
    const name = doc.getElementById('p-name').getBoundingClientRect();
    const figure = box.querySelector('.demo');
    const demo = figure?.getBoundingClientRect();
    const steps = [...box.querySelectorAll('.demo__step')];
    const waiting = steps.filter((step) => step.classList.contains('is-wait') || !shown(step)).length;
    const label = figure?.getAttribute('aria-label') ?? '';
    const suit = doc.querySelector('#work .opener__suit').getBoundingClientRect();
    const inStage = Boolean(demo) && name.left >= stage.left - 1 && demo.left >= stage.left - 1 && demo.right <= stage.right + 1 && demo.top >= stage.top - 1 && demo.bottom <= stage.bottom + 1;
    // Narrow, the suit has its own place beside or below the demo.
    const clear = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
    const apart = inStage && (beside ? name.right <= demo.left : name.bottom <= demo.top + 1 && clear(demo, suit));
    pickerAt.add(Math.round(doc.querySelector('#work .marks').getBoundingClientRect().top - doc.querySelector('#work .opener').getBoundingClientRect().top));
    const role = doc.getElementById('p-role');
    bold[title] = [...role.children].filter((part) => Number(win.getComputedStyle(part).fontWeight) >= 600 && win.getComputedStyle(part).color === win.getComputedStyle(doc.getElementById('p-name')).color)
      .map((part) => part.textContent).join('|') + (Number(win.getComputedStyle(role).fontWeight) >= 600 ? ' in a bold line' : '');
    if (title === 'E.G.O') typed = box.querySelector('.demo__typed')?.textContent ?? '';
    if (plays) out.push(result(`demo: ${title} plays through`, played && steps.length >= 4 && waiting === 0, `played ${played}, ${waiting} of ${steps.length} steps waiting`));
    out.push(
      result(`demo: ${title}, the name then the demo, each whole on the stage`, apart, demo ? `name to ${Math.round(name.right)} × ${Math.round(name.bottom)}, demo ${Math.round(demo.left)}–${Math.round(demo.right)} × ${Math.round(demo.top)}–${Math.round(demo.bottom)}, suit ${Math.round(suit.left)}–${Math.round(suit.right)} × ${Math.round(suit.top)}–${Math.round(suit.bottom)}, stage to ${Math.round(stage.right)} × ${Math.round(stage.top)}–${Math.round(stage.bottom)}` : 'missing'),
      result(`demo: ${title}, no sideways scroll`, doc.documentElement.scrollWidth <= win.innerWidth, `${doc.documentElement.scrollWidth} in ${win.innerWidth}`),
      result(`demo: ${title}, a screen reader is given it as one picture`, figure?.getAttribute('role') === 'img' && label.includes(says) && figure.querySelector('.demo__run')?.getAttribute('aria-hidden') === 'true', label),
    );
  }
  out.push(result('demo: only what a project won is in bold and full ink on its stage',
    bold.Chaperone === 'Top 9 of 250+' && bold['E.G.O'] === '' && bold['Systematic Trading System'] === '', JSON.stringify(bold)));
  out.push(result('demo: the picker stays where it is when another project is chosen', pickerAt.size === 1, `${[...pickerAt].join(', ')}px down the stage`));
  if (plays) out.push(result('demo: E.G.O\'s message is typed out whole', typed === 'log lunch $14 and split $60 dinner with Sam', typed));
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return out;
}

// A picture of the project itself (`shot`, js/marks.js) stands under the
// links of its sheet or its row, once, and nowhere else. Off the track the
// rows are inside the one sheet, which is filled again for each Mark chosen:
// a row keeps its picture through that. The file is read here, inside the
// check, as markCount does.
async function shots(win, rows) {
  const doc = win.document;
  let MARKS;
  try {
    ({ MARKS } = await import('../js/marks.js'));
  } catch (error) {
    return [result('shots: js/marks.js can be read', false, error.message)];
  }
  const wrong = () => rows.filter((row) => {
    const shot = MARKS[Number(row.dataset.more)]?.shot;
    const figures = [...row.querySelectorAll('.paper__shot')];
    if (!shot) return figures.length > 0;
    const img = figures[0]?.querySelector('img');
    return figures.length !== 1 || !img?.getAttribute('src').endsWith(`/${shot.file}`) || img.alt !== shot.alt
      || figures[0].querySelector('figcaption')?.textContent !== shot.caption;
  }).map((row) => row.querySelector('.more__name')?.textContent.trim());
  const onSheets = () => [...doc.querySelectorAll('#work .paper__shot img')].filter((img) => !img.closest('.more__row')).map((img) => img.getAttribute('src'));
  const named = (i) => until(() => doc.getElementById('p-name')?.textContent.trim() === MARKS[i].name, 2000);
  const before = wrong();
  // Another Mark with a stage and a picture: choose it, then the first again.
  const pick = STAGED.find((i) => i !== FIRST_MARK && MARKS[i]?.shot);
  let sheet = [];
  let after = [];
  if (pick !== undefined) {
    doc.querySelector(`#work .marks button[data-mark="${pick}"]`)?.click();
    await named(pick);
    sheet = onSheets();
    doc.querySelector(`#work .marks button[data-mark="${FIRST_MARK}"]`)?.click();
    await named(FIRST_MARK);
    after = wrong();
  }
  const files = [...new Set(MARKS.filter((p) => p.shot).map((p) => p.shot.file))];
  const codes = await Promise.all(files.map((file) => win.fetch(new URL(`img/previews/${file}`, doc.baseURI), { cache: 'no-store' }).then((response) => response.status, () => 0)));
  const missing = files.filter((file, i) => codes[i] !== 200);
  return [
    result('shots: a row shows its project\'s picture once, and only where there is one', before.length === 0, before.join(' | ')),
    result('shots: a chosen Mark\'s sheet shows its picture once', pick === undefined || sheet.filter((src) => src.endsWith(`/${MARKS[pick].shot.file}`)).length === 1, sheet.join(' ')),
    result('shots: the rows keep their pictures when another Mark is chosen', after.length === 0, after.join(' | ')),
    result('shots: every picture is a file that exists', missing.length === 0, missing.join(' ') || `${files.length} files`),
  ];
}

// The way to the code (`source`, js/marks.js) stands beside the way to a
// project's page, on its sheet and on its row: the repository that page itself
// links as its Source, and nothing where the page links none.
async function sources(win) {
  const doc = win.document;
  const { MARKS } = await import('../js/marks.js');
  const pages = new Map();
  const onPage = async (href) => {
    if (!pages.has(href)) {
      const text = await win.fetch(href, { cache: 'no-store' }).then((response) => response.text(), () => '');
      const page = new win.DOMParser().parseFromString(text, 'text/html');
      pages.set(href, [...page.querySelectorAll('.project__links a')].find((a) => /^Source\b/.test(a.textContent.trim()))?.href ?? '');
    }
    return pages.get(href);
  };
  const wrong = [];
  let seen = 0;
  const look = async () => {
    for (const ctas of doc.querySelectorAll('#work .ctas')) {
      const page = ctas.querySelector('.cta').href;
      const links = [...ctas.querySelectorAll('a.pill')];
      const want = await onPage(page);
      const fine = want
        ? links.length === 1 && links[0].href === want && links[0].target === '_blank' && /^Source\b.* for .+\(opens in a new tab\)/.test(links[0].textContent)
        : links.length === 0;
      if (!fine) wrong.push(`${page.split('/').pop()}: ${links.map((a) => a.href).join(' ') || 'none'}, its page ${want || 'none'}`);
      seen += 1;
    }
  };
  for (const i of [...STAGED.filter((mark) => mark !== FIRST_MARK), FIRST_MARK]) {
    doc.querySelector(`#work .marks button[data-mark="${i}"]`)?.click();
    await until(() => doc.getElementById('p-name')?.textContent.trim() === MARKS[i].name, 2000);
    await look();
  }
  const linked = [...pages.values()].filter(Boolean).length;
  return result('sources: a project\'s sheet and row link the code its own page links, and only then', wrong.length === 0 && linked > 0 && linked < pages.size,
    wrong.join(' | ') || `${linked} of ${pages.size} pages, ${seen} looked at`);
}

// The index (js/projects.js): the projects without a stage, a row each below
// the last stage's sheet. The picker's link lands on it; a row opens in place
// to that project's words and a link to a page that exists, and closes the
// row open before it where the browser groups <details> by name.
export async function moreIndex(win) {
  const doc = win.document;
  const index = doc.getElementById('more-work');
  const link = doc.querySelector('#work .marks a');
  const rows = [...doc.querySelectorAll('#more-work .more__row')].filter(shown);
  if (!index || !link || rows.length < 2) return [result('index: it follows the stages', false, `${rows.length} rows`)];
  const pictures = await shots(win, rows);
  const toCode = await sources(win);
  // A result ("2nd place") is the first part of its project's role, set
  // apart on the row; the rest of the role follows it, and nothing is lost.
  const { MARKS } = await import('../js/marks.js');
  const marks = rows.map((row) => {
    const role = MARKS[row.dataset.more].role;
    const mark = row.querySelector('.more__award');
    const said = row.querySelector('.more__role').textContent;
    return { mark, kept: mark ? role === `${mark.textContent} · ${said.slice(mark.textContent.length + 1)}` : said === role };
  });
  const won = {
    ok: marks.every((m) => m.kept) && marks.some((m) => m.mark && shown(m.mark)) && marks.some((m) => !m.mark),
    detail: `${marks.filter((m) => m.mark).map((m) => m.mark.textContent).join(' | ')}; ${marks.filter((m) => !m.kept).length} lost`,
  };
  link.click();
  await wait(300);
  const top = Math.round(index.getBoundingClientRect().top);
  const focused = doc.activeElement?.id === 'more-title';
  // On the pinned track, the way to the index is lit while it is read.
  const track = doc.documentElement.classList.contains('marks-track');
  // The links are lit on the frame after the scroll (projects.js).
  const frame = !track || await drawn(win);
  const lit = !track || [...doc.querySelectorAll('[data-rail-marks] a, #work .marks a')].every((a) => a.getAttribute('aria-current') === 'location');
  const [first, second] = rows;
  first.querySelector('summary').click();
  await wait(200);
  const cta = first.querySelector('.cta');
  const code = cta ? await win.fetch(cta.href, { cache: 'no-store' }).then((response) => response.status, () => 0) : 0;
  const filled = first.open && shown(first.querySelector('.points li')) && first.querySelector('.paper__line')?.textContent.trim().length > 0;
  // The row above closes as this one opens; the one pressed must not move.
  const was = second.getBoundingClientRect().top;
  second.querySelector('summary').click();
  await wait(200);
  const moved = Math.round(second.getBoundingClientRect().top - was);
  const grouped = !('name' in win.HTMLDetailsElement.prototype) || (second.open && !first.open);
  const names = rows.map((row) => row.querySelector('.more__name')?.textContent.trim()).join(' | ');
  second.open = false;
  first.open = false;
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [
    result('index: the picker\'s link lands on it', top >= -1 && top <= 120 && /^\+\d+/.test(link.textContent.trim()), `top ${top}, link "${link.textContent.trim()}"`),
    result('index: while it is read, its links say so', lit, `track ${track}, frame drawn ${frame}`),
    result('index: a row opens to its project, with a link to a page that exists', filled && code === 200, `${cta?.getAttribute('href')} ${code}`),
    result('index: opening another row closes the first', grouped, `first ${first.open}, second ${second.open}`),
    result('index: the row that was pressed stays where it was', Math.abs(moved) <= 2, `moved ${moved}px`),
    result('index: the picker\'s link moves focus to it', focused),
    result('index: every row says what its project is', rows.every((row) => row.querySelector('.more__line')?.textContent.trim().length > 10)),
    result('index: every row is named', rows.every((row) => row.querySelector('.more__name')?.textContent.trim()), names),
    result('index: a row whose role opens with a result sets it apart, and only such a row', won.ok, won.detail),
    ...pictures,
    toCode,
  ];
}

// A file of the market game the page has fetched, if any.
const marketFetched = (win) => win.performance.getEntriesByType('resource')
  .map((entry) => entry.name).filter((name) => /\/js\/market-(game|math)\.js/.test(name));

// The sizes the suite runs at which the market game's Lock in button must be
// in view as the window opens: every laptop and desktop size, and the phone
// the other market checks use. (The shorter phones scroll to it.)
const LOCK_IN_VIEW = [[1280, 650], [1440, 800], [1920, 1080], [1024, 700], [393, 852]];

// The market game (js/market-game.js) in its window (js/market-open.js).
// Nothing of it is there until a "Play the game" button is pressed: one on
// the Trading System's sheet at every size, and one in the hero only where
// the wide hero has room (at least 1024 wide, landscape and 650 tall, in a
// browser with :has()). Opened from the sheet, the game is played through:
// attempts, the best Sharpe, the sliders' words, 44px controls, the window's
// fit, its lines in all three looks (at two sizes), closing and opening
// again, the held page under a wheel, Lock in, Pause motion and another
// market. The window is closed again at the end, for the checks after this.
export async function marketGame(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const out = [];
  out.push(result('market: nothing of the game is on the page or fetched before a press', !doc.querySelector('.market, .market-window') && marketFetched(win).length === 0, marketFetched(win).join(' ') || 'none'));

  // The sheets: on the track each staged Mark has its own; off it the one
  // sheet shows the Mark chosen, so Chaperone is chosen there and then the
  // Trading System again. The index's rows inside a sheet are not the sheet.
  const track = root.classList.contains('marks-track');
  const own = (sheet, selector) => [...(sheet?.querySelectorAll(selector) ?? [])].filter((node) => !node.closest('.more__row'));
  const sheetOf = (name) => [...doc.querySelectorAll('#work .paper')]
    .find((sheet) => !track || sheet.querySelector('.paper__mark')?.textContent.includes(name));
  const choose = async (i, name) => {
    doc.querySelector(`#work .marks button[data-mark="${i}"]`)?.click();
    return until(() => doc.getElementById('p-name')?.textContent.trim() === name, 2000);
  };
  let chaperone;
  if (track) {
    chaperone = sheetOf('Chaperone') ? own(sheetOf('Chaperone'), '[data-market-open]').length : -1;
  } else {
    chaperone = await choose(1, 'Chaperone') ? own(sheetOf('Chaperone'), '[data-market-open]').length : -1;
    await choose(FIRST_MARK, 'Systematic Trading System');
  }
  const trading = (track || doc.getElementById('p-name')?.textContent.trim() === 'Systematic Trading System') ? sheetOf('Systematic Trading System') : null;
  const pictures = own(trading, '.paper__shot img');
  const plays = own(trading, '.paper__play [data-market-open]');
  const button = plays[0];
  const after = (a, b) => Boolean(a && b && a.compareDocumentPosition(b) & win.Node.DOCUMENT_POSITION_FOLLOWING);
  out.push(result('market: the Trading System’s sheet has its picture, then one play button; Chaperone’s has none',
    pictures.length === 1 && plays.length === 1 && after(pictures[0], button) && chaperone === 0,
    `track ${track}, ${pictures.length} pictures, ${plays.length} buttons, Chaperone ${chaperone}`));

  // The hero's button, where it shows, is clear of everything around it. The
  // pitch is measured by its words: its box runs down to make room for the button.
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  const hero = doc.querySelector('#top .hero__play');
  const room = win.innerWidth >= WIDE && win.innerWidth > win.innerHeight && win.innerHeight >= 650 && win.CSS.supports('selector(:has(*))');
  const clear = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
  const words = (node) => {
    const range = doc.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  if (!hero) {
    out.push(result('market: the hero’s play button is there', false, 'missing'));
  } else if (!room) {
    out.push(result('market: the hero’s play button is hidden where the hero has no room for it', !shown(hero) && win.getComputedStyle(hero).display === 'none', win.getComputedStyle(hero).display));
  } else {
    const b = hero.getBoundingClientRect();
    const around = [
      ['portrait', doc.querySelector('#top .hero__portrait')],
      ['pitch', doc.querySelector('#top .hero__lede')],
      ...[...doc.querySelectorAll('#top .hero__actions .pill, #top .hero__proof a, #top .theme, #top .theme-cycle, #top [data-motion-toggle]')].filter(shown).map((el) => [el.textContent.trim().slice(0, 16) || el.className, el]),
    ];
    const boxOf = (el) => (el.matches('.hero__lede') ? words(el) : el.matches('.hero__portrait') ? portraitOf(win) : el.getBoundingClientRect());
    const hits = around.filter(([, el]) => !el || !clear(b, boxOf(el))).map(([what]) => what);
    // Ten around it (the portrait, the pitch, two actions, four awards and
    // two switches), so a renamed one cannot drop out of the count unseen.
    out.push(result('market: the hero’s play button shows, at least 44px tall and clear of the portrait, the pitch, the actions, the awards and the switches',
      shown(hero) && b.height >= 44 && around.length >= 10 && hits.length === 0,
      `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}×${Math.round(b.height)}; ${around.length} around it; over: ${hits.join(', ') || 'none'}`));

    // Pressed, it opens the window too. A press on the backdrop, begun and
    // ended there, closes it with focus back on this button.
    hero.click();
    const opened = await until(() => doc.querySelector('dialog.market-window[open]'), 8000);
    let shut = false;
    if (opened) {
      const r = opened.getBoundingClientRect();
      const spot = { clientX: r.left / 2, clientY: r.top + 24, bubbles: true, cancelable: true };
      opened.dispatchEvent(new win.PointerEvent('pointerdown', spot));
      opened.dispatchEvent(new win.MouseEvent('click', spot));
      shut = await letGo(win, opened);
    }
    out.push(result('market: the hero’s button opens the window too, and a press on its backdrop closes it, with focus back on that button and the page where it was',
      Boolean(opened) && shut && doc.activeElement === hero && Math.abs(win.scrollY) <= 1,
      `opened ${Boolean(opened)}, closed ${shut}, focus on ${doc.activeElement?.textContent.trim().slice(0, 20)}, page at ${Math.round(win.scrollY)}`));
    // Focus is left on the hero's button. The sheet's button below is
    // pressed without moving focus, as a Mac's Safari and Firefox press a
    // button, so its window must still hand focus back to it, not to the
    // hero, which would bring itself into view (js/deck.js) and scroll the
    // page away: see "Close lets the page go" below.
  }
  if (!button) return out;

  // Pressed, as a visitor would, from where it is on the page.
  button.scrollIntoView({ behavior: 'instant', block: 'center' });
  await wait(300);
  const at = win.scrollY;
  const pageWidth = doc.body.getBoundingClientRect().width;
  button.click();
  const dialog = await until(() => doc.querySelector('dialog.market-window[open]'), 8000);
  out.push(result('market: the sheet’s button opens one window, with focus in it and the page held where it was',
    Boolean(dialog) && doc.querySelectorAll('.market-window').length === 1 && Boolean(dialog?.contains(doc.activeElement)) && root.classList.contains('market-open')
      && Math.abs(doc.body.getBoundingClientRect().width - pageWidth) <= 0.5 && Math.abs(win.scrollY - at) <= 1,
    `${doc.querySelectorAll('.market-window').length} windows, focus on ${doc.activeElement?.textContent.trim().slice(0, 20)}, body ${pageWidth} to ${doc.body.getBoundingClientRect().width}, page ${Math.round(at)} to ${Math.round(win.scrollY)}`));
  if (!dialog) return out;

  // On opening, the whole Lock in button is in view without scrolling, on a
  // laptop's screen as on a tall one. (Measured by hand at 1280×720,
  // 1366×768, 1536×864 and 1024×768, which the suite does not run.)
  if (LOCK_IN_VIEW.some(([w, h]) => win.innerWidth === w && win.innerHeight === h)) {
    await wait(100);
    const lockBox = dialog.querySelector('[data-market-lock]')?.getBoundingClientRect();
    const frame = dialog.getBoundingClientRect();
    out.push(result('market: on opening, the whole Lock in button is in view without scrolling',
      Boolean(lockBox) && dialog.scrollTop === 0 && lockBox.top >= frame.top && lockBox.bottom <= Math.min(frame.bottom, win.innerHeight) + 0.5,
      `button ${Math.round(lockBox?.top ?? 0)}–${Math.round(lockBox?.bottom ?? 0)} in a window ${Math.round(frame.top)}–${Math.round(frame.bottom)}, scrolled ${dialog.scrollTop}`));
  }

  const toggle = doc.querySelector('[data-menu] [data-motion-toggle]') ?? doc.querySelector('[data-motion-toggle]');
  try {
    const $ = (hook) => dialog.querySelector(`[data-market-${hook}]`);
    const lookback = $('lookback');
    const hold = $('hold');
    const tries = () => $('tries')?.textContent.trim();
    // A slider moved by hand ends in a change; both are sent.
    const move = (input) => {
      input.dispatchEvent(new win.Event('input', { bubbles: true }));
      input.dispatchEvent(new win.Event('change', { bubbles: true }));
    };
    const set = (input, value) => {
      input.value = String(value);
      move(input);
    };
    const first = tries();
    const home = Number(lookback.value);
    set(lookback, home + 1);
    const moved = tries();
    set(lookback, home);
    const back = tries();
    out.push(result('market: attempts start at 1, a new setting counts once and going back to one is free', first === '1' && moved === '2' && back === '2', `${first}, ${moved}, ${back}`));

    // Six settings not tried before, each set on both sliders at once.
    const sharpe = () => Number($('best').textContent.trim().replace('−', '-'));
    const bests = [sharpe()];
    for (const [l, h] of [[0, 0], [2, 1], [8, 5], [6, 2], [1, 4], [7, 0]]) {
      lookback.value = String(l);
      hold.value = String(h);
      move(hold);
      bests.push(sharpe());
    }
    out.push(result('market: the best Sharpe never goes down while six more settings are tried',
      bests.every((x, i) => Number.isFinite(x) && (i === 0 || x >= bests[i - 1])) && tries() === '8', `${bests.join(' ')}, ${tries()} attempts`));
    const spoken = [lookback, hold].map((input) => input.getAttribute('aria-valuetext') ?? '');
    out.push(result('market: both sliders say their place in days', spoken.every((text) => /\bdays?$/.test(text)), spoken.join(' | ')));
    out.push(result('market: the figures read Best Sharpe ratio, Beats-luck score, Attempts, and the notes follow them',
      after($('best'), $('score')) && after($('score'), $('tries')) && after($('tries'), dialog.querySelector('.market__notes'))));

    // Every control shown in the window, now and in the reveal below.
    const controls = () => [...dialog.querySelectorAll('input, button, summary, a')].filter(shown);
    const small = () => controls().filter((node) => {
      const box = node.getBoundingClientRect();
      return box.height < 44 || (node.tagName === 'BUTTON' && box.width < 44);
    }).map((node) => {
      const box = node.getBoundingClientRect();
      return `${node.textContent.trim().slice(0, 20) || node.className} ${Math.round(box.width)}×${Math.round(box.height)}`;
    });
    const tiny = small();

    // Below 720 wide the window is the screen; wider, the page shows around it.
    const box = dialog.getBoundingClientRect();
    const fits = win.innerWidth < 720
      ? box.left <= 0.5 && box.width >= win.innerWidth - 0.5 && box.height >= win.innerHeight - 0.5 && box.width <= win.innerWidth + 0.5
      : box.left >= 15.5 && box.right <= win.innerWidth - 15.5;
    const details = dialog.querySelector('details');
    if (details) details.open = true;
    dialog.scrollTop = dialog.scrollHeight;
    await wait(100);
    // The window ends with How this works: opened, its last words are the
    // last thing in the window.
    const last = details?.lastElementChild;
    const end = last?.getBoundingClientRect();
    const frame = dialog.getBoundingClientRect();
    const reached = Boolean(details?.open && end) && end.top >= frame.top - 0.5 && end.bottom <= Math.min(frame.bottom, win.innerHeight) + 0.5;
    out.push(result('market: the window fits the screen, with no sideways scroll, and its end can be scrolled to with How this works open',
      fits && dialog.scrollWidth <= dialog.clientWidth && reached,
      `window ${Math.round(box.left)}–${Math.round(box.right)} × ${Math.round(box.height)} in ${win.innerWidth}×${win.innerHeight}, scroll ${dialog.scrollWidth} in ${dialog.clientWidth}, last "${last?.textContent.trim().slice(0, 24)}" ${Math.round(end?.top ?? 0)}–${Math.round(end?.bottom ?? 0)} in ${Math.round(frame.top)}–${Math.round(frame.bottom)}`));
    if (details) details.open = false;
    dialog.scrollTop = 0;

    // The strategy's line against the window, and just holding drawn dashed,
    // in each look at two sizes (Dark elsewhere), ending in Dark.
    const luminance = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number)
      .map((c) => c / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const lines = () => {
      const stroke = win.getComputedStyle(dialog.querySelector('.market__mine')).stroke;
      const ground = win.getComputedStyle(dialog).backgroundColor;
      const [hi, lo] = [luminance(stroke), luminance(ground)].sort((x, y) => y - x);
      const dash = win.getComputedStyle(dialog.querySelector('.market__hold')).strokeDasharray;
      return { look: root.dataset.theme, value: (hi + 0.05) / (lo + 0.05), dash };
    };
    // Every text shown in the window against the ground it is painted on:
    // the backgrounds under it, see-through ones laid over what is beneath,
    // and its own colour, faded by any opacity on the way, laid over that.
    const ground = (el) => {
      const layers = [];
      for (let node = el; node; node = node.parentElement) {
        const paint = colourOf(win, win.getComputedStyle(node).backgroundColor);
        if (paint[3] > 0) layers.push(paint);
        if (paint[3] >= 1) break;
      }
      return layers.reverse().reduce((under, [r, g, b, a]) => [r, g, b].map((c, i) => c * a + under[i] * (1 - a)), [255, 255, 255]);
    };
    const texts = () => {
      const walker = doc.createTreeWalker(dialog, win.NodeFilter.SHOW_TEXT);
      let low = { value: Infinity, what: 'no text' };
      let count = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        if (!node.textContent.trim() || el.closest('.visually-hidden')) continue;
        const range = doc.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        if (box.width === 0 || box.height === 0 || win.getComputedStyle(el).visibility !== 'visible') continue;
        const under = ground(el);
        const [r, g, b, a] = colourOf(win, win.getComputedStyle(el).color);
        let alpha = a;
        for (let n = el; n && n !== dialog.parentElement; n = n.parentElement) alpha *= Number(win.getComputedStyle(n).opacity);
        const value = contrastRatio([r, g, b].map((c, i) => c * alpha + under[i] * (1 - alpha)), under);
        count += 1;
        if (value < low.value) low = { value, what: node.textContent.trim().slice(0, 24) };
      }
      return { look: root.dataset.theme, count, ...low };
    };
    const legible = (read) => read.every((s) => s.count > 0 && s.value >= 4.5);
    const legibleDetail = (read) => read.map((s) => `${s.look} ${s.count} texts, lowest ${s.value.toFixed(2)}:1 "${s.what}"`).join(' | ');

    const full = [[1440, 800], [393, 852]].some(([w, h]) => win.innerWidth === w && win.innerHeight === h);
    const look = async (name) => {
      doc.querySelector(`[data-menu] [data-theme-set="${name}"]`)?.click();
      await until(() => root.dataset.theme === name && !root.classList.contains('theme-swap'), 5000);
    };
    // Each look in turn at the two full sizes (Dark only elsewhere), reading
    // `measure` in each, and ending in Dark.
    const inEachLook = async (measure) => {
      const read = [measure()];
      try {
        if (full) {
          for (const name of ['light', 'xmas', 'dark']) {
            await look(name);
            read.push(measure());
          }
        }
      } finally {
        if (full) await look('dark');
        win.localStorage.setItem('theme', 'dark');
      }
      return read;
    };
    const allLooks = (seen) => (!full || ['dark', 'light', 'xmas'].every((name) => seen.some((s) => s.look === name))) && root.dataset.theme === 'dark';
    const seen = await inEachLook(() => ({ ...lines(), words: texts() }));
    const legibleBefore = seen.map((s) => s.words);
    out.push(result('market: the strategy’s line at least 3:1 on the window, and just holding dashed, in every look checked',
      seen.every((s) => s.value >= 3 && /\d/.test(s.dash)) && allLooks(seen),
      seen.map((s) => `${s.look} ${s.value.toFixed(2)}:1 dash ${s.dash}`).join(' | ')));
    out.push(result('market: every text in the window at least 4.5:1 on its ground, in every look checked',
      legible(legibleBefore) && allLooks(legibleBefore), legibleDetail(legibleBefore)));

    // Closed and opened again: the page as it was, the attempts kept.
    const count = tries();
    // Read after time enough for a smooth scroll to show itself.
    dialog.querySelector('[data-market-close]').click();
    await letGo(win, dialog);
    await wait(800);
    const closed = { open: dialog.open, held: root.classList.contains('market-open'), focus: doc.activeElement === button, moved: Math.round(win.scrollY - at), afterHero: Boolean(hero && room) };
    out.push(result('market: Close lets the page go and gives focus back to the button, where the page was', !closed.open && !closed.held && closed.focus && Math.abs(closed.moved) <= 1, JSON.stringify(closed)));
    button.click();
    await until(() => dialog.open, 2000);
    out.push(result('market: opened again, the attempts are kept, in the same window', dialog.open && tries() === count && doc.querySelectorAll('.market-window').length === 1, `${tries()} of ${count}`));
    // Closed and opened again before a frame is drawn: the first close's event
    // comes with the window already open, and must not let the page go.
    dialog.querySelector('[data-market-close]').click();
    button.click();
    await until(() => dialog.open, 2000);
    await drawn(win);
    out.push(result('market: closed and opened again at once, the page is still held behind the window', dialog.open && root.classList.contains('market-open') && dialog.contains(doc.activeElement) && Math.abs(win.scrollY - at) <= 1,
      `open ${dialog.open}, held ${root.classList.contains('market-open')}, focus on ${doc.activeElement?.textContent.trim().slice(0, 20)}, page ${Math.round(at)} to ${Math.round(win.scrollY)}`));

    // A wheel over the window, at its top and turned up, so the window cannot
    // take it: js/glide.js must leave it alone with the page held.
    dialog.scrollTop = 0;
    const y = win.scrollY;
    const wheel = new win.WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true });
    dialog.querySelector('.market').dispatchEvent(wheel);
    await wait(300);
    const held = win.getComputedStyle(root).overflowY === 'hidden';
    out.push(result('market: with the page held, a wheel over the window is not cancelled and the page does not move', held && !wheel.defaultPrevented && Math.abs(win.scrollY - y) <= 1,
      `held ${held}, cancelled ${wheel.defaultPrevented}, page ${y} to ${win.scrollY}, glide on ${win.matchMedia('(hover: hover) and (pointer: fine)').matches}`));

    // The market has no number on show, so its just-holding line stands for it.
    const holding = () => dialog.querySelector('.market__hold')?.getAttribute('d');
    const number = holding();
    $('lock').click();
    const reveal = $('reveal');
    const heading = doc.getElementById(reveal?.getAttribute('aria-labelledby'));
    const fan = dialog.querySelectorAll('.market__fan path').length;
    const wiping = (dialog.querySelector('.market__future')?.getAnimations() ?? []).some((a) => a.playState === 'running');
    const study = [...(reveal?.querySelectorAll('a') ?? [])].filter((a) => a.href.endsWith('case-studies/trading-agent.html'));
    out.push(result('market: Lock in shows 100 futures and the middle one, wiping in, stops the sliders, and focuses the reveal, which says there was nothing to find and links the case study',
      fan === 100 && wiping && dialog.querySelectorAll('.market__middle').length === 1 && lookback.disabled && hold.disabled && Boolean(heading) && doc.activeElement === heading
        && /nothing to find/.test(reveal.textContent) && study.length === 1,
      `${fan} futures, wiping ${wiping}, disabled ${lookback.disabled} ${hold.disabled}, focus on ${doc.activeElement?.textContent.trim().slice(0, 30)}, ${study.length} case study links`));

    // The reveal replaces the search: the intro, the sliders, the figures,
    // the notes and the button are gone, the window is at its top, and the
    // verdict is clear of Close and its rim. The words give the figures.
    const searched = ['.market__intro', '.market__how', '.market__sliders', '.market__stats', '.market__notes', '[data-market-pass]', '[data-market-lock]'];
    const left = searched.filter((selector) => [...dialog.querySelectorAll(selector)].some(shown));
    const closing = dialog.querySelector('[data-market-close]').getBoundingClientRect();
    const rim = { left: closing.left - 8, right: closing.right + 8, top: closing.top - 8, bottom: closing.bottom + 8 };
    const verdict = heading?.getBoundingClientRect();
    const words = reveal?.querySelector('p')?.textContent ?? '';
    const sentence = new RegExp(`^Your best setting had a Sharpe ratio of −?\\d+\\.\\d\\d and a beats-luck score of \\d\\.\\d\\d after ${count} attempts?\\. Over 100 possible next years it averaged`);
    out.push(result('market: after Lock in only the title, the verdict, the chart, the words and the way on show, with the window at its top and the verdict clear of Close',
      left.length === 0 && shown(dialog.querySelector('.market__title')) && dialog.scrollTop === 0 && Boolean(verdict) && clear(verdict, rim)
        && verdict.top >= dialog.getBoundingClientRect().top && sentence.test(words),
      `still shown: ${left.join(', ') || 'none'}; scrolled ${Math.round(dialog.scrollTop)}; verdict ${Math.round(verdict?.top ?? 0)}–${Math.round(verdict?.bottom ?? 0)}, Close ${Math.round(closing.top)}–${Math.round(closing.bottom)}; "${words.slice(0, 110)}"`));
    const legibleAfter = await inEachLook(texts);
    out.push(result('market: after Lock in, every text in the window at least 4.5:1 on its ground, in every look checked',
      legible(legibleAfter) && allLooks(legibleAfter), legibleDetail(legibleAfter)));
    tiny.push(...small());
    out.push(result('market: every control in the window at least 44px tall, and every button 44px wide', tiny.length === 0, tiny.join(' | ') || `${controls().length} controls`));

    // Another market starts again: attempts at 1, sliders back, no fan.
    $('again').click();
    const again = { tries: tries(), fan: dialog.querySelectorAll('.market__fan path').length, same: holding() === number, free: !lookback.disabled && !hold.disabled };
    const searching = {
      hidden: searched.slice(0, 5).concat('[data-market-lock]').filter((selector) => !shown(dialog.querySelector(selector))),
      scrolled: Math.round(dialog.scrollTop), focus: doc.activeElement === lookback, status: $('status')?.textContent ?? 'missing',
    };
    set(lookback, Number(lookback.value) + 1);
    again.after = tries();
    out.push(result('market: Try another market starts again on a new one, with the sliders working and the fan gone',
      again.tries === '1' && again.after === '2' && again.free && again.fan === 0 && Boolean(number) && !again.same,
      JSON.stringify(again)));
    out.push(result('market: Try another market brings the search back, with the window at its top, focus on Look back and the status line empty',
      searching.hidden.length === 0 && searching.scrolled === 0 && searching.focus && searching.status === '', JSON.stringify(searching)));

    // Locked in with Pause motion on, the fan is drawn still.
    toggle?.click();
    await until(() => root.classList.contains('motion-paused'), 1000);
    $('lock').click();
    const future = dialog.querySelector('.market__future');
    const running = (future?.getAnimations() ?? []).filter((a) => a.playState === 'running').length;
    out.push(result('market: with Pause motion on, the fan has no running animation', root.classList.contains('motion-paused') && Boolean(future) && running === 0,
      `paused ${root.classList.contains('motion-paused')}, ${running} running (${wiping ? 'one' : 'none'} running without Pause)`));

    // Back with the window open changes the page behind it, so a hashchange
    // closes the window, with focus back on the button and the page held.
    // The hash names nothing, so nothing scrolls, and the address is put
    // back as it was, with no new entry in the history. It is given whole:
    // a bare '#...' would be read against this page's address, not the frame's.
    const address = win.location.href;
    const from = win.scrollY;
    const entries = win.history.length;
    win.location.replace(`${address.split('#')[0]}#market-hashchange`);
    const shutByHash = await letGo(win, dialog);
    win.history.replaceState(win.history.state, '', address);
    out.push(result('market: a hashchange (Back with the window open) closes the window, with focus back on the button and the page where it was',
      shutByHash && doc.activeElement === button && Math.abs(win.scrollY - from) <= 1 && win.location.href === address && win.history.length === entries,
      `closed ${shutByHash}, focus on ${doc.activeElement?.textContent.trim().slice(0, 20)}, page ${Math.round(from)} to ${Math.round(win.scrollY)}, history ${entries} to ${win.history.length}`));
  } finally {
    if (root.classList.contains('motion-paused')) toggle?.click();
    win.localStorage.removeItem('motion');
    if (dialog.open) dialog.querySelector('[data-market-close]')?.click();
    await letGo(win, dialog);
    win.scrollTo({ top: 0, behavior: 'instant' });
    await wait(100);
  }
  return out;
}

// An address with a market's number (/?seed=8231) opens the window on that
// market, with the opening figures worked out here from the same maths and
// formats. The window shows no link to its market.
export async function marketSeed(win) {
  const doc = win.document;
  const { makeMarket, strategyReturns, sharpe, luckScore, START } = await import('../js/market-math.js');
  const { formatSharpe, formatScore } = await import('../js/market-game.js');
  const returns = strategyReturns(makeMarket(8231), START.lookback, START.hold);
  const want = { best: formatSharpe(sharpe(returns)), score: formatScore(luckScore(returns, 1)), tries: '1' };
  const dialog = await until(() => doc.querySelector('dialog.market-window[open]'), 8000);
  const read = (hook) => dialog?.querySelector(`[data-market-${hook}]`)?.textContent.trim();
  const shows = { best: read('best'), score: read('score'), tries: read('tries') };
  return [
    result('replay: /?seed=8231 opens the window, which shows no link to its market', Boolean(dialog) && doc.documentElement.classList.contains('market-open') && !dialog.querySelector('a[href*="seed="], [data-market-seed]') && !/Link to market/.test(dialog.textContent), dialog ? `${dialog.querySelectorAll('a[href*="seed="]').length} links` : 'no window'),
    result('replay: it shows market 8231’s opening figures', shows.best === want.best && shows.score === want.score && shows.tries === want.tries, `shows ${JSON.stringify(shows)}, worked out ${JSON.stringify(want)}`),
  ];
}

// Any other seed (/?seed=abc) opens nothing, fetches nothing of the game and
// stays on the page.
export async function marketNoSeed(win) {
  const doc = win.document;
  await wait(1000);
  return [
    result('replay: /?seed=abc opens no window and fetches nothing of the game',
      !doc.querySelector('.market-window') && !doc.documentElement.classList.contains('market-open') && marketFetched(win).length === 0 && win.location.pathname === '/',
      `${win.location.pathname}, fetched ${marketFetched(win).join(' ') || 'none'}`),
  ];
}

// Contact's ending (js/finale.js): the hero's portrait at the foot of the last
// sheet, suited up whole once it is on screen. It is a picture only, kept
// whole on the sheet and clear of the words and links above or beside it, whatever
// the Copy button says. On the wide layout it is a picture of blocks, and live
// blocks build the suit where a graphics card can draw them: once, and no pointer
// moves them after.
export async function contactSuit(win) {
  const doc = win.document;
  const figure = doc.querySelector('#contact .contact__figure');
  const suit = figure?.querySelector('.contact__suit');
  const portrait = figure?.querySelector('.contact__portrait');
  if (!figure || !suit || !portrait) return [result('contact ending: the suited portrait is there', false, 'missing')];
  figure.scrollIntoView({ behavior: 'instant', block: 'end' });
  const wide = win.innerWidth >= WIDE && win.innerHeight >= 700;
  // The armour at the reactor, where the suit starts from; 0 without live blocks.
  const armour = () => {
    const box = figure.blocks && figure.querySelector('.contact__blocks')?.getBoundingClientRect();
    return box ? figure.blocks.at(box.left + box.width * 0.485, box.top + box.height * 0.814) : 0;
  };
  const begun = await untilDrawn(win, () => win.getComputedStyle(suit).getPropertyValue('--suit-k').trim() === '1' || armour() === 1, 10000, 30);
  const loaded = await until(() => [suit, portrait].every((img) => img.complete && img.naturalWidth > 0), 4000);
  const canvases = [...doc.querySelectorAll('.contact__blocks')];
  const live = figure.classList.contains('is-blocks');
  // The reactor is armoured first, so that is not yet the end of the drawing.
  const suited = begun && (!live || await untilDrawn(win, () => figure.classList.contains('is-suited'), 10000, 30));
  const before = figure.blocks?.frames;
  if (live) {
    const face = figure.getBoundingClientRect();
    for (let i = 0; i <= 8; i += 1) {
      const at = { clientX: face.left + (face.width * i) / 8, clientY: face.top + face.height * 0.3, pointerType: 'mouse', bubbles: true };
      (doc.elementFromPoint(at.clientX, at.clientY) ?? doc.body).dispatchEvent(new win.PointerEvent('pointermove', at));
      await drawn(win);
    }
    await drawn(win);
  }
  const after = figure.blocks?.frames;
  const clear = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
  // The words as set, not their boxes: a paragraph's box runs the column's width.
  const extent = (node) => {
    const range = doc.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  const named = (words) => words.map(([node]) => node.textContent.trim().slice(0, 20)).join(', ') || 'none';
  // Where it all stands now, and which of the words and links the picture is over.
  const stand = () => {
    const section = doc.getElementById('contact').getBoundingClientRect();
    const s = suit.getBoundingClientRect();
    // What shows of the picture: the portrait's box, and the suit's full width
    // from the shoulders down (above them its picture is empty at the sides).
    const f = figure.getBoundingClientRect();
    const shoulders = { left: s.left, right: s.right, top: s.top + s.height * 0.45, bottom: s.bottom };
    const words = [
      ...[...doc.querySelectorAll('#contact .contact__invite, #contact .contact__address')].map((node) => [node, extent(node)]),
      ...[...doc.querySelectorAll('#contact .contact__copy:not([hidden]), #contact .contact__links .pill')].map((node) => [node, node.getBoundingClientRect()]),
    ];
    return { section, s, words, hits: words.filter(([, box]) => !clear(f, box) || !clear(shoulders, box)) };
  };
  // The Copy button says its longest word when the clipboard refuses, so it is
  // made to here, and then left to go back to "Copy". Whether the `copy` check's
  // own press has worn off yet makes no difference to either.
  const button = doc.querySelector('#contact .contact__copy');
  const { clipboard } = win.navigator;
  if (clipboard) clipboard.writeText = () => Promise.reject(new Error('refused'));
  button.click();
  if (clipboard) delete clipboard.writeText;
  const said = await until(() => button.textContent === 'Selected', 1000);
  const pressed = stand();
  const word = extent(button);
  const room = Math.min(word.left - button.getBoundingClientRect().left, button.getBoundingClientRect().right - word.right);
  const back = await until(() => button.textContent === 'Copy', 10000);
  const rest = stand();
  const { section, s, hits } = rest;
  const place = ({ section: sheet }, box) => [box.left - sheet.left, box.top - sheet.top, box.width, box.height];
  const moved = pressed.words.filter(([, box], i) => {
    const from = place(rest, rest.words[i][1]);
    return place(pressed, box).some((n, k) => Math.abs(n - from[k]) > 0.5);
  });
  const quiet = figure.getAttribute('aria-hidden') === 'true' && [suit, portrait].every((img) => img.getAttribute('alt') === '');
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  return [
    result('contact ending: the suit is whole once it is on screen', suited && loaded, `begun ${begun}, whole ${suited}, loaded ${loaded}`),
    result('contact ending: on the sheet, clear of the words and links', s.left >= section.left - 1 && s.right <= section.right + 1 && hits.length === 0,
      `suit ${Math.round(s.left)}–${Math.round(s.right)} × ${Math.round(s.top)}–${Math.round(s.bottom)}, sheet ${Math.round(section.left)}–${Math.round(section.right)}; over: ${named(hits)}`),
    result('contact ending: still clear of them while the Copy button says its longest word', said && pressed.hits.length === 0, `says Selected ${said}; over: ${named(pressed.hits)}`),
    result('contact ending: a press of Copy moves nothing, and its word fits in the button', said && back && moved.length === 0 && room >= 4, `says Selected ${said}, Copy again ${back}; moved: ${named(moved)}; ${room.toFixed(1)}px beside the word`),
    result('contact ending: a picture only, hidden from a screen reader', quiet),
    result('contact ending: on a wide screen the pictures are of blocks', !wide || [suit, portrait].every((img) => /evan-blocks/.test(img.currentSrc)), [suit, portrait].map((img) => img.currentSrc.split('/').pop()).join(', ')),
    result('contact ending: live blocks build the suit where a graphics card can draw them', canBlocks(win) ? live && canvases.length === 1 && canvases[0].getAttribute('aria-hidden') === 'true' : !live && canvases.length === 0, `${canvases.length} canvases, in blocks ${live}`),
    result('contact ending: the blocks are never smaller than 5px', !live || figure.blocks.pitch >= 5, live ? `${figure.blocks.pitch.toFixed(1)}px` : 'stills'),
    result('contact ending: the pointer does not move it', !live || after === before, live ? `${before} frames, then ${after}` : 'stills'),
  ];
}

// The hero's entrance (editions.css): the name rises a word at a time, the
// portrait settles in front of it and the pitch fades in, once, within two
// seconds, and leaves nothing on them. The pitch says what he builds, so it is
// whole in the first half second and starts no lower than the 8px of its fade. The row of links above is never part
// of it, so it works from the first frame. The name still reads "Evan Yap".
export async function heroEntrance(win) {
  const doc = win.document;
  const title = doc.querySelector('#top .hero__title');
  const parts = [...doc.querySelectorAll('#top .hero__word, #top .hero__portrait, #top .hero__lede')];
  if (!title || parts.length < 4) return [result('hero entrance: the name in words, the portrait and the pitch', false, `${parts.length} parts`)];
  const running = () => parts.some((part) => part.getAnimations().some((a) => a.playState === 'running'));
  const over = await until(() => !running(), 2500);
  const clean = parts.every((part) => {
    const style = win.getComputedStyle(part);
    // Live blocks stand in for the portrait, which waits out of sight behind them.
    return style.opacity === (part.closest('.is-blocks') ? '0' : '1') && style.clipPath === 'none' && (style.translate === 'none' || style.translate === '0px') && style.filter === 'none';
  });
  const pitch = win.getComputedStyle(doc.querySelector('#top .hero__lede'));
  const pitchIn = parseFloat(pitch.animationDelay) + parseFloat(pitch.animationDuration);
  const fade = [...doc.styleSheets].flatMap((sheet) => [...sheet.cssRules]).find((rule) => rule instanceof win.CSSKeyframesRule && rule.name === pitch.animationName);
  const from = fade?.findRule('0%')?.style.translate ?? 'none';
  const links = [...doc.querySelectorAll('#top .box__nav a, #top .hero__actions a')];
  const still = links.length > 0 && links.every((link) => [link, ...doc.querySelectorAll('#top .box__nav, #top .hero__actions, #top .box__role')].every((node) => node.getAnimations().length === 0));
  return [
    result('hero entrance: over within two seconds, nothing left on it', over && clean, `over ${over}, clean ${clean}`),
    result('hero entrance: the pitch is whole within half a second, from 8px away', pitchIn <= 0.5 && /^0px 8px$/.test(from), `${pitchIn}s, from ${from}`),
    result('hero entrance: the links above are never part of it', still),
    result('hero entrance: the name still reads Evan Yap', title.textContent === 'Evan Yap' && doc.querySelectorAll('#top .hero__word').length === 2, title.textContent),
  ];
}

// A project page's title carries the name the home page hands over as the
// page changes (figures.css, projects.js), so the two morph into each other.
export function pageMorph(win) {
  const slug = win.location.pathname.match(/\/([a-z0-9-]+)\.html$/)?.[1];
  const title = win.document.querySelector('h1.project__title');
  const named = title ? win.getComputedStyle(title).viewTransitionName : 'missing';
  return [result('page: its title is named for the change from the home page', named === `t-${slug}`, named)];
}

// The pause motion button (js/pause.js): one beside every theme switch, each
// at least 44px and clear of it. Pressed, it is remembered, every button says
// so, and the loops stop; pressed again, they run. The snow is in Christmas,
// so it is asked for here at the sizes `themes` uses too. The hero's live blocks
// stand still as well, but still turn where the pointer is.
export async function pauseMotion(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const buttons = [...doc.querySelectorAll('[data-motion-toggle]')];
  const inMenu = doc.querySelector('[data-menu] [data-motion-toggle]');
  win.scrollTo({ top: 0, behavior: 'instant' });
  await wait(100);
  const boxes = buttons.filter(shown).map((button) => button.getBoundingClientRect());
  const others = [...doc.querySelectorAll('.theme, .theme-cycle, .nav__menu, .rail__name, .rail__resume, .box__nav a, .hero__proof a, .hero__actions .pill')].filter(shown).map((el) => el.getBoundingClientRect());
  const over = boxes.filter((a) => others.some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
  const out = [
    result('pause: a named button on the rail and in the menu, and in the hero', buttons.length === (doc.getElementById('top') ? 3 : 2) && buttons.every((button) => button.textContent.trim() === 'Pause motion'), `${buttons.length} buttons`),
    result('pause: at least 44px, clear of the controls beside it', boxes.length > 0 && over.length === 0 && boxes.every((box) => box.width >= 44 && box.height >= 44), boxes.map((box) => `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}`).join(' | ')),
  ];
  if (!inMenu) return out;
  const full = [[1440, 800], [393, 852]].some(([w, h]) => win.innerWidth === w && win.innerHeight === h);
  const pick = async (name) => {
    doc.querySelector(`[data-menu] [data-theme-set="${name}"]`)?.click();
    await until(() => root.dataset.theme === name && !root.classList.contains('theme-swap'), 5000);
  };
  const looping = () => doc.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length;
  const snow = () => doc.querySelector('canvas.snow');
  const said = (value) => buttons.every((button) => button.getAttribute('aria-pressed') === value);
  const figure = canBlocks(win) ? doc.querySelector('#top [data-helmet]') : null;
  const frames = () => figure.blocks?.frames ?? NaN;
  const resting = () => untilDrawn(win, () => !figure.classList.contains('is-revealing'), 6000, 120);
  try {
    if (full) {
      await pick('xmas');
      await until(snow, 6000);
    }
    // Between two idle waves the blocks stand still anyway, so the button is
    // pressed while one is crossing.
    const crossing = figure && await until(() => figure.blocks?.running && !figure.classList.contains('is-revealing'), 8000);
    inMenu.click();
    await wait(100);
    out.push(result('pause: pressed, it is remembered and every button says so', said('true') && win.localStorage.getItem('motion') === 'paused' && root.classList.contains('motion-paused'), String(win.localStorage.getItem('motion'))));
    out.push(result('pause: nothing on the page loops, and no snow falls', looping() === 0 && !snow(), `${looping()} looping, snow ${Boolean(snow())}`));
    if (figure) {
      const head = headOf(figure.getBoundingClientRect());
      const [x, y] = [head.left + head.width / 2, head.top + head.height / 2];
      const leave = () => doc.getElementById('top').dispatchEvent(new win.PointerEvent('pointerleave', { pointerType: 'mouse' }));
      leave();
      await resting();
      const before = frames();
      await wait(400);
      const after = frames();
      figure.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
      await drawn(win);
      const turned = figure.inkAt?.(x, y) ?? NaN;
      leave();
      await resting();
      out.push(result('pause: the blocks in the hero stand still, and turn only under the pointer', crossing && after === before && turned > 0.5, `${crossing ? '' : 'no wave was crossing, '}${after - before} frames in 400 ms, ${turned} under the pointer`));
    }
    inMenu.click();
    const again = !full || await until(() => snow() && looping() > 0, 6000);
    out.push(result('pause: pressed again, motion is back', again && said('false') && win.localStorage.getItem('motion') === null && !root.classList.contains('motion-paused'), `${looping()} looping`));
    if (figure) {
      await wait(300); // the frame drawn for the button itself
      const before = frames();
      out.push(result('pause: pressed again, the blocks move by themselves', await until(() => frames() > before, 8000), `from ${before} frames to ${frames()}`));
    }
  } finally {
    win.localStorage.removeItem('motion');
    if (full) await pick('dark');
    win.localStorage.setItem('theme', 'dark');
  }
  return out;
}

// The three looks (js/theme.js, css/themes.css, js/snow.js). Every other
// check reads the page in Dark; this one finds a switch on every size, and at
// four sizes chooses Light, then Christmas, then Dark again from the menu's
// row and reads what each should change: the ground, the text greys at 4.5:1
// on it, the stages that stay dark in Light, Christmas's snow and a snowball
// packed from its drift, and that the choice is remembered.
export async function themes(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const pick = (name) => doc.querySelector(`[data-menu] [data-theme-set="${name}"]`);
  const steps = [...doc.querySelectorAll('[data-theme-next]')];
  const out = [
    result('themes: a row of three in the menu, and a one-button switch', pick('dark') && pick('light') && pick('xmas') && steps.length > 0, `${doc.querySelectorAll('[data-menu] [data-theme-set]').length} in the menu, ${steps.length} buttons`),
    result('themes: the page opens in the remembered look', root.dataset.theme === 'dark' && pick('dark')?.getAttribute('aria-pressed') === 'true', root.dataset.theme),
  ];
  const full = [[1440, 800], [1024, 700], [768, 1024], [393, 852]].some(([w, h]) => win.innerWidth === w && win.innerHeight === h);
  if (!full || !pick('light')) return out;

  const rgb = (value) => colourOf(win, value).slice(0, 3);
  const luminance = (value) => relativeLuminance(rgb(value));
  const ratio = (a, b) => contrastRatio(rgb(a), rgb(b));
  const tokens = (el) => (name) => win.getComputedStyle(el).getPropertyValue(name).trim();
  // The lowest contrast among the text greys on the surfaces they sit on.
  const weakest = (read, fgs, bgs) => {
    let low = { value: Infinity, pair: '' };
    fgs.forEach((fg) => bgs.forEach((bg) => {
      const value = ratio(read(fg), read(bg));
      if (value < low.value) low = { value, pair: `${fg} on ${bg}` };
    }));
    return low;
  };
  const greys = ['--text', '--text-2', '--muted', '--dim'];
  const grounds = ['--bg', '--grey-900', '--grey-850', '--card-top'];
  const sheet = doc.querySelector('.slab--paper');
  const meta = () => doc.querySelector('meta[name="theme-color"]')?.content;
  const choose = async (name) => {
    pick(name).click();
    await until(() => root.dataset.theme === name && !root.classList.contains('theme-swap'), 5000);
    return root.dataset.theme === name;
  };

  try {
    const chrome = { dark: meta() };

    const light = await choose('light');
    chrome.light = meta();
    const page = tokens(root);
    out.push(result('Light: chosen, shown as pressed and remembered', light && win.localStorage.getItem('theme') === 'light' && pick('light').getAttribute('aria-pressed') === 'true', `${root.dataset.theme}, stored ${win.localStorage.getItem('theme')}`));
    out.push(result('Light: the ground is light', luminance(page('--bg')) > 0.6, page('--bg')));
    let low = weakest(page, [...greys, '--accent'], grounds);
    out.push(result('Light: every text grey and the accent at least 4.5:1 on its grounds', low.value >= 4.5, `${low.pair} ${low.value.toFixed(2)}:1`));
    out.push(result('Light: solid pill text at least 4.5:1', ratio(page('--bg'), page('--text')) >= 4.5, ratio(page('--bg'), page('--text')).toFixed(2)));
    if (sheet) {
      low = weakest(tokens(sheet), [...greys, '--accent'], ['--bg', '--card', '--card-top']);
      out.push(result('Light: the sheets’ greys and accent at least 4.5:1', low.value >= 4.5, `${low.pair} ${low.value.toFixed(2)}:1`));
      const stages = [doc.getElementById('work'), doc.querySelector('.about__plate')].filter(Boolean);
      const dim = stages.every((stage) => luminance(tokens(stage)('--bg')) < 0.02 && luminance(tokens(stage)('--text')) > 0.8);
      out.push(result('Light: the Projects chapter and the reactor’s plate stay dark', stages.length === 2 && dim, `${stages.length} stages`));
    }

    const xmas = await choose('xmas');
    chrome.xmas = meta();
    const snowing = await until(() => doc.querySelector('canvas.snow'), 6000);
    const night = tokens(root);
    out.push(result('Christmas: chosen and remembered', xmas && win.localStorage.getItem('theme') === 'xmas', `${root.dataset.theme}, stored ${win.localStorage.getItem('theme')}`));
    out.push(result('Christmas: the ground is dark', luminance(night('--bg')) < 0.02, night('--bg')));
    // Pine, and seen as pine: green well ahead of red and blue, not a black with a tint.
    const pine = (value) => {
      const [r, g, b] = rgb(value);
      return g >= 24 && g > r * 1.8 && g > b * 1.25;
    };
    out.push(result('Christmas: the ground is a green that is seen as green', pine(night('--bg')), rgb(night('--bg')).join(' ')));
    // A project's stage, and the field at the head of its page, are the pine too, not its own paint.
    const stage = doc.querySelector('.opener');
    const field = doc.querySelector('body[data-mark]');
    if (stage || field) {
      const read = () => (stage ? win.getComputedStyle(stage).backgroundColor : tokens(field)('--field'));
      // The stage eases to its new colour over 0.6s.
      await until(() => pine(read()), 2000);
      const ground = read();
      out.push(result('Christmas: a project’s stage or page field is pine, not its own paint', pine(ground), rgb(ground).join(' ')));
    }
    const hero = doc.getElementById('top');
    if (hero) {
      const trees = win.getComputedStyle(hero, '::before');
      out.push(result('Christmas: pines stand at the foot of the hero, behind it and out of its way', trees.content !== 'none' && trees.pointerEvents === 'none' && trees.zIndex === '0' && parseFloat(trees.height) <= 140, `${trees.height}, z ${trees.zIndex}`));
    }
    // Lights along the top of the screen: three fixed layers, none taking a click, none taller than 40px.
    const strings = [win.getComputedStyle(root, '::before'), win.getComputedStyle(doc.body, '::before'), win.getComputedStyle(doc.body, '::after')];
    const strung = strings.every((layer) => layer.position === 'fixed' && layer.pointerEvents === 'none' && layer.backgroundImage !== 'none' && parseFloat(layer.height) <= 40 && parseFloat(layer.top) === 0);
    const bulbs = parseFloat(strings[1].getPropertyValue('--sag')) + 2 + 2 * parseFloat(strings[1].getPropertyValue('--bulb-h'));
    out.push(result('Christmas: lights are strung along the top of the screen, out of the page’s way', strung && bulbs > 8 && bulbs <= 26, `${strings.map((layer) => layer.position).join(' ')}, bulbs end at ${bulbs}px`));
    low = weakest(night, [...greys, '--accent'], grounds);
    out.push(result('Christmas: every text grey and the accent at least 4.5:1 on its grounds', low.value >= 4.5, `${low.pair} ${low.value.toFixed(2)}:1`));
    if (sheet) {
      low = weakest(tokens(sheet), [...greys, '--accent'], ['--bg', '--card', '--card-top']);
      out.push(result('Christmas: the sheets’ greys and accent at least 4.5:1', low.value >= 4.5, `${low.pair} ${low.value.toFixed(2)}:1`));
    }
    const pill = doc.querySelector('.pill--solid');
    if (pill) {
      const style = win.getComputedStyle(pill);
      out.push(result('Christmas: the red button’s text at least 4.5:1', ratio(style.color, style.backgroundColor) >= 4.5, `${style.color} on ${style.backgroundColor}`));
    }
    // In Contact the red is the resume's alone; the two beside it stay plain.
    const links = [...doc.querySelectorAll('.contact__links .pill--solid')];
    if (links.length) {
      const berry = rgb(night('--berry')).join();
      const red = (el) => rgb(win.getComputedStyle(el).backgroundColor).join() === berry;
      await until(() => links.some(red), 1500);
      const reds = links.filter(red);
      const clear = links.every((el) => {
        const style = win.getComputedStyle(el);
        return ratio(style.color, style.backgroundColor) >= 4.5;
      });
      out.push(result('Christmas: in Contact only the resume button is red, and every button reads at 4.5:1', reds.length === 1 && /resume/i.test(reds[0].getAttribute('href')) && clear, `${reds.length} red of ${links.length}`));
    }
    // On a phone the hero ends in its two buttons. They stand above the drift
    // at the foot of the screen, and the hint that says how to play (said
    // once, so it is asked for again here) sits above the pitch.
    const actions = doc.querySelector('#top .hero__actions');
    if (actions && win.innerWidth < 600) {
      win.scrollTo({ top: 0, behavior: 'instant' });
      await until(() => ['1', 'none'].includes(win.getComputedStyle(doc.querySelector('.box')).scale), 1500);
      const hero = doc.getElementById('top').getBoundingClientRect();
      const foot = Math.max(...[...actions.querySelectorAll('.pill')].map((pill) => pill.getBoundingClientRect().bottom));
      out.push(result('Christmas: on a phone the hero’s buttons stand above the drift, on one screen', hero.height <= win.innerHeight + 1 && hero.bottom - foot >= 28,
        `${Math.round(hero.bottom - foot)}px clear, hero ${Math.round(hero.height)} of ${win.innerHeight}`));
      const ask = async (ms) => {
        win.sessionStorage.removeItem('snow-hint');
        win.localStorage.removeItem('snow-hint');
        await choose('dark');
        await choose('xmas');
        return await until(() => doc.querySelector('.snow-hint'), 6000) && until(() => doc.querySelector('.snow-hint.is-in span'), ms);
      };
      // Asked as a page one second old would ask, then at the age this one is.
      win.performance.now = () => 1000;
      const early = await ask(3600);
      delete win.performance.now;
      out.push(result('Christmas: on a page just opened the snow hint waits for the portrait’s own sweep', Boolean(doc.querySelector('.snow-hint')) && !early, early ? 'shown inside 3.6s' : 'not in the first 3.6s'));
      const words = await ask(14000);
      if (words) await until(() => win.getComputedStyle(words.parentElement).translate === 'none', 1500);
      const said = words?.getBoundingClientRect();
      const pitch = doc.querySelector('#top .hero__lede').getBoundingClientRect();
      out.push(result('Christmas: on a phone the snow hint sits above the pitch and the buttons', Boolean(said) && said.top > 60 && said.bottom <= pitch.top && said.bottom <= actions.getBoundingClientRect().top,
        said ? `hint to ${Math.round(said.bottom)}, pitch from ${Math.round(pitch.top)}` : 'no hint'));
    }
    const canvas = doc.querySelector('canvas.snow');
    out.push(result('Christmas: snow falls on a canvas that is out of the page’s way', snowing && canvas?.getAttribute('aria-hidden') === 'true' && win.getComputedStyle(canvas).pointerEvents === 'none', snowing ? win.getComputedStyle(canvas).pointerEvents : 'no canvas'));
    // A click on the drift at the foot of the screen packs a snowball.
    doc.body.dispatchEvent(new win.MouseEvent('click', { bubbles: true, clientX: win.innerWidth / 2, clientY: win.innerHeight - 3 }));
    const ball = await until(() => doc.querySelector('.snowfield .snowball'), 2000);
    out.push(result('Christmas: a click on the drift packs a snowball', ball));
    // A click on a link there is the link's own: no snowball is packed for it.
    const before = doc.querySelectorAll('.snowball').length;
    const link = doc.createElement('button');
    link.type = 'button';
    doc.body.append(link);
    link.dispatchEvent(new win.MouseEvent('click', { bubbles: true, clientX: 40, clientY: win.innerHeight - 3 }));
    link.remove();
    out.push(result('Christmas: a click on a control packs none', doc.querySelectorAll('.snowball').length === before));
    out.push(result('Christmas: no sideways scroll', root.scrollWidth <= win.innerWidth, `${root.scrollWidth} in ${win.innerWidth}`));

    const dark = await choose('dark');
    const cleared = await until(() => !doc.querySelector('canvas.snow, .snowfield, .snowball'), 2000);
    out.push(result('Dark again: the lights come down', win.getComputedStyle(doc.body, '::before').content === 'none' && win.getComputedStyle(root, '::before').content === 'none', win.getComputedStyle(doc.body, '::before').content));
    out.push(result('Dark again: chosen, remembered, and the snow is gone', dark && cleared && win.localStorage.getItem('theme') === 'dark', `${root.dataset.theme}, cleared ${cleared}`));
    out.push(result('themes: the browser bar’s colour follows the look', new Set(Object.values(chrome)).size === 3 && meta() === chrome.dark, Object.values(chrome).join(' ')));
  } finally {
    // Whatever happened above, the next page is checked in Dark.
    win.localStorage.setItem('theme', 'dark');
  }
  return out;
}

// The gap from the foot of the name to the top of the pitch's words before the
// ways to the summary were added, measured in Dark (see briefWay). The first
// two were measured again when the pitch grew by a line: it takes four lines
// at 1280x650 and five at 1440x800, so its words start one line higher.
const PITCH_ROOM = { '1280x650': 69.23, '1440x800': 99.59, '1024x700': 156.19 };

// The ways to the summary page from the hero, read from the top of the page.
// Where "Play the game" shows and the screen is wide for its height, a pill
// comes before it; everywhere else "Summary" ends the hero's top links. One
// of the two shows, never both, and the pitch keeps its room under the name.
export async function briefWay(win) {
  const doc = win.document;
  win.scrollTo({ top: 0, behavior: 'instant' });
  await drawn(win);
  const pill = doc.querySelector('#top .hero__brief');
  const link = doc.querySelector('#top .box__brief');
  const room = win.innerWidth >= WIDE && win.innerWidth > win.innerHeight && win.innerHeight >= 650 && win.CSS.supports('selector(:has(*))');
  // The pill needs more than Play's room: it must clear the portrait, which
  // grows with the screen's height, so it shows only where the screen is wide
  // for its height (measured at 1024 to 1920 wide; css/market.css says the same).
  const pillRoom = room && win.matchMedia('(min-width: 1280px) and (min-aspect-ratio: 16 / 9), (min-width: 1440px) and (min-aspect-ratio: 8 / 5)').matches;
  const pillOn = Boolean(pill) && shown(pill);
  const linkOn = Boolean(link) && shown(link);
  const out = [result('summary: exactly one way to it shows in the hero',
    Boolean(pill && link) && pillOn !== linkOn && pillOn === pillRoom,
    `pill ${pill ? pillOn : 'missing'}, link ${link ? linkOn : 'missing'}, room for the pill ${pillRoom}`)];

  const clear = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
  const words = (node) => {
    const range = doc.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  const switches = [...doc.querySelectorAll('#top .theme, #top .theme-cycle, #top [data-motion-toggle]')].filter(shown);
  const named = (el) => el.textContent.trim().slice(0, 16) || el.className;
  if (pillRoom) {
    const play = doc.querySelector('#top .hero__play');
    const p = pill?.getBoundingClientRect();
    const b = play?.getBoundingClientRect();
    const around = [
      ['portrait', doc.querySelector('#top .hero__portrait')],
      ['pitch', doc.querySelector('#top .hero__lede')],
      ...[...doc.querySelectorAll('#top .hero__actions .pill, #top .hero__proof a')].filter(shown).map((el) => [named(el), el]),
      ...switches.map((el) => [named(el), el]),
    ];
    const boxOf = (el) => (el.matches('.hero__lede') ? words(el) : el.matches('.hero__portrait') ? portraitOf(win) : el.getBoundingClientRect());
    const hits = p ? around.filter(([, el]) => !el || !clear(p, boxOf(el))).map(([what]) => what) : [];
    // The portrait is the one that comes closest, so each of the pair keeps at
    // least 16px from it (from its head where the portrait is the large one),
    // not merely off it.
    const face = doc.querySelector('#top .hero__portrait') && portraitOf(win);
    const spare = p && b && face ? Math.min(...[p, b].map((a) => Math.max(face.left - a.right, a.left - face.right, face.top - a.bottom, a.top - face.bottom))) : -Infinity;
    // Ten around it (the portrait, the pitch, two actions, four awards and
    // two switches), so a renamed one cannot drop out of the count unseen.
    out.push(result('summary: the pill reads 60-second summary, before Play the game on one line, at least 44px tall, clear of everything around it, and both 16px from the portrait',
      Boolean(p && b) && pillOn && shown(play) && pill.textContent.trim() === '60-second summary'
        && Math.abs(p.top - b.top) <= 1 && Math.abs(p.height - b.height) <= 1 && b.left >= p.right + 8 && p.height >= 44 && Boolean(pill.compareDocumentPosition(play) & win.Node.DOCUMENT_POSITION_FOLLOWING)
        && around.length >= 10 && hits.length === 0 && spare >= 16,
      p && b ? `“${pill.textContent.trim()}” ${Math.round(p.left)},${Math.round(p.top)} ${Math.round(p.width)}×${Math.round(p.height)}; play ${Math.round(b.left)}–${Math.round(b.right)} at ${Math.round(b.top)}, ${Math.round(b.height)} tall; ${spare.toFixed(1)}px from the portrait; ${around.length} around it; over: ${hits.join(', ') || 'none'}` : 'missing'));

    // Play the game stays hidden until the page's script shows it; the pill
    // keeps its place all the while, so a click aimed at it lands on it.
    if (pill && play && pillOn) {
      const was = play.hidden;
      let early;
      let late;
      try {
        play.hidden = true;
        await drawn(win);
        early = pill.getBoundingClientRect().left;
        play.hidden = false;
        await drawn(win);
        late = pill.getBoundingClientRect().left;
      } finally {
        play.hidden = was;
        await drawn(win);
      }
      out.push(result('summary: the pill does not move when Play the game appears', Math.abs(early - late) <= 1,
        `left ${early.toFixed(1)} before, ${late.toFixed(1)} after`));
    }
  } else {
    const links = [...doc.querySelectorAll('#top .box__nav a')];
    const boxes = links.map((a) => a.getBoundingClientRect());
    const last = boxes.at(-1);
    const tops = boxes.map((box) => box.top);
    // The role by its words, which may run past its box where its column is narrow.
    const others = [doc.querySelector('#top .box__role'), ...switches].filter(Boolean);
    const hits = links.flatMap((a, i) => others.filter((el) => !clear(boxes[i], el.matches('.box__role') ? words(el) : el.getBoundingClientRect())).map((el) => `${a.textContent.trim()} over ${named(el).slice(0, 12)}`));
    out.push(result('summary: the hero’s links end with Summary, on one line inside the screen, clear of the role and the switches',
      links.length === 4 && links.every(shown) && links.at(-1).textContent.trim() === 'Summary'
        && Math.max(...tops) - Math.min(...tops) <= 1 && last.right <= win.innerWidth && boxes.every((box) => box.height >= 44)
        && others.length >= 2 && hits.length === 0,
      `${links.map((a) => a.textContent.trim()).join(', ')}; tops ${tops.map(Math.round).join(' ')}; last ends ${Math.round(last?.right ?? 0)} of ${win.innerWidth}; heights ${boxes.map((box) => Math.round(box.height)).join(' ')}; over: ${hits.join(', ') || 'none'}`));
    // On a wide screen without the pill, Email me and the resume share the links' row.
    // Systems draw the same words at different widths (GitHub's runner drew this row
    // 10px wider than a Mac), so a bare "no overlap" passes on one and fails on the
    // next: the row must keep a real gap.
    if (win.innerWidth >= WIDE) {
      const actions = [...doc.querySelectorAll('#top .hero__actions .pill')].filter(shown);
      const near = links.flatMap((a, i) => actions.filter((el) => !clear(boxes[i], el.getBoundingClientRect())).map((el) => `${a.textContent.trim()} over ${named(el)}`));
      const start = Math.min(...actions.map((el) => el.getBoundingClientRect().left));
      const spare = start - (last?.right ?? 0);
      out.push(result('summary: on a wide screen the hero’s links keep at least 16px from Email me and the resume',
        actions.length === 2 && near.length === 0 && spare >= 16,
        `links end ${Math.round(last?.right ?? 0)}, actions start ${Math.round(start)}, ${spare.toFixed(1)}px between; over: ${near.join(', ') || 'none'}`));
    }
  }

  const before = PITCH_ROOM[`${win.innerWidth}x${win.innerHeight}`];
  if (before !== undefined) {
    const gap = words(doc.querySelector('#top .hero__lede')).top - doc.querySelector('#top .hero__title').getBoundingClientRect().bottom;
    out.push(result('summary: the pitch keeps its room under the name', gap >= before - 1, `${gap.toFixed(2)}px, ${before}px before`));
  }

  out.push(result('summary: both ways lead to the summary page',
    pill?.getAttribute('href') === 'brief.html' && link?.getAttribute('href') === 'brief.html',
    `pill ${pill?.getAttribute('href')}, link ${link?.getAttribute('href')}`));
  return out;
}

// GitHub and LinkedIn on the first screen: the same links Contact gives, each
// showing whole, and a few presses of Tab from the top of the page.
export async function heroProfiles(win) {
  const doc = win.document;
  await atFirstScreen(win);
  const stops = [...doc.querySelectorAll('a[href], button, [tabindex="0"]')]
    .filter((el) => shown(el) && !el.closest('[inert]') && win.getComputedStyle(el).visibility === 'visible' && !el.disabled);
  return ['GitHub', 'LinkedIn'].map((name) => {
    const link = [...doc.querySelectorAll('#top .box__nav a')].find((el) => el.textContent.trim().startsWith(name));
    const contact = [...doc.querySelectorAll('#contact a')].find((el) => el.href === link?.href);
    const box = link?.getBoundingClientRect();
    const stop = stops.indexOf(link) + 1;
    return result(`hero: ${name} is on the first screen, among the first six stops of Tab, and is the link Contact gives`,
      Boolean(link && contact) && shown(link) && box.left >= 0 && box.right <= win.innerWidth && box.bottom <= win.innerHeight
        && link.target === contact.target && link.rel === contact.rel && link.textContent.includes('opens in a new tab')
        && stop >= 1 && stop <= 6,
      link ? `${link.href}, stop ${stop}, ${Math.round(box.left)} to ${Math.round(box.right)} of ${win.innerWidth}; in Contact ${Boolean(contact)}` : 'missing');
  });
}

// The pitch says when he graduates, in the summary page's words, then when he
// is free. The lines run on beside the portrait, never up against it.
export async function heroDates(win) {
  const doc = win.document;
  win.scrollTo({ top: 0, behavior: 'instant' });
  await drawn(win);
  const when = doc.querySelector('#top .hero__when');
  const plain = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const summary = await win.fetch('/brief.html').then((response) => response.text(), () => '');
  const graduates = [...new win.DOMParser().parseFromString(summary, 'text/html').querySelectorAll('.brief__when')]
    .map((line) => plain(line.textContent)).find((line) => line.startsWith('Graduating')) ?? '';
  const says = plain(when?.textContent);
  const range = doc.createRange();
  range.selectNodeContents(doc.querySelector('#top .hero__ask'));
  const words = range.getBoundingClientRect();
  const face = portraitOf(win);
  const beside = win.innerWidth >= 1200 && win.innerWidth > win.innerHeight;
  return [
    result('hero: the pitch gives the graduation date, as the summary page does, before when he is free',
      Boolean(when) && shown(when) && graduates !== '' && says.startsWith(`${graduates}. Part-time`), `“${says}”; the summary “${graduates}”`),
    result('hero: what he is looking for is inside the screen, and 16px from the portrait beside it',
      words.left >= 0 && words.right <= win.innerWidth && (!beside || face.left - words.right >= 16),
      `ends ${Math.round(words.right)}, portrait from ${Math.round(face.left)}, screen ${win.innerWidth}`),
  ];
}

// Every slide-out menu, the home page's and each project page's, ends with
// Summary, the way to the summary page. The link is read where it leads, so a
// relative brief.html on a /work/ page (/work/brief.html, no page) fails.
export function briefLink(win) {
  const items = [...win.document.querySelectorAll('.menu__links li')];
  const to = [...win.document.querySelectorAll('.menu__links a')].filter((a) => new URL(a.href).pathname === '/brief.html');
  const last = items.at(-1)?.querySelector('a');
  return [result('menu: its last link is Summary, to the summary page',
    to.length === 1 && to[0] === last && last.textContent.trim() === 'Summary',
    `${to.length} to the summary; last ${last?.textContent.trim()} ${last?.getAttribute('href')}`)];
}

// The 60-second summary page (brief.html). Its names, dates and figures are
// copies of the home page's, so the home page is read too, and a fact that is
// on one and not the other fails. Each must be on both, white space folded.
const BRIEF_FACTS = [
  'Engineering student, SUTD', 'AI Business Consultant Intern, Univers',
  'AI Business Consultant Intern', 'Aug 2026', 'Jan 2027', 'three teammates', 'Senior Director', 'C-level executive',
  'EvanYapFitness', '30 paying clients', 'Sept 2024', 'Jan 2026',
  'B.Eng. Engineering Systems and Design', 'M.Sc. Technology Entrepreneurship', 'May 2030',
  'STEP Scholarship', '1 of 6',
  '1st place', 'Daytona HackSprint Singapore',
  'People’s Choice', 'Indigitous #HACK SG', 'Top 9 of 250+',
  'QwenWork x Hashmeta AI One-Person Company Hackathon', 'Top 5 of 100 entries',
  'Corporate Website Revamp Challenge', '2nd place', 'Vietnam’s Grand Challenge Hackathon',
  'Looking for AI, software and quant internships.', 'Part-time or remote from Feb 2027, full-time from Aug 2027.',
];
// Every run of white space, &nbsp; included, as one space.
const folded = (text) => text.replace(/\s+/g, ' ');

// The page's facts are the home page's; it fits one laptop screen and reads
// at 4.5:1 in every look, with colours only in Christmas; the resume, the
// email and the full site are one press away, with or without its script, and
// so is every project an award names; search engines leave it out; and on a
// narrow screen it stacks in order.
export async function brief(win) {
  const doc = win.document;
  const root = doc.documentElement;
  const read = async (path) => (await win.fetch(path)).text();
  const parse = (text) => new win.DOMParser().parseFromString(text, 'text/html');
  const home = parse(await read('/index.html'));
  const homeText = folded(home.body.textContent);
  const pageText = folded(doc.body.textContent);
  const main = doc.querySelector('main');
  const boxes = [...doc.querySelectorAll('main section')];
  const links = [...doc.querySelectorAll('a[href]')];
  const email = doc.querySelector('a[data-contact-link]');
  const resume = links.find((a) => a.getAttribute('href').endsWith('resume/Evan-Yap-Resume.pdf'));
  const site = links.find((a) => folded(a.textContent).includes('See the full site'));
  // What is read is the summary page itself, not an error page in its place.
  const ours = doc.body.classList.contains('brief');
  const out = [];

  const offPage = BRIEF_FACTS.filter((fact) => !pageText.includes(fact));
  const offHome = BRIEF_FACTS.filter((fact) => !homeText.includes(fact));
  out.push(result('brief: every fact is on the page and on the home page', offPage.length === 0 && offHome.length === 0,
    `not on the page: ${offPage.join(' | ') || 'none'}; not on the home page: ${offHome.join(' | ') || 'none'}`));

  // A figure that ends a sentence is read without its full stop.
  const figures = [...new Set([...folded(main?.textContent ?? '').matchAll(/\d[\d,.]*\+?/g)].map(([found]) => found.replace(/[.,]+$/, '')))];
  const stray = figures.filter((figure) => !homeText.includes(figure));
  out.push(result('brief: every figure on it is on the home page too', figures.length > 0 && stray.length === 0, stray.length ? `not on the home page: ${stray.join(' ')}` : figures.join(' ')));

  const tel = doc.querySelector('a[href^="tel:" i]');
  const number = pageText.match(/\+65|\b[689]\d{3}[ -]?\d{4}\b/);
  out.push(result('brief: no phone number', ours && !tel && !number, tel?.getAttribute('href') ?? number?.[0] ?? ''));

  // The looks, in turn. A change of look runs the pills' colour transitions,
  // so each look is read once they have finished.
  const fits = [[1440, 800], [1280, 720]].some(([w, h]) => win.innerWidth === w && win.innerHeight === h);
  const settle = async () => {
    await drawn(win);
    return until(() => doc.getAnimations().length === 0, 10000);
  };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
  // The colour under an element: every background from the page down to it, laid one over the next.
  const groundOf = (el) => {
    const layers = [];
    for (let node = el; node; node = node.parentElement) layers.push(colourOf(win, win.getComputedStyle(node).backgroundColor));
    return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255]);
  };
  const texts = [...doc.body.querySelectorAll('*')].filter((el) => shown(el) && [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()));
  const weakest = () => texts.map((el) => {
    const bg = groundOf(el);
    return { el, value: contrastRatio(over(colourOf(win, win.getComputedStyle(el).color), bg), bg) };
  }).sort((a, b) => a.value - b.value)[0];
  const tall = [];
  const low = [];
  let plain = result('brief: colours only, in Christmas too', false, 'not read');
  try {
    for (const name of ['dark', 'light', 'xmas']) {
      root.dataset.theme = name;
      const still = await settle();
      if (root.scrollHeight > win.innerHeight) tall.push(`${name} ${root.scrollHeight} of ${win.innerHeight}`);
      const weak = weakest();
      if (!weak || weak.value < 4.5) low.push(`${name}: ${weak ? `“${folded(weak.el.textContent).trim().slice(0, 32)}” ${weak.value.toFixed(2)}:1` : 'no text'}`);
      if (name === 'xmas') {
        const body = doc.body;
        // The string's lights on the body and its wire on the page's own layer.
        const lights = [win.getComputedStyle(body, '::before').content, win.getComputedStyle(body, '::after').content, win.getComputedStyle(root, '::before').content];
        const loaded = win.performance.getEntriesByType('resource').map((entry) => entry.name).filter((entry) => entry.endsWith('/js/main.js') || /three/.test(entry));
        const canvas = doc.querySelector('canvas');
        const moving = doc.getAnimations().length;
        plain = result('brief: colours only, in Christmas too', ours && still && !canvas && lights.every((content) => content === 'none') && moving === 0 && loaded.length === 0,
          `canvas ${Boolean(canvas)}, lights ${lights.join(' ')}, ${moving} animations, scripts ${loaded.join(' ') || 'none'}`);
      }
    }
  } finally {
    root.dataset.theme = 'dark';
    await settle();
  }
  if (fits) out.push(result('brief: it fits one screen, in every look', ours && tall.length === 0, tall.join(' | ') || `${root.scrollHeight} of ${win.innerHeight}`));
  out.push(result('brief: every text at least 4.5:1 on its ground, in every look', ours && texts.length > 0 && low.length === 0, low.join(' | ') || `${texts.length} texts`));

  const h1 = [...doc.querySelectorAll('h1')];
  const h2 = [...doc.querySelectorAll('h2')].map((h) => folded(h.textContent).trim());
  const firstH2 = doc.querySelector('h2');
  // Nothing, a small label included, sits above a box's heading.
  const headed = boxes.length === 3 && boxes.every((box) => box.firstElementChild?.tagName === 'H2');
  const h3Above = [...doc.querySelectorAll('h3')].filter((h) => !firstH2 || (h.compareDocumentPosition(firstH2) & win.Node.DOCUMENT_POSITION_FOLLOWING)).length;
  out.push(result('brief: one h1, Evan Yap, and three boxes headed Experience, Education and Awards',
    h1.length === 1 && folded(h1[0].textContent).trim() === 'Evan Yap' && h2.join(',') === 'Experience,Education,Awards' && headed && h3Above === 0,
    `h1 ${h1.map((h) => h.textContent.trim()).join(',')}; h2 ${h2.join(',')}; boxes headed ${headed}; h3 above an h2 ${h3Above}`));

  const mailed = await until(() => email?.getAttribute('href')?.startsWith('mailto:'), 5000);
  const nameLink = h1[0]?.querySelector('a');
  out.push(result('brief: the resume, the email and the full site are one press away',
    resume?.target === '_blank' && mailed && nameLink?.getAttribute('href') === '/' && site?.getAttribute('href') === '/',
    `resume ${resume?.getAttribute('href')} ${resume?.target}, email ${email?.getAttribute('href')}, name ${nameLink?.getAttribute('href')}, full site ${site?.getAttribute('href')}`));

  // Each award leads to its project's page and says its name as that page does;
  // the code and the profile are the ones the home page's first screen links.
  const awards = [...doc.querySelectorAll('.brief__list--awards li')].map((item) => item.querySelector('a[href^="/work/"]'));
  const names = await Promise.all(awards.map(async (a) => a && folded(parse(await read(a.getAttribute('href'))).querySelector('h1')?.textContent ?? '').trim()));
  const named = awards.length === 5 && awards.every((a, i) => names[i] && folded(a.querySelector('u')?.textContent ?? '') === names[i]);
  const profiles = [...doc.querySelectorAll('.brief__links a')];
  const homes = [...home.querySelectorAll('#top .box__nav a[target="_blank"]')].map((a) => a.getAttribute('href'));
  const linked = profiles.length === 2 && profiles.every((a) => homes.includes(a.getAttribute('href')) && a.target === '_blank' && a.rel.includes('noopener') && shown(a));
  out.push(result('brief: each award names and links its project, and the code and the profile are linked', named && linked,
    `${names.join(' | ')}; ${profiles.map((a) => a.getAttribute('href')).join(' ')}`));
  const apart = Math.min(...profiles.map((a) => email.getBoundingClientRect().left - a.getBoundingClientRect().right));
  if (win.matchMedia('(min-width: 1024px) and (orientation: landscape)').matches) out.push(result('brief: the profile links stand clear of the buttons', apart >= 24, `${Math.round(apart)}px`));

  if (win.matchMedia('(min-width: 1024px) and (max-height: 700px) and (orientation: landscape)').matches) {
    const ask = doc.querySelector('.brief__ask')?.getBoundingClientRect();
    out.push(result('brief: a short window has what he is looking for above the boxes', Boolean(ask) && ask.bottom <= doc.querySelector('.brief__boxes').getBoundingClientRect().top && ask.bottom <= win.innerHeight,
      ask ? `${Math.round(ask.top)}–${Math.round(ask.bottom)} of ${win.innerHeight}` : 'missing'));
  }

  const bare = parse(await read('/brief.html')).querySelector('a[data-contact-link]');
  out.push(result('brief: without its script, Email me goes to the home page’s Contact', bare?.getAttribute('href') === '/#contact', bare?.getAttribute('href') ?? 'no link'));

  const robots = doc.querySelector('meta[name="robots"]')?.content ?? '';
  const sitemap = await read('/sitemap.xml');
  out.push(result('brief: search engines are told not to list it, and the sitemap leaves it out', /noindex/.test(robots) && !/brief/.test(sitemap), `robots “${robots}”, sitemap names it ${/brief/.test(sitemap)}`));

  out.push(plain);

  const meta = (selector) => doc.querySelector(selector)?.getAttribute('content') ?? doc.querySelector(selector)?.getAttribute('href');
  const card = {
    title: doc.title, og: meta('meta[property="og:title"]'), url: meta('meta[property="og:url"]'), canonical: meta('link[rel="canonical"]'), image: meta('meta[property="og:image"]'),
  };
  const homeImage = home.querySelector('meta[property="og:image"]')?.getAttribute('content');
  out.push(result('brief: the share card says Evan Yap in 60 seconds',
    card.title === 'Evan Yap in 60 seconds' && card.og === card.title && card.url === 'https://www.evanyap.com/brief' && card.canonical === card.url && Boolean(homeImage) && card.image === homeImage,
    Object.values(card).join(' | ')));

  const own = [...new Set(links.map((a) => new URL(a.href, win.location.href)).filter((url) => url.origin === win.location.origin).map((url) => url.pathname + url.search))];
  const answers = await Promise.all(own.map(async (path) => ({ path, ok: (await win.fetch(path).catch(() => null))?.ok })));
  const dead = answers.filter((answer) => !answer.ok).map((answer) => answer.path);
  out.push(result('brief: every link on it leads somewhere', own.length > 0 && dead.length === 0, dead.length ? `no answer: ${dead.join(' ')}` : own.join(' ')));

  // Wherever css/brief.css's one-screen layout does not apply (a tall tablet included).
  if (!win.matchMedia('(min-width: 1024px) and (orientation: landscape)').matches) {
    const rects = boxes.map((box) => box.getBoundingClientRect());
    const stacked = rects.length === 3 && rects.every((rect, i) => i === 0 || rect.top >= rects[i - 1].bottom - 0.5);
    const buttons = [email, resume].map((el) => el?.getBoundingClientRect().bottom ?? Infinity);
    const ask = doc.querySelector('.brief__ask').getBoundingClientRect();
    const above = rects.length > 0 && Math.max(...buttons) <= ask.top && ask.bottom <= rects[0].top;
    out.push(result('brief: on a narrow screen what he is looking for comes under the buttons, then the boxes in order', stacked && above,
      `boxes ${rects.map((rect) => `${Math.round(rect.top)}-${Math.round(rect.bottom)}`).join(', ')}; asked at ${Math.round(ask.top)}-${Math.round(ask.bottom)}; buttons end ${buttons.map(Math.round).join(', ')}`));
    const taps = [...awards, ...profiles, site].map((a) => ({ a, height: a?.getBoundingClientRect().height ?? 0 }));
    const short = taps.filter(({ height }) => height < 43.5);
    out.push(result('brief: on a narrow screen every link in it is 44px tall', short.length === 0, short.map(({ a, height }) => `${folded(a?.textContent ?? '')} ${height}`).join(' | ') || `${taps.length} links`));
  }
  return out;
}
