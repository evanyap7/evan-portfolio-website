// Runs the browser checks in tests/ headless and exits non-zero on any failure.
//   node tests/ci.mjs        (locally uses installed Chrome; in CI uses Playwright's Chromium)
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { MARKS } from '../js/marks.js';
import { parseScope, scopeQuery } from './scope.js';

const PORT = 4178;
// --scope=reduced --slug=<slug> runs the updater's reduced browser gate; the default runs everything.
const scope = parseScope(process.argv.slice(2));
const server = spawn('python3', ['tests/serve.py', String(PORT)], { stdio: 'ignore' });
let code = 1;
try {
  await new Promise((done) => { setTimeout(done, 800); });
  const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' });
  // The check frames sit in a fixed layer at the top left of this page, and an
  // IntersectionObserver inside a frame only sees the part of it that is on
  // screen. The default 1280×720 hides the lower half of the 1024×1366 frame,
  // so titles scrolled to its centre never counted as seen. The viewport must
  // be at least as large as the biggest frame in tests/run.js (1920×1080 and
  // 1024×1366).
  const page = await browser.newPage({ viewport: { width: 1920, height: 1400 } });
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
  // stalls shows where it stalled instead of one timeout after twenty minutes.
  const limit = Number(process.env.CHECK_TIMEOUT_MS) || 1200000;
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
