// "Beat the market": the game itself. A visitor tunes a trend-following rule
// on simulated prices, locks in their best, and then sees that rule run on
// 100 possible next years of the same market (js/market-math.js does the
// maths).
//
// createGame builds the whole game as one element and is the only part of
// this file that touches the page, so the unit tests can import the two
// number formats under node. Nothing here moves by itself: the fan's wipe is
// CSS (css/market.css), which html.motion-paused switches off.

import {
  LOOKBACKS, HOLDS, START, SCORED, YEAR, FUTURES, BAR,
  makeMarket, strategyReturns, holdReturns, cumulative, sharpe, luckScore, futures, newSeed,
} from './market-math.js';

const MINUS = '−';
const SVG = 'http://www.w3.org/2000/svg';

// The chart's own units. It is stretched to its box (preserveAspectRatio
// none) and its lines keep their width (vector-effect), so only the shape
// of the data matters here. Its words are HTML, so they never shrink.
const WIDTH = 1000;
const HEIGHT = 400;
const FAN_STEP = 4; // a future is drawn every fourth day, and on its last

// ---- Figures ----

// A Sharpe ratio to two decimals, with a true minus sign. Anything that
// rounds to zero is 0.00, never -0.00.
export function formatSharpe(x) {
  const text = x.toFixed(2);
  return text === '-0.00' ? '0.00' : text.replace('-', MINUS);
}

// A beats-luck score to two decimals, rounded down, so a result just short
// of the bar never shows as reaching it. The small nudge keeps 0.29, which
// is 28.999... hundredths in binary, from showing as 0.28.
const hundredthsDown = (x) => Math.floor(x * 100 + 1e-9) / 100;
export const formatScore = (x) => hundredthsDown(x).toFixed(2);

const days = (n) => (n === 1 ? '1 day' : `${n} days`);
const attempts = (n) => (n === 1 ? '1 attempt' : `${n} attempts`);

// A whole-percent change, as the chart's words say it.
const percent = (x) => {
  const whole = Math.round(x * 100);
  return whole === 0 ? '0%' : `${whole > 0 ? '+' : MINUS}${Math.abs(whole)}%`;
};

// Gridlines at a round step that gives three to five of them over `low..high`.
function gridSteps(low, high) {
  const span = high - low;
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5].find((s) => span / s <= 5) ?? 10;
  const out = [];
  for (let v = Math.ceil(low / step) * step; v <= high + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

// ---- Building ----

let made = 0; // gives each game's ids their own number

export function createGame({ seed }) {
  const doc = document;
  const id = `market-${made += 1}`;

  const el = (tag, attrs = {}, text) => {
    const node = doc.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const draw = (tag, attrs = {}) => {
    const node = doc.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  };

  // -- The words and controls --
  const root = el('div', { class: 'market' });

  const title = el('h2', { class: 'market__title', id: `${id}-title` }, 'Can you beat this market?');
  const intro = el('p', { class: 'market__intro' }, 'A quick game about luck. No finance knowledge needed.');
  const how = el('p', { class: 'market__how' }, 'Move the sliders to find a trading rule that makes money on these simulated prices. Then lock it in.');
  const head = el('div', { class: 'market__head' });
  head.append(title, intro, how);

  // The chart: a gutter of percentages, the plot, the years under it, a key.
  const chart = draw('svg', {
    class: 'market__chart', 'data-market-chart': '', role: 'img',
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'none',
  });
  const grid = draw('g', { class: 'market__grid' });
  const ahead = draw('rect', { class: 'market__ahead', y: 0, height: HEIGHT });
  const holdLine = draw('path', { class: 'market__hold' });
  const mineLine = draw('path', { class: 'market__mine' });
  chart.append(ahead, grid, holdLine, mineLine);

  const scale = el('div', { class: 'market__scale', 'aria-hidden': 'true' });
  const years = el('div', { class: 'market__years', 'aria-hidden': 'true' });
  const plot = el('div', { class: 'market__plot' });
  plot.append(scale, chart);

  const key = el('figcaption', { class: 'market__key' });
  key.append(
    el('span', { class: 'market__swatch market__swatch--mine' }, 'Your strategy'),
    el('span', { class: 'market__swatch market__swatch--hold' }, 'Just holding'),
  );
  const figure = el('figure', { class: 'market__picture' });
  figure.append(plot, years, key);
  const figureHome = el('div', { class: 'market__stage' });
  figureHome.append(figure);

  const note = el('p', { class: 'market__fresh', id: `${id}-fresh`, hidden: '' }, 'New market, so your attempts start again.');

  const slider = (name, settings, start) => {
    const field = el('div', { class: 'market__field' });
    const row = el('div', { class: 'market__label' });
    const value = el('span', { class: 'market__days' });
    row.append(el('label', { for: `${id}-${name}` }, name === 'lookback' ? 'Look back' : 'Hold for'), value);
    const input = el('input', {
      class: 'market__range', id: `${id}-${name}`, type: 'range',
      min: 0, max: settings.length - 1, step: 1, value: settings.indexOf(start),
      'aria-describedby': `${id}-rule`, [`data-market-${name}`]: '',
    });
    field.append(row, input);
    return { field, input, value, settings };
  };
  const lookback = slider('lookback', LOOKBACKS, START.lookback);
  const hold = slider('hold', HOLDS, START.hold);
  const sliders = el('div', { class: 'market__sliders' });
  sliders.append(lookback.field, hold.field);
  const controls = el('div', { class: 'market__controls' });
  controls.append(note, sliders);

  // The three figures sit in one row under the sliders, so they can be
  // watched while dragging, and the button follows them, so it is in view
  // as the window opens on a laptop's screen. The pass line comes after the
  // button, so appearing never moves it. What the rule and the two scores
  // mean comes last, each headed by its figure's name and tied to it for a
  // screen reader by aria-describedby.
  const stat = (name, label, aside, meaning) => {
    const box = el('div', { class: `market__stat market__stat--${name}` });
    const value = el('span', { class: 'market__value', [`data-market-${name}`]: '' });
    const side = el('span', { class: 'market__aside' }, aside);
    const figures = el('dd', { class: 'market__figure' });
    figures.append(value, side);
    box.append(el('dt', { class: 'market__name' }, label), figures);
    if (meaning) figures.setAttribute('aria-describedby', meaning);
    return { box, value, side };
  };
  const best = stat('best', 'Best Sharpe ratio', '', `${id}-best-means`);
  const score = stat('score', 'Beats-luck score', 'needs about 0.95', `${id}-score-means`);
  const tries = stat('tries', 'Attempts', '');
  const stats = el('dl', { class: 'market__stats' });
  stats.append(best.box, score.box, tries.box);

  const notes = el('div', { class: 'market__notes' });
  const meanings = el('dl', { class: 'market__meanings' });
  [
    ['best', 'Best Sharpe ratio', 'Return for the risk taken. Higher is better.'],
    ['score', 'Beats-luck score', 'How sure we can be that this beats the best that luck alone would usually show after this many attempts. It is not the chance your strategy works.'],
  ].forEach(([name, label, words]) => {
    const row = el('div');
    row.append(el('dt', {}, label), el('dd', { id: `${id}-${name}-means` }, words));
    meanings.append(row);
  });
  notes.append(
    el('p', { id: `${id}-rule` }, 'The rule: if the price rose over the look-back, bet on a rise. If it fell, bet on a fall. Keep that bet for the hold, then decide again.'),
    meanings,
  );
  const pass = el('p', { class: 'market__pass', 'data-market-pass': '', hidden: '' },
    'That passes the bar, and it can still be luck. On a first try, about 1 random market in 20 does.');

  const lock = el('button', { class: 'pill pill--solid market__lock', type: 'button', 'data-market-lock': '' }, 'Lock in my best');

  // -- The reveal --
  const reveal = el('section', { class: 'market__reveal', 'data-market-reveal': '', 'aria-labelledby': `${id}-reveal`, hidden: '' });
  const revealTitle = el('h3', { class: 'market__verdict', id: `${id}-reveal`, tabindex: '-1' },
    'These prices were random. There was nothing to find.');
  const revealStage = el('div', { class: 'market__stage' });
  const outcome = el('p');
  const mine = el('p', {}, 'I checked my own signals for luck too. After 36 tries, my best scored 0.65. It needed about 0.95.');
  const study = el('a', { class: 'cta', href: 'case-studies/trading-agent.html' }, 'Read the case study ');
  study.append(el('span', { 'aria-hidden': 'true' }, '→'));
  const again = el('button', { class: 'pill', type: 'button', 'data-market-again': '' }, 'Try another market');
  const next = el('div', { class: 'market__next' });
  next.append(study, again);
  reveal.append(revealTitle, revealStage, outcome, mine, next);

  // -- The foot: how it works, and this market's own address --
  const details = el('details', { class: 'market__how-it-works' });
  details.append(el('summary', {}, 'How this works'));
  [
    'The beats-luck score is the deflated Sharpe ratio, from Bailey and López de Prado. It asks whether your best result is better than the best you would expect from luck after that many tries.',
    'Settings next to each other are nearly the same bet, so I count 10 attempts as about 4 separate tries. I set that by simulating thousands of random markets.',
    'My 0.65 is a related test, not the same one. It was trend following on 25 ETFs, scored on data the settings had not seen. I counted 36 full tries, and took the spread from that run’s 6 variants.',
    'This is one simulated market, with no trading costs and no crashes. Each day’s move was drawn on its own, with no link to the days before and no drift. It shows how searching finds luck. It does not show that trend following fails.',
  ].forEach((words) => details.append(el('p', {}, words)));
  const address = el('a', { class: 'market__seed', 'data-market-seed': '' });
  const foot = el('div', { class: 'market__foot' });
  foot.append(details, address);

  const status = el('p', { class: 'visually-hidden', role: 'status', 'data-market-status': '' });

  root.append(head, figureHome, controls, stats, lock, pass, notes, reveal, foot, status);

  // What the reveal replaces: the search, and the words about it. (The pass
  // line is hidden with them, and shown again by the figures.)
  const search = [intro, how, controls, stats, lock, notes];

  // -- Scrolling --
  // The game takes whatever holds it (the window it opens in) back to its
  // top, and only that: scrolling the page behind could move it while it
  // is held. With nothing scrollable around the game, nothing moves.
  function toTop() {
    for (let node = root.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        node.scrollTop = 0;
        return;
      }
    }
  }

  // -- The game --
  let state;

  // Every setting's result on this market, worked out once: dragging only
  // looks them up. The chart's height is set from all of them and from just
  // holding, so it stays still while the sliders move.
  function newMarket(number) {
    const market = makeMarket(number);
    const results = new Map();
    let low = 0;
    let high = 0;
    for (const L of LOOKBACKS) for (const H of HOLDS) {
      const returns = strategyReturns(market, L, H);
      const curve = cumulative(returns);
      for (const v of curve) { if (v < low) low = v; if (v > high) high = v; }
      results.set(`${L},${H}`, { lookback: L, hold: H, returns, curve, sharpe: sharpe(returns) });
    }
    const held = cumulative(holdReturns(market));
    for (const v of held) { if (v < low) low = v; if (v > high) high = v; }
    state = { market, results, held, low, high, seen: new Set(), best: null, current: null, ahead: null };
    address.href = `/?seed=${number}`;
    address.textContent = `Link to market ${number}`;
  }

  // x and y in the chart's units, over `total` days and the range low..high.
  const frame = (total, low, high) => {
    const pad = (high - low) * 0.06 || 0.01;
    const bottom = low - pad;
    const top = high + pad;
    return {
      x: (day) => ((day / total) * WIDTH).toFixed(1),
      y: (v) => (HEIGHT - ((v - bottom) / (top - bottom)) * HEIGHT).toFixed(1),
      at: (v) => `${((top - v) / (top - bottom)) * 100}%`,
    };
  };

  const pathOf = (values, f, from = 0, step = 1) => {
    const parts = [];
    for (let i = 0; i < values.length; i += step) parts.push(`${f.x(from + i)} ${f.y(values[i])}`);
    if ((values.length - 1) % step) parts.push(`${f.x(from + values.length - 1)} ${f.y(values[values.length - 1])}`);
    return `M${parts.join('L')}`;
  };

  // The gridlines, their percentages and the years, for the chart's frame.
  function drawScale(f, low, high, total) {
    grid.replaceChildren();
    scale.replaceChildren();
    for (const v of gridSteps(low, high)) {
      const y = f.y(v);
      grid.append(draw('line', { class: v === 0 ? 'market__zero' : 'market__gridline', x1: 0, x2: WIDTH, y1: y, y2: y }));
      const label = el('span', {}, percent(v));
      label.style.top = f.at(v);
      scale.append(label);
    }
    years.replaceChildren();
    const names = ['Year 1', 'Year 2', 'Year 3'];
    if (total > SCORED) names.push('Next year');
    names.forEach((name, i) => {
      const label = el('span', {}, name);
      label.style.left = `${((i + 0.5) * YEAR / total) * 100}%`;
      years.append(label);
    });
  }

  function describe() {
    const { current, held, ahead: future } = state;
    const where = `Your strategy, looking back ${days(current.lookback)} and holding for ${days(current.hold)}, ends ${percent(current.curve[SCORED])} over 3 years of simulated prices. Just holding ends ${percent(held[SCORED])}.`;
    chart.setAttribute('aria-label', future
      ? `${where} Then 100 possible next years for that setting: the middle one makes ${percent(future.end)} over the year, and ${future.lost} of them lose money.`
      : where);
  }

  // The chart and figures for the setting the sliders are on. A setting not
  // seen before counts as an attempt.
  function show() {
    const L = LOOKBACKS[lookback.input.value];
    const H = HOLDS[hold.input.value];
    const result = state.results.get(`${L},${H}`);
    state.current = result;
    state.seen.add(result);
    if (!state.best || result.sharpe > state.best.sharpe) state.best = result;

    for (const s of [lookback, hold]) {
      const n = s.settings[s.input.value];
      s.value.textContent = days(n);
      s.input.setAttribute('aria-valuetext', days(n));
      s.input.style.setProperty('--at', s.input.value / (s.settings.length - 1));
    }

    const f = frame(SCORED, state.low, state.high);
    mineLine.setAttribute('d', pathOf(result.curve, f));

    const { best: top } = state;
    const luck = luckScore(top.returns, state.seen.size);
    best.value.textContent = formatSharpe(top.sharpe);
    best.side.textContent = `at ${top.lookback} and ${days(top.hold)}`;
    best.side.classList.toggle('is-quiet', top === result);
    tries.value.textContent = String(state.seen.size);
    score.value.textContent = formatScore(luck);
    pass.hidden = hundredthsDown(luck) < BAR;
    describe();
  }

  function announce() {
    const { current, best: top } = state;
    const luck = luckScore(top.returns, state.seen.size);
    status.textContent = `Look back ${days(current.lookback)}, hold for ${days(current.hold)}: Sharpe ratio ${formatSharpe(current.sharpe)}. `
      + `Best ${formatSharpe(top.sharpe)} after ${attempts(state.seen.size)}. Beats-luck score ${formatScore(luck)}.`;
  }

  // A new market drawn from scratch, on the opening setting.
  function start(number) {
    newMarket(number);
    lookback.input.value = LOOKBACKS.indexOf(START.lookback);
    hold.input.value = HOLDS.indexOf(START.hold);
    const f = frame(SCORED, state.low, state.high);
    drawScale(f, state.low, state.high, SCORED);
    holdLine.setAttribute('d', pathOf(state.held, f));
    ahead.setAttribute('width', 0);
    show();
  }

  // The best setting runs on 100 possible next years, each continuing from
  // where its line ended. The reveal replaces the search: the intro, the
  // sliders, the figures and the notes go, the chart moves under the
  // reveal's heading, so the words and the fan are seen together, and the
  // window goes back to its top.
  function lockIn() {
    const top = state.best;
    lookback.input.value = LOOKBACKS.indexOf(top.lookback);
    hold.input.value = HOLDS.indexOf(top.hold);
    show();
    lookback.input.disabled = true;
    hold.input.disabled = true;

    const run = futures(state.market, top.lookback, top.hold);
    const end = top.curve[SCORED];
    const paths = run.paths.map((path) => Array.from(path, (v) => (1 + end) * (1 + v) - 1));
    let low = state.low;
    let high = state.high;
    for (const path of paths) for (const v of path) { if (v < low) low = v; if (v > high) high = v; }
    const total = SCORED + YEAR;
    const f = frame(total, low, high);
    drawScale(f, low, high, total);
    holdLine.setAttribute('d', pathOf(state.held, f));
    mineLine.setAttribute('d', pathOf(top.curve, f));
    ahead.setAttribute('x', f.x(SCORED));
    ahead.setAttribute('width', WIDTH - f.x(SCORED));

    const future = draw('g', { class: 'market__future' });
    const fan = draw('g', { class: 'market__fan' });
    paths.forEach((path) => fan.append(draw('path', { d: pathOf(path, f, SCORED, FAN_STEP) })));
    const middlePath = pathOf(paths[run.middle], f, SCORED);
    future.append(
      fan,
      draw('path', { class: 'market__halo', d: middlePath }),
      draw('path', { class: 'market__middle', d: middlePath }),
    );
    // A fan drawn while motion is paused stays still when motion resumes.
    if (doc.documentElement.classList.contains('motion-paused')) future.classList.add('is-still');
    future.addEventListener('animationend', () => future.classList.add('is-still'), { once: true });
    chart.append(future);
    state.ahead = { node: future, end: run.paths[run.middle][YEAR], lost: run.lost };
    describe();

    const tried = state.seen.size;
    outcome.textContent = `Your best setting had a Sharpe ratio of ${formatSharpe(top.sharpe)} and a beats-luck score of ${formatScore(luckScore(top.returns, tried))} after ${attempts(tried)}. `
      + `Over ${FUTURES} possible next years it averaged ${formatSharpe(run.averageSharpe)}, and lost money in ${run.lost} of them.`;
    revealStage.append(figure);
    for (const node of search) node.hidden = true;
    pass.hidden = true;
    note.hidden = true;
    reveal.hidden = false;
    lookback.input.setAttribute('aria-describedby', `${id}-rule`);
    revealTitle.focus({ preventScroll: true });
    toTop();
  }

  function anotherMarket() {
    state.ahead?.node.remove();
    figureHome.append(figure);
    reveal.hidden = true;
    for (const node of search) node.hidden = false;
    lookback.input.disabled = false;
    hold.input.disabled = false;
    note.hidden = false;
    status.textContent = '';
    lookback.input.setAttribute('aria-describedby', `${id}-fresh ${id}-rule`);
    start(newSeed());
    toTop();
    lookback.input.focus({ preventScroll: true });
  }

  for (const s of [lookback, hold]) {
    s.input.addEventListener('input', show);
    s.input.addEventListener('change', announce);
  }
  lock.addEventListener('click', lockIn);
  again.addEventListener('click', anotherMarket);

  start(seed);
  return root;
}
