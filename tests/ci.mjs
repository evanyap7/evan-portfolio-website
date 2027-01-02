// Runs the browser checks in tests/ headless and exits non-zero on any failure.
//   node tests/ci.mjs        (locally uses installed Chrome; in CI uses Playwright's Chromium)
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { TILE } from '../js/blocks-grid.js';
import { MARKS } from '../js/marks.js';
import { parseScope, scopeQuery } from './scope.js';

const PORT = 4178;
// --scope=reduced --slug=<slug> runs the updater's reduced browser gate; the default runs everything.
const scope = parseScope(process.argv.slice(2));
// Whether a screenshot is one flat colour: the ground, with nothing drawn on it.
// The page reads it, as node has no way to open a PNG.
const blank = (tab, shot) => tab.evaluate(async (src) => {
  const image = Object.assign(new Image(), { src });
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const pixels = new Uint32Array(context.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
  return pixels.every((pixel) => pixel === pixels[0]);
}, `data:image/png;base64,${shot.toString('base64')}`);
// What the hero's blocks cannot start without: a name, the files to refuse, and
// how their requests are known.
const BLOCKS_NEED = [
  ['blocks', '**/js/blocks.js', /\/js\/blocks\.js$/],
  ['layers', '**/img/blocks/*', /\/img\/blocks\//],
  ['three.js', '**/npm/three@*/**', /\/npm\/three@/],
];
// Whether this browser can run the hero's ink, which draws to float buffers.
const canInk = (tab) => tab.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  return Boolean(gl && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')));
});
// How the hero stands once its blocks could not start: the ink has their place,
// over the stills of the blocks, and lays the suit under a real mouse. Where this
// browser cannot run the ink either, the circle shows it.
const heroWithoutBlocks = async (tab) => {
  const figure = '#top [data-helmet]';
  const able = await canInk(tab);
  const inked = able && await tab.waitForSelector(`${figure}.is-ink`, { timeout: 60000 }).then(() => true, () => false);
  // The one stroke after load may be under way: let it drain first.
  if (inked) await tab.waitForFunction((selector) => !document.querySelector(selector).classList.contains('is-revealing'), figure, { timeout: 30000 }).catch(() => {});
  // The suit is read at the collar, under the chin, where it is solid.
  const face = await tab.locator('#top .hero__portrait').boundingBox();
  const x = face.x + face.width * 0.5;
  const y = face.y + face.height * 0.45;
  await tab.mouse.move(x - 120, y);
  await tab.mouse.move(x, y, { steps: 8 });
  if (!inked) await tab.waitForFunction(() => Number(getComputedStyle(document.querySelector('#top .hero__helmet')).opacity) > 0.9, null, { timeout: 10000 }).catch(() => {});
  const seen = await tab.evaluate(([selector, px, py]) => {
    const el = document.querySelector(selector);
    const suit = getComputedStyle(el.querySelector('.hero__helmet'));
    return {
      ink: el.classList.contains('is-ink') ? el.inkAt(px, py) : 0,
      circle: !el.classList.contains('is-ink') && el.classList.contains('is-revealing') && Number(suit.opacity) > 0.9 && (suit.maskImage || suit.webkitMaskImage || '').startsWith('radial-gradient('),
      blocks: el.classList.contains('is-blocks'),
      canvases: [...el.querySelectorAll('canvas')].map((canvas) => canvas.className),
      stills: /evan-blocks/.test(el.querySelector('.hero__portrait').currentSrc),
    };
  }, [figure, x, y]);
  const suit = able ? inked && seen.ink > 0.5 && seen.canvases.join() === 'hero__ink' : seen.circle && !seen.canvases.length;
  return {
    pass: suit && !seen.blocks && seen.stills,
    detail: `the suit shows through ${inked ? `the ink, ${seen.ink.toFixed(2)} under the mouse` : seen.circle ? 'the circle' : 'nothing'}${able ? '' : ' (no float buffer here for the ink)'}, in blocks ${seen.blocks}, canvases ${seen.canvases.join(' and ') || 'none'}, over the stills of the blocks ${seen.stills}`,
  };
};
// The lowest contrast between the hero's words and anything behind them, and
// the words it was found at. The texts are hidden together (the pitch's box
// reaches under the pills), the place each stood is photographed, and every
// pixel there is set against every colour the text has, so this holds for pale
// words on a dark ground and for dark ones on a pale. A text's own background (a
// filled pill's, a link's under the mouse) is hidden with it, so that is laid
// back over the pixels.
const wordsOverPortrait = async (tab) => {
  const words = tab.locator('#top :is(.hero__lede, .hero__more .pill, .hero__proof a)');
  const looks = await words.evaluateAll((all) => {
    const seen = all.filter((el) => el.getBoundingClientRect().width > 0).map((el) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const colours = new Set();
      while (walk.nextNode()) {
        const from = walk.currentNode.parentElement;
        if (walk.currentNode.data.trim() && from.getBoundingClientRect().width > 1) colours.add(getComputedStyle(from).color);
      }
      const { x, y, width, height } = el.getBoundingClientRect();
      return { clip: { x, y, width, height }, colours: [...colours], ground: getComputedStyle(el).backgroundColor, at: el.textContent.trim().slice(0, 24) };
    });
    all.forEach((el) => { el.style.visibility = 'hidden'; });
    return seen;
  });
  let lowest = { ratio: 0, at: 'no words' };
  for (const { clip, colours, ground, at } of looks) {
    const shot = await tab.screenshot({ clip });
    const ratio = await tab.evaluate(async ([src, inks, own]) => {
      const image = Object.assign(new Image(), { src });
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const fill = (colour) => { context.fillStyle = colour; context.fillRect(0, 0, canvas.width, canvas.height); };
      const light = (data, i) => [0.2126, 0.7152, 0.0722].reduce((sum, share, k) => {
        const c = data[i + k] / 255;
        return sum + share * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      }, 0);
      const lights = inks.map((colour) => { fill(colour); return light(context.getImageData(0, 0, 1, 1).data, 0); });
      context.drawImage(image, 0, 0);
      fill(own);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let least = Infinity;
      for (let i = 0; i < data.length; i += 4) {
        const behind = light(data, i);
        for (const ink of lights) least = Math.min(least, (Math.max(ink, behind) + 0.05) / (Math.min(ink, behind) + 0.05));
      }
      return least;
    }, [`data:image/png;base64,${shot.toString('base64')}`, colours, ground]);
    if (lowest.ratio === 0 || ratio < lowest.ratio) lowest = { ratio, at };
  }
  await words.evaluateAll((all) => all.forEach((el) => { el.style.visibility = ''; }));
  return lowest;
};
const server = spawn('python3', ['tests/serve.py', String(PORT)], { stdio: 'ignore' });
let code = 1;
try {
  await new Promise((done) => { setTimeout(done, 800); });
  const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' });
  // The check frames sit in a fixed layer at the top left of this page, and an
  // IntersectionObserver inside a frame only sees the part of it that is on
  // screen. The default 1280×720 hides the lower half of the 1024×1366 frame,
  // so titles scrolled to its centre never counted as seen. The viewport must
  // be at least as large as the biggest frame in tests/run.js (2560×1440).
  const page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
  // A failed request (a script the server dropped, say) stops a page's modules
  // from running and shows up as an unrelated check failing, so name them.
  const failedRequests = [];
  page.on('requestfailed', (request) => {
    // A check removing its frame mid-load aborts that frame's requests; that
    // is the check finishing, not a fault.
    if (request.failure()?.errorText === 'net::ERR_ABORTED') return;
    failedRequests.push(`${request.url().replace(`http://localhost:${PORT}`, '')} ${request.failure()?.errorText}`);
  });
  // The picker check compares against the Marks in js/marks.js, counted here.
  await page.goto(`http://localhost:${PORT}/tests/?marks=${MARKS.length}${scopeQuery(scope)}`);

  // Wait in 30 second slices and say how far the run has got, so a run that
  // stalls shows where it stalled instead of one timeout after thirty minutes.
  const limit = Number(process.env.CHECK_TIMEOUT_MS) || 1800000;
  const started = Date.now();
  const done = () => /^(PASS|FAIL)/.test(document.querySelector('[data-summary]').textContent);
  let finished = false;
  while (!finished && Date.now() - started < limit) {
    try {
      await page.waitForFunction(done, null, { timeout: Math.min(30000, Math.max(1, limit - (Date.now() - started))) });
      finished = true;
    } catch {
      const seen = await page.$$eval('tr', (trs) => ({ total: trs.length, failed: trs.filter((tr) => tr.className === 'fail').length, last: trs.at(-1)?.textContent.trim().replace(/\s+/g, ' ') }));
      console.error(`${Math.round((Date.now() - started) / 1000)}s: ${seen.total} checks, ${seen.failed} failed, last: ${seen.last}`);
    }
  }

  // Cells are kept apart (status | size | check | detail) so the updater's gate can tell checks apart.
  const rows = await page.$$eval('tr.fail', (trs) => trs.map((tr) => [...tr.cells].map((td) => td.textContent.trim().replace(/\s+/g, ' ')).join(' | ')));
  if (rows.length) console.error(rows.join('\n'));
  if (failedRequests.length) console.error(`${failedRequests.length} failed requests:\n${[...new Set(failedRequests)].slice(0, 20).join('\n')}`);
  if (finished) {
    const text = await page.locator('[data-summary]').textContent();
    console.log(text);
    code = text.startsWith('PASS') ? 0 : 1;
  } else {
    console.error(`TIMEOUT: the checks did not finish within ${Math.round(limit / 1000)}s`);
    code = 2;
  }

  // The fallbacks, each on a fresh page of its own: with reduced motion, and
  // with three.js failing to load from the CDN. The live page needs neither,
  // so it stays; reduced motion keeps the Projects picker, and a failed fetch
  // leaves the Mark's still in place of a live suit.
  const fallbacks = [
    { name: 'device asks for reduced motion (ignored)', options: { reducedMotion: 'reduce' }, settle: 1500, shows: '#work .opener__name' },
    { name: 'three.js blocked', block: '**/three.module.min.js', settle: 9000, shows: '#work .opener__suit img', hides: '#work .opener__suit.live' },
  ];
  for (const fallback of fallbacks) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 }, ...fallback.options });
    // In Dark, as the rest of the suite: no Christmas snow over these in December.
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    if (fallback.block) await tab.route(fallback.block, (route) => route.abort());
    await tab.goto(`http://localhost:${PORT}/`);
    // The suits fetch three.js only once Projects is near, so go there as a
    // visitor would.
    await tab.waitForTimeout(500);
    await tab.evaluate(() => document.getElementById('work').scrollIntoView({ behavior: 'instant' }));
    await tab.waitForTimeout(fallback.settle);
    const state = await tab.evaluate(([selector, gone]) => ({
      lab: document.documentElement.classList.contains('lab'),
      shows: [...document.querySelectorAll(selector)].some((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
      }),
      clear: !gone || !document.querySelector(gone),
    }), [fallback.shows, fallback.hides ?? '']);
    const pass = state.lab && state.shows && state.clear;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, ${fallback.name}: lab ${state.lab}, work shows ${state.shows}, nothing it should hide ${state.clear}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // The hero's ink failing to load: a real mouse on the portrait shows the
  // suit through the CSS circle, with no canvas over it and no error on the
  // page. The page asks for the ink in an idle moment after load, so wait for
  // that; it must have asked and been refused, or this proves nothing. At this
  // size the portrait's blocks would come instead of the ink, so they are off.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    let blocked = false;
    await tab.route('**/js/ink.js', (route) => {
      blocked = true;
      return route.abort();
    });
    const refused = tab.waitForEvent('requestfailed', { predicate: (request) => request.url().endsWith('/js/ink.js'), timeout: 25000 }).catch(() => {});
    await tab.goto(`http://localhost:${PORT}/?blocks=off`);
    await refused;
    const face = await tab.locator('#top .hero__portrait').boundingBox();
    const x = face.x + face.width * 0.5;
    const y = face.y + face.height * 0.25;
    await tab.mouse.move(x - 60, y + 40);
    await tab.mouse.move(x, y, { steps: 4 });
    // The suit fades in over a moment, longer where the page is drawn slowly.
    await tab.waitForFunction(() => Number(getComputedStyle(document.querySelector('#top .hero__helmet')).opacity) > 0.9, null, { timeout: 10000 }).catch(() => {});
    const state = await tab.evaluate(() => {
      const figure = document.querySelector('#top [data-helmet]');
      const suit = getComputedStyle(figure.querySelector('.hero__helmet'));
      return {
        revealing: figure.classList.contains('is-revealing'),
        ink: figure.classList.contains('is-ink'),
        canvas: [...document.querySelectorAll('.hero__ink')].some((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
        }),
        opacity: Number(suit.opacity),
        circle: (suit.maskImage || suit.webkitMaskImage || '').startsWith('radial-gradient('),
      };
    });
    const pass = blocked && state.revealing && !state.ink && !state.canvas && state.opacity > 0.9 && state.circle && !errors.length;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, hero ink blocked, mouse on the portrait: ink asked for ${blocked}, revealing ${state.revealing}, in ink ${state.ink}, canvas shows ${state.canvas}, suit opacity ${state.opacity}, through the circle ${state.circle}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }
  // The same for the portrait's blocks: their script refused, then the pictures
  // they are made from, then three.js. Blocks that cannot start give way to the
  // ink, as on a wide screen without a graphics card.
  for (const [part, files, theirs] of BLOCKS_NEED) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    let blocked = false;
    await tab.route(files, (route) => {
      blocked = true;
      return route.abort();
    });
    const refused = tab.waitForEvent('requestfailed', { predicate: (request) => theirs.test(request.url()), timeout: 25000 }).then(() => true, () => false);
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    const failed = await refused;
    const hero = await heroWithoutBlocks(tab);
    const pass = blocked && failed && hero.pass && !errors.length;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, hero ${part} blocked, mouse on the portrait: asked for ${blocked}, refused ${failed}, ${hero.detail}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }
  // The blocks made, and their context lost while they still wait for the
  // portrait to settle: they never took over, so the ink has their place too. The
  // portrait is kept from settling, and the scene is made once it has given its
  // canvas a size.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => {
      localStorage.setItem('theme', 'dark');
      document.addEventListener('DOMContentLoaded', () => document.querySelector('#top .hero__portrait').animate([{ outlineOffset: '0px' }, { outlineOffset: '1px' }], 1e9));
    });
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    const made = await tab.waitForFunction(() => {
      const canvas = document.querySelector('#top .hero__blocks');
      return canvas && canvas.width !== 300;
    }, null, { timeout: 60000 }).then(() => true, () => false);
    const lost = made && await tab.evaluate(() => {
      const waiting = !document.querySelector('#top [data-helmet]').classList.contains('is-blocks');
      document.querySelector('#top .hero__blocks').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
      return waiting;
    });
    const hero = await heroWithoutBlocks(tab);
    const pass = lost && hero.pass && !errors.length;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, hero blocks lost before they took over, mouse on the portrait: made ${made}, lost while they waited ${lost}, ${hero.detail}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }
  // And refused only once the window has been narrowed: the blocks that fail then
  // were for a layout that has gone, so the narrow one's ink stays, and stays the
  // only one.
  for (const [part, files, theirs] of BLOCKS_NEED.filter(([name]) => name !== 'three.js')) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    let release = () => {};
    const held = new Promise((resolve) => { release = resolve; });
    await tab.route(files, async (route) => {
      await held;
      await route.abort();
    });
    const asked = tab.waitForRequest(theirs, { timeout: 25000 }).then(() => true, () => false);
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    const waited = await asked;
    const able = await canInk(tab);
    await tab.setViewportSize({ width: 900, height: 800 });
    const figure = '#top [data-helmet]';
    const inked = able && await tab.waitForSelector(`${figure}.is-ink`, { timeout: 60000 }).then(() => true, () => false);
    const refused = tab.waitForEvent('requestfailed', { predicate: (request) => theirs.test(request.url()), timeout: 25000 }).then(() => true, () => false);
    release();
    const failed = await refused;
    // Time enough for a second ink, whose script and picture are here already.
    const seen = await tab.evaluate(async (selector) => {
      for (let n = 0; n < 60; n += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
      const el = document.querySelector(selector);
      return { ink: el.classList.contains('is-ink'), blocks: el.classList.contains('is-blocks'), canvases: [...el.querySelectorAll('canvas')].map((canvas) => canvas.className), photo: /evan-holo/.test(el.querySelector('.hero__portrait').currentSrc) };
    }, figure);
    const pass = waited && failed && seen.ink === able && inked === able && !seen.blocks && seen.canvases.join() === (able ? 'hero__ink' : '') && seen.photo && !errors.length;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, hero ${part} blocked after the window was narrowed: asked for ${waited}, refused ${failed}, float buffer ${able}, in ink before ${inked} and after ${seen.ink}, in blocks ${seen.blocks}, canvases ${seen.canvases.join(' and ') || 'none'}, the photo ${seen.photo}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }
  // And for Contact's: no canvas is left behind, and the suit closes over the
  // still of blocks as it does without them. The page is watched for the canvas
  // from the start, or a Contact that never asked for its blocks would pass.
  // Held back instead of refused, the script leaves nothing to wait for either;
  // let through once the suit has come without it, it must change nothing. The
  // hero asks for the same script, so its blocks tell when that has arrived.
  for (const [part, files, held] of [['blocks blocked', '**/js/blocks.js'], ['layers blocked', '**/img/blocks/*'], ['blocks held back', '**/js/blocks.js', []]]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => {
      localStorage.setItem('theme', 'dark');
      new MutationObserver((changes) => {
        if (changes.some((change) => [...change.addedNodes].some((node) => node.classList?.contains('contact__blocks')))) window.contactAsked = true;
      }).observe(document, { childList: true, subtree: true });
    });
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    await tab.route(files, (route) => (held ? held.push(route) : route.abort()));
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    await tab.evaluate(() => document.querySelector('#contact .contact__figure').scrollIntoView({ behavior: 'instant', block: 'end' }));
    const look = () => {
      const figure = document.querySelector('#contact .contact__figure');
      const pictures = [...figure.querySelectorAll('img')];
      const suit = getComputedStyle(figure.querySelector('.contact__suit'));
      return {
        asked: Boolean(window.contactAsked),
        canvases: figure.querySelectorAll('canvas').length,
        classes: figure.className.split(' ').slice(1).sort().join(' '),
        still: pictures.every((img) => /evan-blocks/.test(img.currentSrc) && img.complete && img.naturalWidth > 0 && getComputedStyle(img).opacity === '1') && suit.getPropertyValue('--suit-k').trim() === '1',
      };
    };
    const fine = (state) => state.asked && state.canvases === 0 && state.classes === 'is-armed is-suited' && state.still;
    await tab.waitForFunction(`(${fine})((${look})())`, null, { timeout: 30000 }).catch(() => {});
    let state = await tab.evaluate(look);
    let late = 'not held';
    if (held && fine(state)) {
      await Promise.all(held.map((route) => route.continue()));
      late = await tab.waitForSelector('#top .is-blocks', { timeout: 60000 }).then(() => 'came', () => 'never came');
      state = await tab.evaluate(look);
    }
    const pass = fine(state) && late === (held ? 'came' : 'not held') && !errors.length;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, contact ${part}: asked for them ${state.asked}, canvases left ${state.canvases}, figure ${state.classes}, still of blocks shows suited ${state.still}, script let through late ${late}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }
  // The hero's ink at work: where the browser can draw to a float buffer the
  // engine must start, lay ink under a real mouse and drain by itself. The
  // checks in the page accept the circle wherever the ink did not start, so a
  // broken engine passes them; this is the run that fails for it. The blocks are
  // off, as they would come instead of the ink at this size.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    await tab.goto(`http://localhost:${PORT}/?blocks=off`);
    const able = await canInk(tab);
    const figure = '#top [data-helmet]';
    const atRest = (selector) => !document.querySelector(selector).classList.contains('is-revealing');
    const started = await tab.waitForSelector(`${figure}.is-ink`, { timeout: 60000 }).then(() => true, () => false);
    let laid = 0;
    let rested = false;
    if (started) {
      // The one stroke after load may be under way: let it drain first.
      await tab.waitForFunction(atRest, figure, { timeout: 30000 }).catch(() => {});
      // The ink is read at the collar, under the chin, where the suit is solid.
      const face = await tab.locator('#top .hero__portrait').boundingBox();
      const x = face.x + face.width * 0.5;
      const y = face.y + face.height * 0.45;
      await tab.mouse.move(x - 120, y);
      await tab.mouse.move(x, y, { steps: 8 });
      laid = await tab.evaluate(([selector, px, py]) => document.querySelector(selector).inkAt?.(px, py) ?? 0, [figure, x, y]);
      // The mouse stays where it is: ink under a resting pointer drains too.
      rested = await tab.waitForFunction(atRest, figure, { timeout: 30000 }).then(() => true, () => false);
    }
    const pass = !errors.length && (!able || (started && laid > 0.5 && rested));
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} hero ink at work: float buffer ${able}, engine started ${started}, ink under the mouse ${laid}, drained by itself ${rested}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // The portrait's blocks at work in the hero, whatever draws them: they must take
  // over from the still, turn to armour under a real mouse and turn back by
  // themselves once it is elsewhere. The words over them are measured then, and
  // again in whole armour. Last, their canvas is lost: the stills are back with
  // nothing left over them, and the circle answers the mouse. CI has no graphics
  // card, where the page's own checks accept the ink in place of the blocks, so
  // this is the run that fails for them.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    const began = Date.now();
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    const figure = '#top [data-helmet]';
    const atRest = (selector) => !document.querySelector(selector).classList.contains('is-revealing');
    const started = await tab.waitForSelector(`${figure}.is-blocks`, { timeout: 60000 }).then(() => true, () => false);
    let laid = 0;
    let rested = false;
    let rest = { ratio: 0, at: 'not measured' };
    let armour = rest;
    let stills = false;
    let circle = false;
    if (started) {
      const face = await tab.locator('#top .hero__portrait').boundingBox();
      const x = face.x + face.width * 0.5;
      const y = face.y + face.height * 0.25;
      await tab.mouse.move(x - 120, y);
      await tab.mouse.move(x, y, { steps: 8 });
      // Armour forms on the next frame, which a software renderer takes its time over.
      laid = await tab.waitForFunction(([selector, px, py]) => {
        const at = document.querySelector(selector).inkAt?.(px, py) ?? 0;
        return at > 0.5 && at;
      }, [figure, x, y], { timeout: 10000 }).then((at) => at.jsonValue(), () => 0);
      // Armour stays under a resting mouse, so the mouse goes to a top corner: the
      // shoulders come within its reach at the bottom ones. Moving about there, it
      // is near no block, and the portrait must still be said to be at rest.
      const comesToRest = () => tab.waitForFunction(atRest, figure, { timeout: 30000 }).then(() => true, () => false);
      await tab.mouse.move(1436, 4);
      rested = await comesToRest();
      await tab.mouse.move(1400, 12, { steps: 4 });
      rested = (await comesToRest()) && rested;
      await tab.waitForFunction(() => document.querySelector('#top').getAnimations({ subtree: true }).every((one) => one.playState !== 'running'), null, { timeout: 30000 }).catch(() => {});
      rest = await wordsOverPortrait(tab);
      await tab.evaluate((selector) => document.querySelector(selector).blocks.armed(), figure);
      armour = await wordsOverPortrait(tab);
      await tab.evaluate((selector) => document.querySelector(`${selector} .hero__blocks`).getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(), figure);
      stills = await tab.waitForFunction((selector) => {
        const el = document.querySelector(selector);
        return !el.querySelector('canvas') && !el.classList.contains('is-blocks') && !el.classList.contains('is-revealing');
      }, figure, { timeout: 10000 }).then(() => true, () => false);
      await tab.mouse.move(x - 60, y + 40);
      await tab.mouse.move(x, y, { steps: 4 });
      circle = await tab.waitForFunction((selector) => document.querySelector(selector).classList.contains('is-revealing')
        && Number(getComputedStyle(document.querySelector(`${selector} .hero__helmet`)).opacity) > 0.9, figure, { timeout: 10000 }).then(() => true, () => false);
    }
    const pass = !errors.length && started && laid > 0.5 && rested && rest.ratio >= 4.5 && armour.ratio >= 4.5 && stills && circle;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} hero blocks at work: started ${started}, armour under the mouse ${laid}, back to rest by itself ${rested}, lowest contrast ${rest.ratio.toFixed(2)} at rest (${rest.at}), ${armour.ratio.toFixed(2)} in whole armour (${armour.at}), stills back once the canvas was lost ${stills}, circle open under the mouse then ${circle}, in ${((Date.now() - began) / 1000).toFixed(1)}s, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // Contact's suit in blocks, whatever draws them: it builds itself once, holds
  // while Contact is off the screen, and draws nothing more once it is whole,
  // whatever the mouse does. A window too short for the wide layout gives the
  // stills back: the figure keeps its size there, so only the layout can be why.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    const began = Date.now();
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    const figure = '#contact .contact__figure';
    const missed = [];
    const inPage = (what, test, timeout = 60000) => tab.waitForFunction(`(${test})(document.querySelector('${figure}'))`, null, { timeout }).then(() => true, () => { missed.push(what); return false; });
    const show = () => tab.evaluate((selector) => document.querySelector(selector).scrollIntoView({ behavior: 'instant', block: 'end' }), figure);
    // The armour at the reactor, where it starts, and on the face, which it comes
    // to last: whichever has less. And how many frames were drawn.
    const read = () => tab.evaluate((selector) => {
      const { blocks } = document.querySelector(selector);
      const box = document.querySelector(`${selector} .contact__blocks`)?.getBoundingClientRect();
      const at = ([u, v]) => (box && blocks ? blocks.at(box.left + box.width * u, box.top + box.height * v) : 0);
      return { frames: blocks?.frames ?? -1, pitch: blocks?.pitch ?? 0, armour: Math.min(...[[0.485, 0.814], [0.48, 0.2]].map(at)) };
    }, figure);
    // Frames drawn over `ms`, from when the page has had two of its own to act in.
    const drawnOver = async (ms) => {
      await tab.evaluate(() => Promise.race([
        new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))); }),
        new Promise((done) => { setTimeout(done, 20000); }),
      ]));
      const from = (await read()).frames;
      await tab.waitForTimeout(ms);
      return (await read()).frames - from;
    };
    await show();
    const started = await inPage('the blocks', (el) => el.classList.contains('is-blocks') && el.querySelectorAll('canvas.contact__blocks[aria-hidden="true"]').length === 1);
    let away = -1;
    let after = -1;
    let drew = false;
    let whole = { frames: -1, pitch: 0, armour: 0 };
    let short = false;
    let back = false;
    if (started) {
      await inPage('the first armour', (el) => {
        const box = el.querySelector('.contact__blocks')?.getBoundingClientRect();
        return box && el.blocks?.at(box.left + box.width * 0.485, box.top + box.height * 0.814) > 0;
      });
      await tab.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      away = await drawnOver(1000);
      if (await tab.evaluate((selector) => document.querySelector(selector).classList.contains('is-suited'), figure)) missed.push('the scroll away before it was whole');
      await show();
      await inPage('the whole suit', (el) => el.classList.contains('is-suited'));
      whole = await read();
      const box = await tab.locator(`${figure} .contact__blocks`).boundingBox().catch(() => null);
      if (box) {
        await tab.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.4);
        await tab.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.6, { steps: 12 });
        after = await drawnOver(3000);
        // The canvas alone: the still behind it would hide that it drew nothing.
        const alone = await tab.addStyleTag({ content: `body, body * { visibility: hidden !important; } ${figure} .contact__blocks { visibility: visible !important; }` });
        drew = !await blank(tab, await tab.screenshot({ clip: box }));
        await alone.evaluate((style) => style.remove());
      }
      await tab.setViewportSize({ width: 1440, height: 690 });
      short = await inPage('the stills in a short window', (el) => !el.querySelector('canvas') && !el.blocks && !el.classList.contains('is-blocks')
        && ['is-armed', 'is-suited'].every((name) => el.classList.contains(name)) && [...el.querySelectorAll('img')].every((img) => !/evan-blocks/.test(img.currentSrc)), 20000);
      await tab.setViewportSize({ width: 1440, height: 900 });
      back = await inPage('one picture of it in a wide window again', (el) => el.querySelectorAll('canvas').length <= 1 && el.classList.contains('is-suited')
        && [...el.querySelectorAll('img')].every((img) => /evan-blocks/.test(img.currentSrc)), 20000);
    }
    const pass = !errors.length && !missed.length && started && away === 0 && whole.armour === 1 && whole.pitch >= 5 && after === 0 && drew && short && back;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} contact blocks at work: started ${started}, frames drawn off screen ${away}, least armour once whole ${whole.armour}, blocks of ${whole.pitch.toFixed(1)}px, canvas drawn ${drew}, frames in 3s once whole ${after}, stills in a short window ${short}, back in a wide one ${back}, never came: ${missed.join(', ') || 'none'}, in ${((Date.now() - began) / 1000).toFixed(1)}s, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // The blocks in each look. The words over them are measured at rest and in whole
  // armour, in the window most visitors have and in a tall one, where the words
  // come closest to the face. Then the page's own switch changes the look with the
  // armour showing. The blocks must be drawn again in the very task that changes
  // it, as a browser that opens the new look in a circle takes its picture of it
  // next. Paused, nothing else draws; the second change is with motion back on.
  // Motion is off for the measuring, or Christmas's snow would be measured too.
  // Every wait ends, and one that ended for want of what it waited for is named:
  // a page has no time limit of its own, so the run would hang where it should fail.
  for (const [look, next, last] of [['dark', 'light', 'xmas'], ['light', 'xmas', 'dark'], ['xmas', 'dark', 'light']]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript((theme) => { localStorage.setItem('theme', theme); localStorage.setItem('motion', 'paused'); }, look);
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    const began = Date.now();
    await tab.goto(`http://localhost:${PORT}/?blocks=force`);
    const figure = '#top [data-helmet]';
    const started = await tab.waitForSelector(`${figure}.is-blocks`, { timeout: 60000 }).then(() => true, () => false);
    const measured = [];
    const changed = [];
    const missed = [];
    const inPage = (what, test) => tab.waitForFunction(test, null, { timeout: 30000 }).then(() => true, () => { missed.push(what); return false; });
    if (started) {
      const landed = (pose) => inPage(`the end of the entrance ${pose}`, () => document.querySelector('#top').getAnimations({ subtree: true }).every((one) => one.playState !== 'running'));
      const framed = async () => {
        const came = await tab.evaluate(() => Promise.race([
          new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0, true)); }),
          new Promise((done) => { setTimeout(done, 20000, false); }),
        ]));
        if (!came) missed.push('a frame in the new window');
      };
      const measure = async (pose) => {
        const { width, height } = tab.viewportSize();
        measured.push({ ...await wordsOverPortrait(tab), pose: `${pose} at ${width}×${height}` });
      };
      await landed('at first');
      await measure('at rest');
      await tab.setViewportSize({ width: 1024, height: 1366 });
      await framed();
      await landed('in a tall window');
      await measure('at rest');
      await tab.evaluate((selector) => document.querySelector(selector).blocks.armed(), figure);
      await measure('in armour');
      await tab.setViewportSize({ width: 1440, height: 900 });
      await framed();
      await landed('in armour');
      await measure('in armour');

      for (const to of [next, last]) {
        // Pressed from the page, as a real mouse would turn the head and draw frames
        // of its own. This observer comes after the page's, so it is told after it.
        const seen = await tab.evaluate(async ([selector, name]) => {
          const { blocks } = document.querySelector(selector);
          const within = (ms, wait, otherwise) => Promise.race([wait, new Promise((done) => { setTimeout(done, ms, otherwise); })]);
          const frame = () => within(5000, new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); }));
          blocks.armed();
          const end = performance.now() + 20000;
          while (blocks.running && performance.now() < end) await frame();
          const rested = !blocks.running;
          const before = blocks.frames;
          // -1 when the look was never changed.
          const drawn = await within(20000, new Promise((done) => {
            new MutationObserver(() => done(blocks.frames - before)).observe(document.documentElement, { attributeFilter: ['data-theme'] });
            document.querySelector(`#top .box [data-theme-set="${name}"]`).click();
          }), -1);
          await frame();
          return { look: document.documentElement.dataset.theme, rested, drawn, ground: blocks.ground, head: blocks.headRect() };
        }, [figure, to]);
        if (!seen.rested) missed.push(`the blocks at rest before ${to}`);
        if (seen.drawn < 0) missed.push(`the change to ${to}`);
        await inPage(`the end of the change to ${to}`, () => !document.documentElement.classList.contains('theme-swap'));
        // The canvas alone: with the page behind it, the name's letters reach into
        // the head's place, and no photograph of it would ever be one colour.
        const alone = await tab.addStyleTag({ content: 'body, body * { visibility: hidden !important; } #top .hero__blocks { visibility: visible !important; }' });
        const { left, top, width, height } = seen.head;
        const empty = await blank(tab, await tab.screenshot({ clip: { x: left, y: top, width, height } }));
        await alone.evaluate((style) => style.remove());
        changed.push({ ...seen, empty, how: to === next ? 'paused' : 'moving', pass: seen.look === to && seen.drawn > 0 && seen.ground === TILE && !empty });
        if (to === next) await tab.evaluate(() => document.querySelector('#top .box [data-motion-toggle]').click());
      }
    }
    const pass = !errors.length && !missed.length && started && measured.every(({ ratio }) => ratio >= 4.5) && changed.every((one) => one.pass);
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} hero blocks in every look, ${look}: started ${started}, lowest contrast ${measured.map(({ ratio, at, pose }) => `${ratio.toFixed(2)} ${pose} (${at})`).join(', ') || 'not measured'}; ${changed.map((one) => `to ${one.look} ${one.how}: drawn with the change ${one.drawn}, ground ${one.ground}, head empty ${one.empty}`).join('; ') || 'never changed'}, never came: ${missed.join(', ') || 'none'}, in ${((Date.now() - began) / 1000).toFixed(1)}s, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // A window made narrow, from the blocks and from the ink: the ink must be made
  // anew there, from the suit's picture for that layout. That picture arrives late
  // here, so an ink that does not wait for it is found out; in the page's own check
  // it is at hand at once. The canvas that went must have given its context up: a
  // browser keeps only so many, and takes the oldest from whatever still uses it.
  for (const [flag, before] of [['force', 'is-blocks'], ['off', 'is-ink']]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => {
      localStorage.setItem('theme', 'dark');
      const gl = WebGL2RenderingContext.prototype;
      const { texImage2D } = gl;
      window.given = [];
      gl.texImage2D = function note(...args) {
        if (args.at(-1) instanceof HTMLImageElement) window.given.push(args.at(-1).currentSrc.split('/').pop());
        return texImage2D.apply(this, args);
      };
    });
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    let late = 0;
    await tab.route('**/evan-suit-mk7-mask.webp', async (route) => {
      late += 1;
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await route.continue().catch(() => {}); // the page may be gone by then
    });
    await tab.goto(`http://localhost:${PORT}/?blocks=${flag}`);
    const figure = '#top [data-helmet]';
    const started = await tab.waitForSelector(`${figure}.${before}`, { timeout: 60000 }).then(() => true, () => false);
    await tab.evaluate((selector) => {
      window.given = [];
      window.first = document.querySelector(`${selector} canvas`)?.getContext('webgl2');
    }, figure);
    await tab.setViewportSize({ width: 900, height: 800 });
    const inked = await tab.waitForFunction((selector) => window.given.length && document.querySelector(selector).classList.contains('is-ink'), figure, { timeout: 30000 }).then(() => true, () => false);
    const given = await tab.evaluate(() => window.given);
    const freed = await tab.evaluate(() => window.first?.isContextLost() ?? false);
    const pass = !errors.length && started && late > 0 && inked && freed && given.length > 0 && given.every((name) => name === 'evan-suit-mk7-mask.webp');
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} hero narrowed, its picture late: ${before} first ${started}, picture held back ${late} time(s), ink made anew ${inked}, first canvas gave its context up ${freed}, drawn from ${given.join(', ') || 'nothing'}, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // The hero's words against the blocks behind them: at rest, and again with a
  // real mouse resting on the first award, where the suit's circle then shows
  // armour. The ink is kept away, as it drains by itself under a resting mouse
  // and would leave no armour to measure, and motion is paused, so the suit's
  // own sweep cannot come in the middle of the measure at rest. The last one is
  // a window made narrower once the page is there: its words move, and neither
  // they nor the portrait change size.
  for (const [width, height, narrowed] of [[1440, 900], [1024, 700], [1920, 900, 1600]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript(() => { localStorage.setItem('theme', 'dark'); localStorage.setItem('motion', 'paused'); });
    const tab = await context.newPage();
    await tab.route('**/js/ink.js', (route) => route.abort());
    await tab.goto(`http://localhost:${PORT}/?blocks=off`);
    const hero = (test) => tab.waitForFunction(test, null, { timeout: 30000 }).then(() => true, () => false);
    // All of it: the words also move with the box they are in, and a word that
    // moves between its place being read and photographed gives a false reading.
    const landed = await hero(() => [...document.querySelectorAll('#top :is(.hero__portrait, .hero__helmet)')].every((img) => img.complete)
      && document.querySelector('#top').getAnimations({ subtree: true }).every((one) => one.playState !== 'running'));
    if (narrowed) {
      await tab.setViewportSize({ width: narrowed, height });
      await tab.evaluate(() => new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); }));
    }
    const stills = await tab.evaluate(() => [...document.querySelectorAll('#top :is(.hero__portrait, .hero__helmet)')].map((img) => img.currentSrc.split('/').pop()));
    const rest = await wordsOverPortrait(tab);
    const award = await tab.locator('#top .hero__proof a').first().boundingBox();
    const x = award.x + award.width / 2;
    const y = award.y + award.height / 2;
    await tab.mouse.move(x - 60, y);
    await tab.mouse.move(x, y, { steps: 4 });
    const open = await hero(() => Number(getComputedStyle(document.querySelector('#top .hero__helmet')).opacity) > 0.99);
    const armour = await wordsOverPortrait(tab);
    const pass = landed && open && stills.length === 2 && stills.every((name) => name.startsWith('evan-blocks-')) && rest.ratio >= 4.5 && armour.ratio >= 4.5;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} hero words over the block stills, ${width}×${height}${narrowed ? ` made ${narrowed} wide` : ''}: lowest contrast ${rest.ratio.toFixed(2)} at rest (${rest.at}), ${armour.ratio.toFixed(2)} with the mouse on the first award (${armour.at}), circle open ${open}, entrance over ${landed}, pictures ${stills.join(' and ')}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // The portrait's blocks on a page of their own: they must all be there at the
  // right size, turn to armour under a pointer, turn back once it has gone, and
  // hold still when paused. The idle wave must outlive whole armour, and a canvas
  // whose context is lost must give no scene. This page asks nothing of the
  // graphics card first, so it is the run that draws the blocks' shaders in CI.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    const began = Date.now();
    await tab.goto(`http://localhost:${PORT}/tests/blocks.html`);
    await tab.waitForSelector('html[data-ready]', { timeout: 30000 }).catch(() => {});
    const box = await tab.locator('#fig').boundingBox();
    const face = { x: box.x + box.width * 0.52, y: box.y + box.height * 0.2 };
    const state = await tab.evaluate(async ([x, y]) => {
      const b = window.blocks;
      if (!b) return null;
      const frame = () => new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); });
      const rest = b.at(x, y);
      const head = b.headRect();
      b.point(x, y);
      for (let n = 0; n < 40 && b.at(x, y) < 0.9; n += 1) await frame();
      const laid = b.at(x, y);
      b.leave();
      for (let n = 0; n < 200 && b.at(x, y) > 0.05; n += 1) await frame();
      const after = b.at(x, y);
      b.pause(true);
      await frame();
      const still = b.frames;
      await new Promise((done) => { setTimeout(done, 400); });
      return { count: b.count, pitch: b.pitch, head, rest, laid, after, moved: b.frames - still };
    }, [face.x, face.y]);
    // Photographed rather than read from the canvas: this is what a visitor sees.
    const empty = !state || await blank(tab, await tab.screenshot({
      clip: { x: state.head.left, y: state.head.top, width: state.head.width, height: state.head.height },
    }));
    const later = state && await tab.evaluate(async () => {
      const b = window.blocks;
      // Looks once a frame, and gives up after some milliseconds.
      const until = async (check, ms) => {
        const end = performance.now() + ms;
        while (!check() && performance.now() < end) await new Promise(requestAnimationFrame);
        return check();
      };
      // Whole armour is asked for while a wave is crossing, then let go. Frames
      // that come once it has all receded are the next wave, starting by itself.
      b.pause(false);
      await until(() => !b.running, 5000);
      const before = b.frames;
      const crossing = await until(() => b.frames > before + 2, 9000);
      b.armed();
      b.leave();
      const receded = await until(() => !b.running, 5000);
      const still = b.frames;
      const waves = crossing && receded && await until(() => b.frames > still, 9000);
      // destroy() gives the context up, and the canvas keeps the lost one.
      b.destroy();
      const { createBlocks } = await import('/js/blocks.js');
      const { TILE } = await import('/js/blocks-grid.js');
      const canvas = document.getElementById('c');
      const lost = await createBlocks({ canvas, box: () => canvas.getBoundingClientRect(), ground: () => TILE })
        .then((scene) => (scene === null ? 'none' : 'one'), (error) => `an error (${error.message})`);
      return { crossing, receded, waves, lost };
    });
    const pass = !errors.length && state && state.count >= 9000 && state.count <= 12000
      && Math.abs(state.pitch - 5) < 0.2 && Math.abs(state.head.width - 330.7) < 2
      && state.rest === 0 && state.laid >= 0.9 && state.after <= 0.05 && state.moved === 0 && !empty
      && later.waves && later.lost === 'none';
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} blocks at work, on their own page: ${state ? `${state.count} blocks of ${state.pitch.toFixed(2)} px, head ${state.head.width.toFixed(1)} px wide, armour ${state.rest} at rest, ${state.laid.toFixed(2)} under the pointer, ${state.after.toFixed(2)} once it had gone, ${state.moved} frames while paused, head blank ${empty}, wave crossing ${later.crossing}, whole armour receded ${later.receded}, waves again after it ${later.waves}, scene on a lost canvas: ${later.lost}` : 'no blocks'}, in ${((Date.now() - began) / 1000).toFixed(1)}s, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // A 30 Hz screen: its frames are long on a machine that is not slow, so the
  // blocks may come down one step for them and no further, or a sharp screen gets
  // them blurred for good. The page is told such times here whatever its frames
  // really take, and the same one for all that runs in a frame. The blocks are
  // few and drawn small, so that a software renderer gets through enough frames
  // for two steps down: each takes 12 to settle and 40 to judge (js/perf.js).
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await context.addInitScript(() => {
      // Cores and memory enough to start from the sharpest, whatever this runs on.
      for (const name of ['hardwareConcurrency', 'deviceMemory']) Object.defineProperty(Navigator.prototype, name, { configurable: true, get: () => 8 });
      const ask = window.requestAnimationFrame.bind(window);
      let real = 0;
      let told = 0;
      window.requestAnimationFrame = (act) => ask((now) => {
        if (now !== real) told += 1000 / 30;
        real = now;
        act(told);
      });
    });
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error?.message ?? error)));
    const began = Date.now();
    await tab.goto(`http://localhost:${PORT}/tests/blocks.html`);
    await tab.waitForSelector('html[data-ready]', { timeout: 30000 }).catch(() => {});
    const seen = await tab.evaluate(async () => {
      window.blocks?.destroy();
      const fig = document.getElementById('fig');
      Object.assign(fig.style, { width: '300px', height: '341px' });
      const canvas = Object.assign(document.createElement('canvas'), { id: 'c' });
      fig.replaceChildren(canvas);
      const { createBlocks } = await import('/js/blocks.js');
      const { TILE } = await import('/js/blocks-grid.js');
      const b = await createBlocks({ canvas, box: () => fig.getBoundingClientRect(), ground: () => TILE, unit: 4 });
      if (!b) return null;
      const ratio = () => canvas.width / canvas.clientWidth;
      const first = ratio();
      const { left, top, width, height } = fig.getBoundingClientRect();
      const from = b.frames;
      const end = performance.now() + 60000;
      // The pointer keeps moving, as only frames that change something are judged.
      for (let n = 0; b.frames - from < 130 && performance.now() < end; n += 1) {
        b.point(left + width * (0.45 + 0.1 * (n % 2)), top + height * 0.2);
        await new Promise(requestAnimationFrame);
      }
      return { first, frames: b.frames - from, last: ratio() };
    });
    const pass = !errors.length && seen && seen.frames >= 130 && Math.abs(seen.first - 2) < 0.01 && Math.abs(seen.last - 1.5) < 0.01;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} blocks on a 30 Hz screen: ${seen ? `drawn at ${seen.first.toFixed(2)} times the page's size, at ${seen.last.toFixed(2)} after ${seen.frames} frames` : 'no blocks'}, in ${((Date.now() - began) / 1000).toFixed(1)}s, errors ${errors.length ? errors.join('; ') : 'none'}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // The hero's first seconds, on fresh pages no pointer touches. The name
  // arrives as liquid and is sharp within a second and a half of its first
  // ripple. The face stays bare for the five seconds the first screen takes to
  // read and the one sweep of the suit comes after them; a page slow to settle
  // goes without it. Each page notes when it settled (as js/helmet.js counts it)
  // and when the suit first showed. Four seconds is the line between the two, so
  // a page that settles near it may go either way.
  for (const slow of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    await context.addInitScript(() => {
      localStorage.setItem('theme', 'dark');
      const seen = { settled: Infinity, suit: null, liquid: null, sharp: null };
      window.firstSeconds = seen;
      window.addEventListener('load', () => requestIdleCallback(() => { seen.settled = performance.now(); }, { timeout: 600 }), { once: true });
      const frame = () => {
        const liquid = Boolean(document.querySelector('#hero-title')?.style.filter);
        if (seen.liquid === null && liquid) seen.liquid = performance.now();
        if (seen.liquid !== null && seen.sharp === null && !liquid) seen.sharp = performance.now();
        if (seen.suit === null && document.querySelector('#top [data-helmet].is-revealing')) seen.suit = performance.now();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    const tab = await context.newPage();
    // The suit's own picture arrives late, so the page's load does too.
    if (slow) await tab.route('**/img/evan-{suit,blocks-suit}-*', (route) => setTimeout(() => route.continue().catch(() => {}), 4800));
    await tab.goto(`http://localhost:${PORT}/`);
    await tab.waitForFunction(() => window.firstSeconds.suit !== null || performance.now() > window.firstSeconds.settled + 7000, null, { timeout: 40000 }).catch(() => {});
    const { settled, suit, liquid, sharp } = await tab.evaluate(() => window.firstSeconds);
    const came = suit !== null;
    const pass = (!came || suit >= 5000) && (settled > 3500 || came) && (settled < 4500 || !came) && (!slow || settled > 4500);
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} hero's first seconds, ${slow ? 'slow' : 'quick'} load: settled at ${Math.round(settled)} ms, the suit ${came ? `first showed at ${Math.round(suit)} ms` : 'never showed'}`);
    if (!pass && code === 0) code = 1;
    // Counted from the first ripple, so a slow runner's wait for the script is
    // not held against the name; its last frame may come late too.
    const read = liquid !== null && sharp !== null && sharp - liquid <= 1500;
    (read ? console.log : console.error)(`${read ? 'PASS' : 'FAIL'} hero's first seconds, ${slow ? 'slow' : 'quick'} load: the name liquid at ${Math.round(liquid ?? NaN)} ms and sharp at ${Math.round(sharp ?? NaN)} ms`);
    if (!read && code === 0) code = 1;
    await context.close();
  }

  // The market game failing to load: a press on the Trading System's play
  // button goes to the case study, where the bar chart is. A replay link,
  // which nobody pressed, leaves the page where it is. Each must have asked
  // for the game and been refused, or it proves nothing.
  const market = [
    { name: 'market game blocked, play button pressed', src: '/', press: '#work .paper__play [data-market-open]', lands: '/case-studies/trading-agent.html' },
    { name: 'market game blocked, replay link opened', src: '/?seed=8231', lands: '/' },
  ];
  for (const fallback of market) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    let blocked = false;
    await tab.route('**/js/market-game.js', (route) => {
      blocked = true;
      return route.abort();
    });
    await tab.goto(`http://localhost:${PORT}${fallback.src}`);
    await tab.waitForTimeout(1500);
    let pressed = false;
    if (fallback.press) {
      await tab.locator(fallback.press).first().click({ timeout: 10000 }).then(() => { pressed = true; }, () => {});
      await tab.waitForURL(`**${fallback.lands}`, { timeout: 10000 }).catch(() => {});
    } else {
      await tab.waitForTimeout(3000);
    }
    const path = new URL(tab.url()).pathname;
    const open = await tab.evaluate(() => Boolean(document.querySelector('.market-window[open]'))).catch(() => false);
    const pass = blocked && path === fallback.lands && !open && (pressed || !fallback.press);
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} fallback, ${fallback.name}: game asked for ${blocked}, at ${path}${fallback.press ? `, pressed ${pressed}` : ''}, window open ${open}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }

  // A real Escape key, which the checks in the page cannot send, closes the
  // game's window, and focus goes back to the button that opened it.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
    const tab = await context.newPage();
    await tab.goto(`http://localhost:${PORT}/`);
    await tab.waitForTimeout(1500);
    const button = tab.locator('#work .paper__play [data-market-open]').first();
    const opened = await button.click({ timeout: 10000 })
      .then(() => tab.waitForSelector('dialog.market-window[open]', { timeout: 10000 }))
      .then(() => true, () => false);
    await tab.keyboard.press('Escape');
    // The page is let go on the frame after the window shuts.
    await tab.waitForFunction(() => !document.documentElement.classList.contains('market-open'), null, { timeout: 10000 }).catch(() => {});
    const state = await tab.evaluate(() => ({
      open: Boolean(document.querySelector('.market-window[open]')),
      held: document.documentElement.classList.contains('market-open'),
      focus: document.activeElement?.matches('#work .paper__play [data-market-open]') ?? false,
    }));
    const pass = opened && !state.open && !state.held && state.focus;
    (pass ? console.log : console.error)(`${pass ? 'PASS' : 'FAIL'} market game, Escape key: opened ${opened}, window open ${state.open}, page held ${state.held}, focus back on the button ${state.focus}`);
    if (!pass && code === 0) code = 1;
    await context.close();
  }
  await browser.close();
} finally {
  server.kill();
}
process.exit(code);
