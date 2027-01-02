import * as checks from './checks.js';
import { reducedRuns } from './scope.js';

// Viewports for the page-wide checks: desktops, tablets, phones, a landscape
// phone, and 1280 × 800 at 200% zoom.
const SIZES = [
  [1280, 650], [1440, 800], [1920, 1080], [1024, 700],
  [768, 1024], [1024, 1366],
  [320, 640], [375, 667], [393, 852], [412, 915], [430, 932],
  [852, 393], [640, 400],
];

// Checks run on the main page at every size, in this order. contactSuit is before
// hero, which makes the window narrow: Contact's live blocks go then, for good.
const ALL = ['structure', 'headings', 'removed', 'overflow', 'fonts', 'targets', 'palette', 'contrast', 'emDash', 'aboutSelf', 'opener', 'workCards', 'titles', 'pointerOnly', 'timeline', 'honours', 'navIndex', 'railResume', 'progress', 'menu', 'briefLink', 'copy', 'contactSuit', 'hero', 'heroStays', 'heroHead', 'heroCover','openerStage', 'pickerHits', 'picker', 'kitPick', 'finale', 'kitFrom', 'stageDemo', 'moreIndex', 'marketGame', 'briefWay', 'heroProfiles', 'heroDates', 'heroEntrance', 'themes', 'pauseMotion'];

// The project pages and the case study, each checked at every size too.
const PAGES = [
  '/work/website-revamp.html',
  '/work/assistant-bot.html',
  '/case-studies/trading-agent.html',
  '/work/research-agent.html',
  '/work/v-bay.html',
  '/work/chaperone.html',
  '/work/parallel-match.html',
  '/work/valley.html',
  '/work/deck-builder.html',
  '/work/airborne.html',
  '/work/kenacheck.html',
  '/work/watchpartyyy.html',
  '/work/others.html',
];
const PAGE_CHECKS = ['titles', 'headings', 'removed', 'overflow', 'fonts', 'targets', 'palette', 'emDash', 'projectPage', 'railResume', 'figureText', 'menu', 'briefLink', 'pageMorph', 'themes', 'pauseMotion'];
// The summary page: the generic checks that need no rail or menu, and its own.
const BRIEF_CHECKS = ['headings', 'removed', 'overflow', 'fonts', 'targets', 'palette', 'emDash', 'brief'];

// One-off runs: a size, a URL and the checks to run there. The `gate*`
// runs keep their old names but now check the opposite: the site is open on
// load, with nothing to press first.
const EXTRA = [
  ...PAGES.flatMap((src) => SIZES.map(([width, height]) => ({ width, height, src, names: PAGE_CHECKS }))),
  ...SIZES.map(([width, height]) => ({ width, height, src: '/brief.html', names: BRIEF_CHECKS })),
  { width: 1280, height: 720, src: '/brief.html', names: ['brief'] },
  // The home page at the narrowest its summary pill shows (the row it starts
  // ends about 136px from the head), and the same width a little taller, where
  // Summary at the top takes its place.
  { width: 1280, height: 720, src: '/', names: ALL },
  { width: 1280, height: 800, src: '/', names: ALL },
  // The first screen in the windows most visitors have: a laptop's screen, the
  // same less a browser's own bars, and a phone with and without them.
  ...[[1440, 900], [1280, 593], [390, 844], [393, 659]].map(([width, height]) => ({ width, height, src: '/', names: ['overflow', 'targets', 'hero', 'briefWay', 'heroProfiles', 'heroDates'] })),
  // A large desktop screen, where the hero's portrait is at its largest.
  { width: 2560, height: 1440, src: '/', names: ['overflow', 'hero', 'heroStays', 'heroHead'] },
  { width: 1440, height: 800, src: '/', names: ['gate'] },
  { width: 393, height: 852, src: '/', names: ['gate'] },
  { width: 1440, height: 800, src: '/', names: ['gateWaits'] },
  { width: 393, height: 852, src: '/', names: ['gateWaits'] },
  { width: 1440, height: 800, src: '/', names: ['discovery'] },
  { width: 1440, height: 800, src: '/', names: ['stringsSound'] },
  { width: 393, height: 852, src: '/', names: ['stringsSound'] },
  { width: 1440, height: 800, src: '/#work-trading-agent', names: ['deepLink'] },
  { width: 393, height: 852, src: '/#work-others', names: ['deepLink'] },
  { width: 1440, height: 800, src: '/#work-watchpartyyy', names: ['deepLink'] },
  { width: 1440, height: 800, src: '/#work-kenacheck', names: ['deepLink'] },
  { width: 1440, height: 800, src: '/#toolkit', names: ['hashSection'] },
  { width: 1440, height: 800, src: '/#education', names: ['honoursLink'] },
  { width: 393, height: 852, src: '/#certifications', names: ['honoursLink'] },
  { width: 1440, height: 800, src: '/', names: ['gateDoor'] },
  { width: 1440, height: 800, src: '/#toolkit', names: ['sceneDoor'] },
  { width: 393, height: 852, src: '/#toolkit', names: ['sceneDoor'] },
  // The picker's names across the widths where they show, including either
  // side of 1280, where the buttons are narrowest for their names.
  ...[720, 852, 1024, 1152, 1279, 1280, 1440, 1920].map((width) => ({ width, height: 800, src: '/', names: ['pickerLabels'] })),
  // The market game's replay link, and an address that is not one.
  { width: 1440, height: 800, src: '/?seed=8231', names: ['marketSeed'] },
  { width: 1440, height: 800, src: '/?seed=abc', names: ['marketNoSeed'] },
];

// A frame that has not loaded, and had its fonts settle, by then is a failure.
const LOAD_TIMEOUT = 15000;

const table = document.querySelector('[data-table]');
const summary = document.querySelector('[data-summary]');
const holder = document.querySelector('[data-frames]');

function load(width, height, src) {
  const [path, hash] = src.split('#');
  const frame = document.createElement('iframe');
  frame.width = String(width);
  frame.height = String(height);
  // A path with a query of its own (/?seed=8231) keeps it.
  frame.src = `${path}${path.includes('?') ? '&' : '?'}t=${Date.now()}${hash ? `#${hash}` : ''}`;
  holder.append(frame);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      frame.remove();
      resolve(null);
    }, LOAD_TIMEOUT);
    frame.addEventListener('load', async () => {
      try {
        await frame.contentDocument.fonts.ready;
        await new Promise((done) => { setTimeout(done, 400); });
      } finally {
        clearTimeout(timer);
        resolve(frame);
      }
    }, { once: true });
  });
}

function row(cells, pass) {
  const tr = document.createElement('tr');
  tr.className = pass ? 'pass' : 'fail';
  cells.forEach((text) => {
    const td = document.createElement('td');
    td.textContent = text;
    tr.append(td);
  });
  table.append(tr);
}

function record(size, result, results) {
  results.push({ size, ...result });
  row([result.pass ? 'PASS' : 'FAIL', size, result.name, result.detail], result.pass);
}

async function run({ width, height, src, names }, results) {
  const label = `${width}×${height}${src === '/' ? '' : ` ${src}`}`;
  const frame = await load(width, height, src);
  if (!frame) {
    record(label, { name: 'load timed out', pass: false, detail: `after ${LOAD_TIMEOUT} ms` }, results);
    return;
  }
  for (const name of names) {
    let found;
    try {
      found = await checks[name](frame.contentWindow, frame);
    } catch (error) {
      found = [{ name, pass: false, detail: String(error) }];
    }
    found.forEach((result) => record(label, result, results));
  }
  frame.remove();
}

window.__done = (async () => {
  const results = [];
  // Every page is checked in Dark, the look the checks were written for
  // (through December a first visit would open in Christmas); `themes`
  // switches through the other two itself and puts Dark back.
  localStorage.setItem('theme', 'dark');
  // ?scope=reduced&slug=<slug> (the updater's runner) runs fewer checks; see tests/scope.js.
  const params = new URLSearchParams(location.search);
  const runs = params.get('scope') === 'reduced'
    ? reducedRuns({ slug: params.get('slug'), all: ALL, pageChecks: PAGE_CHECKS })
    : [
      ...SIZES.map(([width, height]) => ({ width, height, src: '/', names: ALL })),
      ...EXTRA,
    ];
  for (const each of runs) {
    try {
      await run(each, results);
    } catch (error) {
      record(`${each.width}×${each.height}`, { name: 'run failed', pass: false, detail: String(error) }, results);
    }
  }
  const failed = results.filter((result) => !result.pass);
  summary.textContent = failed.length ? `FAIL ${failed.length} of ${results.length}` : `PASS ${results.length}`;
  window.__results = results;
  return results;
})();
