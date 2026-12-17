// The maths of "Beat the market": a simulated market with nothing in it to
// find, a trend-following rule a visitor tunes on it, and the statistics that
// say how much of the rule's best result could be luck.
//
// Everything here is plain numbers, with no page access, so the same code runs
// in the browser and under node's test runner (tests/market-math.test.js).
// The statistics port sharpe, probabilistic_sharpe, expected_max_sharpe and
// deflated_sharpe from the Trading System's quant/stats.py.

// The sliders' settings, in days. 9 x 6 = 54 settings in all.
export const LOOKBACKS = [5, 10, 20, 40, 60, 90, 120, 180, 250];
export const HOLDS = [1, 5, 10, 21, 42, 63];
export const START = { lookback: 60, hold: 21 };

export const WARMUP = 250;  // earlier days that only feed the longest look-back
export const SCORED = 756;  // three years of scored days
export const YEAR = 252;    // trading days in a year, for annualising and for each future
export const FUTURES = 100; // possible next years in the reveal
export const BAR = 0.95;    // the beats-luck score a result needs to be taken seriously

const VOLATILITY = 0.01; // 1% a day, with no drift: on average the market goes nowhere
const FIRST_PRICE = 100;
const EULER_GAMMA = 0.5772156649015329;
const FLAT = 1e-12;      // a spread below this is rounding, not movement

// ---- Market numbers ----

const MAX_SEED = 999999;

// The market number in an address such as "?seed=8231", or null when there is
// none or it is not a whole number from 1 to 999999. A leading zero is refused
// so that each market has one address.
export function parseSeed(search) {
  const text = new URLSearchParams(search).get('seed');
  return text && /^[1-9]\d{0,5}$/.test(text) ? Number(text) : null;
}

export const newSeed = () => 1 + Math.floor(Math.random() * MAX_SEED);

// ---- Random numbers ----

// mulberry32's state only ever steps by one fixed constant, so every seed
// starts somewhere on one shared cycle of 2^32 states, and two streams overlap
// when their starts land within a stream's length of each other. Fed the raw
// numbers, market 21836's future 30 (seed 21836030) replayed 252 of that
// market's own days. murmur3's finaliser mixes each number one-to-one before
// it becomes the state, which moves the starts to scattered places on the
// cycle. It does not stop overlaps: counted over every market number when this
// was written, 24 markets still have a future that repeats some of their own
// days (19222's future 11 repeats days 427 to 678), and 569 have two futures
// that share days.
function mix(seed) {
  let h = seed >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// mulberry32: a small, fast generator whose stream is fixed by its seed, so a
// market number always gives the same market. Uniform on [0, 1).
function mulberry32(seed) {
  let a = mix(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Daily returns drawn from a bell curve (Box-Muller, one draw per two uniform
// numbers). 1 - u keeps the logarithm away from zero.
function dailyReturns(seed, count) {
  const uniform = mulberry32(seed);
  const out = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const u = 1 - uniform();
    const v = uniform();
    out[i] = VOLATILITY * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  return out;
}

// prices[t + 1] = prices[t] * (1 + returns[t]): return t is the move from the
// close of day t to the next close.
function compound(firstPrice, returns) {
  const prices = new Float64Array(returns.length + 1);
  prices[0] = firstPrice;
  for (let t = 0; t < returns.length; t += 1) prices[t + 1] = prices[t] * (1 + returns[t]);
  return prices;
}

// The market: 250 warm-up days, then 756 scored days.
export function makeMarket(seed) {
  const returns = dailyReturns(seed, WARMUP + SCORED);
  return { seed, returns, prices: compound(FIRST_PRICE, returns) };
}

// ---- The trading rule ----

// The position held on days from .. from + count - 1. Every `hold` days the
// rule compares the day's price with the one `lookback` days earlier: higher,
// or the same, is long (1), lower is short (-1). Between decisions the position
// is carried. A decision on day t uses prices up to prices[t] and earns from
// returns[t] on, so it never sees the move it is betting on.
export function positions(prices, lookback, hold, from, count) {
  const out = new Int8Array(count);
  let position = 1;
  for (let i = 0; i < count; i += 1) {
    const t = from + i;
    if (i % hold === 0) position = prices[t] >= prices[t - lookback] ? 1 : -1;
    out[i] = position;
  }
  return out;
}

// What the rule earns on each scored day.
export function strategyReturns(market, lookback, hold) {
  const held = positions(market.prices, lookback, hold, WARMUP, SCORED);
  const out = new Float64Array(SCORED);
  for (let i = 0; i < SCORED; i += 1) out[i] = held[i] * market.returns[WARMUP + i];
  return out;
}

// What simply holding the market earns on each scored day.
export const holdReturns = (market) => market.returns.slice(WARMUP);

// The compounded return to date, from 0 before the first day.
export function cumulative(returns) {
  const out = new Float64Array(returns.length + 1);
  for (let i = 0; i < returns.length; i += 1) out[i + 1] = (1 + out[i]) * (1 + returns[i]) - 1;
  return out;
}

// ---- Statistics ----

function mean(values) {
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

// Standard deviation, dividing by n - 1 (the sample estimate, ddof=1).
function sampleSd(values, average = mean(values)) {
  let sum = 0;
  for (const value of values) sum += (value - average) ** 2;
  return Math.sqrt(sum / (values.length - 1));
}

// Skew and kurtosis (not excess), with the n-divided spread, as stats.py's
// _moments. A flat series counts as a bell curve.
function moments(values, average) {
  let sum2 = 0;
  for (const value of values) sum2 += (value - average) ** 2;
  const sd = Math.sqrt(sum2 / values.length);
  if (sd < FLAT) return { skew: 0, kurtosis: 3 };
  let sum3 = 0;
  let sum4 = 0;
  for (const value of values) {
    const z = (value - average) / sd;
    sum3 += z ** 3;
    sum4 += z ** 4;
  }
  return { skew: sum3 / values.length, kurtosis: sum4 / values.length };
}

// The standard normal CDF, by Marsaglia's series (J. Stat. Software, 2004):
// Phi(x) = 1/2 + phi(x) (x + x^3/3 + x^5/(3*5) + ...), good to about 1e-15.
// Beyond 10 standard deviations the answer is 0 or 1 to far better than that,
// and the series' terms would grow too large to add.
// NaN is returned at once: the loop below stops when a sum stops changing,
// and a NaN sum never compares equal, so it would never stop.
function normalCdf(x) {
  if (Number.isNaN(x)) return NaN;
  if (x < -10) return 0;
  if (x > 10) return 1;
  const q = x * x;
  let sum = x;
  let term = x;
  let previous = 0;
  for (let i = 1; sum !== previous; i += 2) {
    previous = sum;
    term *= q / (i + 2);
    sum += term;
  }
  return 0.5 + sum * Math.exp(-0.5 * q - 0.91893853320467274178); // ln(sqrt(2 pi))
}

// Its inverse, by Wichura's algorithm AS 241 (PPND16, Applied Statistics,
// 1988), good to about 1e-16. Python's NormalDist.inv_cdf uses the same one.
function normalInverse(p) {
  const q = p - 0.5;
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    return q * (((((((2509.0809287301226727 * r + 33430.575583588128105) * r
      + 67265.770927008700853) * r + 45921.953931549871457) * r
      + 13731.693765509461125) * r + 1971.5909503065514427) * r
      + 133.14166789178437745) * r + 3.387132872796366608)
      / (((((((5226.495278852545925 * r + 28729.085735721942674) * r
      + 39307.89580009271061) * r + 21213.794301586595867) * r
      + 5394.1960214247511077) * r + 687.1870074920579083) * r
      + 42.313330701600911252) * r + 1);
  }
  let r = Math.sqrt(-Math.log(q < 0 ? p : 1 - p));
  let x;
  if (r <= 5) {
    r -= 1.6;
    x = (((((((7.7454501427834140764e-4 * r + 0.0227238449892691845833) * r
      + 0.24178072517745061177) * r + 1.27045825245236838258) * r
      + 3.64784832476320460504) * r + 5.7694972214606914055) * r
      + 4.6303378461565452959) * r + 1.42343711074968357734)
      / (((((((1.05075007164441684324e-9 * r + 5.475938084995344946e-4) * r
      + 0.0151986665636164571966) * r + 0.14810397642748007459) * r
      + 0.68976733498510000455) * r + 1.6763848301838038494) * r
      + 2.05319162663775882187) * r + 1);
  } else {
    r -= 5;
    x = (((((((2.01033439929228813265e-7 * r + 2.71155556874348757815e-5) * r
      + 0.0012426609473880784386) * r + 0.026532189526576123093) * r
      + 0.29656057182850489123) * r + 1.7848265399172913358) * r
      + 5.4637849111641143699) * r + 6.6579046435011037772)
      / (((((((2.04426310338993978564e-15 * r + 1.4215117583164458887e-7) * r
      + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r
      + 0.0148753612908506148525) * r + 0.13692988092273580531) * r
      + 0.59983220655588793769) * r + 1);
  }
  return q < 0 ? -x : x;
}

// The Sharpe ratio, annualised over `periods` days. One deliberate difference
// from stats.py: a spread below 1e-12 counts as none, so a constant series
// scores 0 where Python divides by a rounding error and gets a huge number.
export function sharpe(returns, periods = YEAR) {
  if (returns.length < 2) return 0;
  const average = mean(returns);
  const sd = sampleSd(returns, average);
  return sd < FLAT ? 0 : (average / sd) * Math.sqrt(periods);
}

// The probabilistic Sharpe ratio (Bailey and Lopez de Prado, 2012): the chance
// that the true daily Sharpe is above `benchmark` (also daily), allowing for
// the sample's length, skew and fat tails. Under 10 days it says 0.5.
export function probabilisticSharpe(returns, benchmark = 0) {
  const n = returns.length;
  if (n < 10) return 0.5;
  const average = mean(returns);
  const sd = sampleSd(returns, average);
  if (sd < FLAT) return 0.5;
  const ratio = average / sd;
  const { skew, kurtosis } = moments(returns, average);
  const spread = 1 - skew * ratio + ((kurtosis - 1) / 4) * ratio ** 2;
  if (spread <= 0) return 0.5;
  return normalCdf(((ratio - benchmark) * Math.sqrt(n - 1)) / Math.sqrt(spread));
}

// The daily Sharpe the best of `tries` skill-free strategies would usually
// show, when their Sharpe ratios vary by `variance`. `tries` may be a fraction.
export function expectedMaxSharpe(tries, variance) {
  if (tries <= 1 || variance <= 0) return 0;
  return Math.sqrt(variance) * ((1 - EULER_GAMMA) * normalInverse(1 - 1 / tries)
    + EULER_GAMMA * normalInverse(1 - 1 / (tries * Math.E)));
}

// The deflated Sharpe ratio (Bailey and Lopez de Prado, 2014): the
// probabilistic Sharpe against the best that luck would show after `tries`.
// Below about 0.95 the result cannot be told apart from picking the luckiest.
export function deflatedSharpe(returns, tries, variance = 1 / returns.length) {
  if (returns.length < 10) return 0.5;
  return probabilisticSharpe(returns, expectedMaxSharpe(tries, variance));
}

// Neighbouring settings are nearly the same bet, so attempts count as fewer
// separate tries: 10 as about 4, all 54 as about 11. The power was fitted by
// simulation so that a typical lucky best scores about 0.5 however many
// settings were tried.
export const effectiveTries = (attempts) => attempts ** 0.6;

// The beats-luck score of the best result after `attempts` settings.
export const luckScore = (returns, attempts) => deflatedSharpe(returns, effectiveTries(attempts));

// ---- The reveal ----

// Runs a locked setting on 100 possible next years. Future k continues the
// market from its last price on its own stream of returns (seed * 1000 + k, so
// a market number replays the same futures), and the rule decides afresh on
// its first day. Each path is the compounded return, from 0.
//   averageSharpe: the mean of the 100 annualised Sharpe ratios
//   lost: how many paths end below 0
//   middle: the index of the path ranked 51st by its end, lowest first
export function futures(market, lookback, hold) {
  const today = market.prices.length - 1;
  const paths = [];
  let sharpeSum = 0;
  for (let k = 0; k < FUTURES; k += 1) {
    const ahead = dailyReturns(market.seed * 1000 + k, YEAR);
    const prices = new Float64Array(today + 1 + YEAR);
    prices.set(market.prices);
    prices.set(compound(market.prices[today], ahead).subarray(1), today + 1);
    const held = positions(prices, lookback, hold, today, YEAR);
    const earned = new Float64Array(YEAR);
    for (let i = 0; i < YEAR; i += 1) earned[i] = held[i] * ahead[i];
    paths.push(cumulative(earned));
    sharpeSum += sharpe(earned);
  }
  const end = (k) => paths[k][YEAR];
  const lost = paths.filter((_, k) => end(k) < 0).length;
  const ranked = paths.map((_, k) => k).sort((a, b) => end(a) - end(b));
  return { paths, averageSharpe: sharpeSum / FUTURES, lost, middle: ranked[FUTURES >> 1] };
}
