// The maths of "Beat the market" (js/market-math.js): the statistics against
// the Python versions they port, the rules of the market and the trading rule,
// and, over many simulated markets, the lesson the game is built to teach.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOOKBACKS, HOLDS, WARMUP,
  parseSeed, makeMarket, positions, strategyReturns, cumulative,
  sharpe, probabilisticSharpe, expectedMaxSharpe, deflatedSharpe, luckScore, futures,
} from '../js/market-math.js';
import { formatSharpe, formatScore } from '../js/market-game.js';

const near = (actual, expected, tolerance = 1e-6) => assert.ok(
  Math.abs(actual - expected) <= tolerance,
  `${actual} is not within ${tolerance} of ${expected}`,
);

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const r = [0.012, -0.004, 0.007, -0.011, 0.003, 0.009, -0.002, 0.005, -0.006, 0.010, 0.001, -0.003];

test('the statistics match the Python versions', () => {
  near(sharpe(r), 3.899602);
  near(sharpe(r, 1), 0.245652);
  near(probabilisticSharpe(r), 0.785734);
  near(probabilisticSharpe(r, 0.1), 0.680615);
  near(expectedMaxSharpe(1, 1 / 12), 0);
  near(expectedMaxSharpe(10, 1 / 12), 0.454547);
  near(expectedMaxSharpe(54, 1 / 756), 0.083855);
  near(expectedMaxSharpe(36, 1 / 756), 0.078105);
  [[1, 0.785734], [2, 0.621014], [5, 0.375302], [10, 0.250395], [30, 0.127705]]
    .forEach(([n, want]) => near(deflatedSharpe(r, n), want));
});

test('edge cases', () => {
  assert.equal(sharpe(new Array(12).fill(0)), 0);
  assert.equal(sharpe(new Array(12).fill(0.01)), 0);
  assert.equal(probabilisticSharpe(r.slice(0, 9)), 0.5);
  assert.equal(probabilisticSharpe(new Array(12).fill(0.01)), 0.5);
  // A missing number gives NaN, not a frozen page.
  assert.ok(Number.isNaN(probabilisticSharpe([...r, NaN])));
  assert.ok(Number.isNaN(luckScore(r, undefined)));
});

// One address per market, so a leading zero is not a market number.
test('a market number is a whole number from 1 to 999999, or ignored', () => {
  assert.equal(parseSeed('?seed=8231'), 8231);
  assert.equal(parseSeed('?t=1&seed=999999'), 999999);
  ['', '?seed=', '?seed=abc', '?seed=0', '?seed=-5', '?seed=1.5', '?seed=1e3', '?seed=1000000', '?seed=007']
    .forEach((search) => assert.equal(parseSeed(search), null, search));
});

test('the same number gives the same market and futures', () => {
  assert.deepEqual(makeMarket(8231), makeMarket(8231));
  assert.notDeepEqual(makeMarket(8231).returns, makeMarket(8232).returns);
  assert.deepEqual(futures(makeMarket(8231), 60, 21), futures(makeMarket(8231), 60, 21));
});

// Each day's move in a future, as a size: a path holds the move times a
// position of 1 or -1, so only the size is the market's own.
const sizes = (path) => Array.from({ length: path.length - 1 }, (_, i) => Math.abs((1 + path[i + 1]) / (1 + path[i]) - 1));
const same = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-10);

// Seeded apart, future 30 of market 21836 once repeated that market's days 469
// to 720 (of its 1,006), as did 19222's future 11 and 40747's future 25 under
// another seeding. Drawn in order from the market's one stream, none can.
test('no future repeats its market or another future', () => {
  for (const seed of [21836, 19222, 40747]) {
    const market = makeMarket(seed);
    const days = Array.from(market.returns, Math.abs);
    const years = futures(market, 60, 21).paths.map(sizes);
    years.forEach((year, k) => {
      for (let start = 0; start + 252 <= days.length; start += 1) {
        assert.ok(!same(year, days.slice(start, start + 252)), `market ${seed}: future ${k} repeats days from ${start}`);
      }
      for (let other = 0; other < k; other += 1) {
        assert.ok(!same(year, years[other]), `market ${seed}: futures ${other} and ${k} are equal`);
      }
    });
  }
});

test('the futures are the same whichever setting is locked in', () => {
  const market = makeMarket(8231);
  const slow = futures(market, 250, 63).paths.map(sizes);
  const fast = futures(market, 5, 1).paths.map(sizes);
  slow.forEach((year, k) => assert.ok(same(year, fast[k]), `future ${k} moved with the setting`));
});

test('the futures do not change with the calls before them', () => {
  const market = makeMarket(8231);
  const first = futures(market, 60, 21);
  futures(market, 5, 1);
  const again = futures(market, 60, 21);
  // Compared value by value: a failing deepEqual on 25,300 numbers takes a
  // minute to print its difference.
  assert.deepEqual([again.averageSharpe, again.lost, again.middle], [first.averageSharpe, first.lost, first.middle]);
  again.paths.forEach((path, k) => assert.ok(path.every((value, i) => value === first.paths[k][i]), `path ${k} changed`));
});

// Sharpe ratios do not change when returns are scaled, so nothing else here
// would notice a wrong volatility. 20 markets give 20,120 days; the bounds
// are about 4 standard errors wide.
test('the market starts at 100 and moves 1% a day with no drift', () => {
  const days = [];
  for (let seed = 1; seed <= 20; seed += 1) {
    const market = makeMarket(seed);
    assert.equal(market.prices[0], 100);
    assert.equal(market.returns.length, 1006);
    assert.equal(market.prices.length, 1007);
    days.push(...market.returns);
  }
  const average = days.reduce((sum, value) => sum + value, 0) / days.length;
  const spread = Math.sqrt(days.reduce((sum, value) => sum + (value - average) ** 2, 0) / (days.length - 1));
  assert.ok(Math.abs(average) < 0.0003, `average daily return ${average}`);
  assert.ok(Math.abs(spread - 0.01) < 0.0002, `daily volatility ${spread}`);
});

test('no position sees the future', () => {
  const { prices } = makeMarket(8231);
  const changed = prices.slice();
  for (let i = 651; i < changed.length; i += 1) changed[i] *= 3;
  for (const L of LOOKBACKS) for (const H of HOLDS) {
    // Days 250 to 650 decide on prices[250..650], which did not change.
    assert.deepEqual(positions(changed, L, H, 250, 401), positions(prices, L, H, 250, 401));
  }

  // Day t earns returns[t], the move from prices[t] to prices[t + 1], with
  // the position decided at prices[t]: never the move that led to it.
  const market = makeMarket(8231);
  const held = positions(market.prices, 60, 21, WARMUP, 756);
  const earned = strategyReturns(market, 60, 21);
  for (let i = 0; i < 756; i += 1) {
    const t = WARMUP + i;
    near(market.prices[t + 1] / market.prices[t] - 1, market.returns[t], 1e-12);
    assert.equal(earned[i], held[i] * market.returns[t]);
  }
});

test('a rise is long, a fall is short, a tie is long, and a hold is carried', () => {
  const prices = [10, 11, 10, 10, 9, 12, 11, 13, 9];
  // Against the day before: up, down, tie, down, up, down, up, down.
  assert.deepEqual([...positions(prices, 1, 1, 1, 8)], [1, -1, 1, -1, 1, -1, 1, -1]);
  // Against two days before: tie, down, down, up, up, up, down.
  assert.deepEqual([...positions(prices, 2, 1, 2, 7)], [1, -1, -1, 1, 1, 1, -1]);
  // Holding for 3 days decides only on days 0, 3 and 6, and carries between.
  assert.deepEqual([...positions(prices, 1, 3, 1, 8)], [1, 1, 1, -1, -1, -1, 1, 1]);
});

test('returns compound', () => {
  const curve = cumulative([0.1, -0.5]);
  assert.equal(curve.length, 3);
  [0, 0.1, -0.45].forEach((want, i) => near(curve[i], want, 1e-12));
});

test('the futures: 100 paths of a year, how many lost, and the middle one', () => {
  const result = futures(makeMarket(8231), 60, 21);
  assert.equal(result.paths.length, 100);
  for (const path of result.paths) {
    assert.equal(path.length, 253);
    assert.equal(path[0], 0);
  }
  const last = result.paths.map((path) => path[252]);
  assert.equal(result.lost, last.filter((value) => value < 0).length);
  assert.equal(last.filter((value) => value < last[result.middle]).length, 50);
});

// The fixed generator that orders the settings, so the test runs the same way
// every time (mulberry32, as the game's market uses).
function shuffler(seed) {
  let a = seed;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (items) => {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
}

test('luck looks better with every try, but no more convincing', (t) => {
  const settings = LOOKBACKS.flatMap((lookback) => HOLDS.map((hold) => ({ lookback, hold })));
  const shuffle = shuffler(20261217);
  const checkpoints = [1, 5, 10, 54];
  const best = new Map(checkpoints.map((n) => [n, []]));
  const score = new Map(checkpoints.map((n) => [n, []]));
  const winners = [];

  for (let seed = 1; seed <= 400; seed += 1) {
    const market = makeMarket(seed);
    let top = null;
    shuffle(settings).forEach((setting, i) => {
      const returns = strategyReturns(market, setting.lookback, setting.hold);
      const value = sharpe(returns);
      if (!top || value > top.value) top = { ...setting, returns, value };
      const attempts = i + 1;
      if (!best.has(attempts)) return;
      best.get(attempts).push(top.value);
      score.get(attempts).push(luckScore(top.returns, attempts));
    });
    if (seed <= 100) winners.push({ market, lookback: top.lookback, hold: top.hold });
  }

  const ranges = { 1: [-0.15, 0.15], 5: [0.40, 0.65], 10: [0.55, 0.80], 54: [0.85, 1.05] };
  const measured = checkpoints.map((n) => ({
    attempts: n, bestSharpe: median(best.get(n)), score: median(score.get(n)),
  }));
  for (const { attempts, bestSharpe, score: middle } of measured) {
    const [low, high] = ranges[attempts];
    assert.ok(bestSharpe >= low && bestSharpe <= high, `best Sharpe at ${attempts}: ${bestSharpe}`);
    assert.ok(middle >= 0.42 && middle <= 0.64, `score at ${attempts}: ${middle}`);
  }
  const passed = score.get(54).filter((value) => value >= 0.95).length / 400;
  assert.ok(passed <= 0.03, `share of scores reaching 0.95 at 54: ${passed}`);

  // The best of all 54, locked in and run on 100 possible next years.
  const ahead = winners.map(({ market, lookback, hold }) => futures(market, lookback, hold));
  const averageSharpe = median(ahead.map((f) => f.averageSharpe));
  const lost = median(ahead.map((f) => f.lost));
  assert.ok(Math.abs(averageSharpe) <= 0.1, `median average Sharpe ahead: ${averageSharpe}`);
  assert.ok(lost >= 48 && lost <= 58, `median paths lost: ${lost}`);

  // The figures themselves, for comparing with the design's table.
  t.diagnostic(JSON.stringify({ measured, passed, averageSharpe, lost }));
});

// The game's figures: a score is rounded down, so 0.949 never shows as the
// bar's 0.95, and a Sharpe ratio that rounds to nothing has no minus sign.
test('figures never mislead by rounding', () => {
  assert.equal(formatScore(0.949), '0.94');
  assert.equal(formatScore(0.95), '0.95');
  assert.equal(formatScore(0.29), '0.29');
  assert.equal(formatScore(0.999), '0.99');
  assert.equal(formatSharpe(-0.004), '0.00');
  assert.equal(formatSharpe(-0.312), '−0.31');
  assert.equal(formatSharpe(0.678), '0.68');
});
