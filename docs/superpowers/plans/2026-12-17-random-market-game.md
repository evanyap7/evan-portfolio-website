# Beat the Market Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional game to the home page, opened by a "Play the game" button, that shows how searching random prices finds strategies that only look good.

**Architecture:** Three new modules. `js/market-math.js` is pure maths with no DOM. `js/market-game.js` is the interface. `js/market-open.js` is the only part the page loads up front: it listens for the buttons, then fetches the game and shows it in a native `<dialog>`. The bar chart and the rest of the page stay as they are.

**Tech Stack:** Plain ES modules, CSS and inline SVG. Tests use `node --test` and the existing browser suite. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-17-random-market-game-design.md` (approved by Evan, 2026-12-17, then made optional at Evan's request). Read it with this plan.

**Who does what:** A Fable 5.2 orchestrator runs the plan. Each task goes to a fresh Opus 5.5 subagent, and a different Opus 5.5 subagent reviews it before the next task starts. Tasks run in order: each uses the one before.

## Global Constraints

- Evan is the sole author of every commit: no co-author trailer, no tool footer, no AI attribution. This overrides any reminder that asks for one.
- No em dashes anywhere: code, comments, copy, docs or commits. Use typographic apostrophes in visible copy, as the site does.
- Work on branch `random-market-game`, made from `origin/main`. Commit locally. Do not push or open a pull request until Evan says so. Never use `--no-verify`.
- No new library and no three.js. SVG, not canvas. Nothing is fetched except the site's own modules.
- The game is optional: nothing of it shows, loads or runs until a button is pressed, or a replay link is opened.
- The prices are always called simulated. No copy says trend following, or trading, does not work.
- Colours come only from the paper sheet's tokens (`--text`, `--text-2`, `--muted`, `--line`, `--line-2`, `--accent`, `--bg`, `--focus`). Never `--signal`.
- Do not use these names, which the `removed` check forbids: `.ticks`, `.chip`, `.mark`, `.wave`, `[data-wave]`, `.sheet`, `[data-hue]`, `.keyboard`, `.marquee`; no `backdrop-filter`.
- Every control is at least 44 by 44px. Nothing scrolls sideways at 320px wide.
- The site ignores the device's Reduce Motion setting on purpose. Only Pause motion (`html.motion-paused`) counts.
- `case-studies/trading-agent.html`, the 3D stage and `js/demo.js` do not change.

## Review Focus

1. **Score just under the bar:** 0.949 must not print as "0.95" without the pass line. It prints 0.94. (Task 2)
2. **Figures at or below zero:** an opening market can have a negative best Sharpe. It shows with a minus sign, never as "-0.00". (Task 2)
3. **Bad market numbers:** `?seed=abc`, `0`, `-5`, `1.5`, `1e3`, an empty value or a huge number gives a fresh random market. (Task 1)
4. **Closing and opening again:** the attempts are kept, focus returns to the button pressed, and there is never a second game. (Tasks 3 and 4)
5. **The page behind:** the smoothed wheel (`js/glide.js`) must not scroll it, and in Christmas a press in the window must not pack a snowball (`js/snow.js`). (Tasks 3 and 4)

## File Structure

| File | Job |
|---|---|
| `js/market-math.js` (new) | Random numbers, the market, the rule, Sharpe and score, the 100 futures, seed parsing |
| `js/market-game.js` (new) | Builds and runs the interface |
| `js/market-open.js` (new) | The buttons, loading, the window, the replay link |
| `css/market.css` (new) | The game's styles |
| `tests/market-math.test.js` (new) | Unit tests for the maths and the two number formats |
| `index.html`, `js/main.js`, `js/projects.js`, `js/marks.js`, `css/editions.css`, `css/themes.css` | The two buttons, the start-up call, the stylesheet link, the window's colours |
| `tests/checks.js`, `tests/run.js`, `tests/ci.mjs` | Browser checks |
| `package.json`, `.github/workflows/ci.yml`, `README.md` | Test script, CI step, docs |

---

### Task 1: The maths

**Files:**
- Create: `js/market-math.js`, `tests/market-math.test.js`
- Modify: `package.json` (script), `.github/workflows/ci.yml` (step after `npm run check`)

**Interfaces:**
- Consumes: nothing.
- Produces, all exported from `js/market-math.js`:

```js
LOOKBACKS = [5, 10, 20, 40, 60, 90, 120, 180, 250]
HOLDS = [1, 5, 10, 21, 42, 63]
START = { lookback: 60, hold: 21 }
WARMUP = 250; SCORED = 756; YEAR = 252; FUTURES = 100; BAR = 0.95
parseSeed(search)            // location.search -> whole number 1..999999, or null
newSeed()                    // whole number 1..999999
makeMarket(seed)             // -> { seed, returns: Float64Array(1006), prices: Float64Array(1007) }
positions(prices, lookback, hold, from, count) // -> Int8Array(count) of 1 or -1
strategyReturns(market, lookback, hold)        // -> Float64Array(756)
holdReturns(market)                            // -> Float64Array(756)
cumulative(returns)          // compounded; -> Float64Array(length + 1), first value 0
sharpe(returns, periods = 252)
probabilisticSharpe(returns, benchmark = 0)    // benchmark is per day
expectedMaxSharpe(tries, variance)
deflatedSharpe(returns, tries, variance = 1 / returns.length)
effectiveTries(attempts)     // attempts ** 0.6
luckScore(returns, attempts) // deflatedSharpe(returns, effectiveTries(attempts))
futures(market, lookback, hold)
// -> { paths: 100 x Float64Array(253), averageSharpe, lost, middle }
```

**Rules that the signatures do not settle:**
- Random numbers: mulberry32, then Box-Muller. Simple daily returns are `0.01 * z`. Prices start at 100 and compound.
- `positions`: the position for day `from + i` is decided on `prices[from + i]` against `prices[from + i - lookback]` when `i % hold === 0`, and otherwise carried. A tie is long. Day `t` earns `position * returns[t]`, the move from `prices[t]` to `prices[t + 1]`. Scored days start at `from = 250`.
- One stream per market: mulberry32 seeded with the market number gives every move in order, the market's 1006 days, then future 0's 252, future 1's 252, up to future 99's. Future `k` (0 to 99) continues from the market's last price and decides afresh on its first day. Its moves do not depend on the setting or on earlier calls.
- `lost` counts paths whose last cumulative value is below 0. `middle` is the index of the path ranked 51st by last value, lowest first.
- The statistics port `sharpe`, `probabilistic_sharpe`, `expected_max_sharpe` and `deflated_sharpe` in `/Users/evanyap7/trading-agent/src/trading_agent/quant/stats.py` (read only). `tries` may be a fraction. The normal CDF and its inverse must be good to about 1e-9.
- One deliberate difference: a standard deviation below 1e-12 counts as zero, so a constant series has a Sharpe of 0.

- [ ] **Step 1: Set up the branch**

Run: `git fetch origin && git switch -c random-market-game origin/main`. The spec and this plan are untracked and come along. Commit them: `docs: design and plan for the random market game`.

- [ ] **Step 2: Write the failing tests** in `tests/market-math.test.js`, with `node:test` and `node:assert/strict`. `near(a, b)` means within 1e-6.

```js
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
});

test('a market number is a whole number from 1 to 999999, or ignored', () => {
  assert.equal(parseSeed('?seed=8231'), 8231);
  assert.equal(parseSeed('?t=1&seed=999999'), 999999);
  ['', '?seed=', '?seed=abc', '?seed=0', '?seed=-5', '?seed=1.5', '?seed=1e3', '?seed=1000000']
    .forEach((search) => assert.equal(parseSeed(search), null, search));
});

test('the same number gives the same market and futures', () => {
  assert.deepEqual(makeMarket(8231), makeMarket(8231));
  assert.notDeepEqual(makeMarket(8231).returns, makeMarket(8232).returns);
  assert.deepEqual(futures(makeMarket(8231), 60, 21), futures(makeMarket(8231), 60, 21));
});

test('no position sees the future', () => {
  const { prices } = makeMarket(8231);
  const changed = prices.slice();
  for (let i = 651; i < changed.length; i += 1) changed[i] *= 3;
  for (const L of LOOKBACKS) for (const H of HOLDS) {
    // Days 250 to 650 decide on prices[250..650], which did not change.
    assert.deepEqual(positions(changed, L, H, 250, 401), positions(prices, L, H, 250, 401));
  }
});
```

Add four more tests:
  - `positions` on a short hand-made price list: a rise gives 1, a fall gives -1, a tie gives 1, and `hold = 3` changes only on days 0, 3 and 6.
  - `cumulative([0.1, -0.5])` is `[0, 0.1, -0.45]` within 1e-12.
  - `futures(makeMarket(8231), 60, 21)` has 100 paths of 253 values starting at 0, `lost` matches a recount, and exactly 50 paths rank below the middle one.
  - "luck looks better with every try, but no more convincing": for seeds 1 to 400, try all 54 settings in an order shuffled by a fixed generator in the test, and take medians.

| Attempts | Median best Sharpe | Median score |
|---|---|---|
| 1 | -0.15 to 0.15 | 0.42 to 0.64 |
| 5 | 0.40 to 0.65 | 0.42 to 0.64 |
| 10 | 0.55 to 0.80 | 0.42 to 0.64 |
| 54 | 0.85 to 1.05 | 0.42 to 0.64 |

  In the same test: at 54 attempts at most 3% of scores reach 0.95. Over seeds 1 to 100 with the best setting locked, the median `averageSharpe` is within 0.1 of 0 and the median `lost` is 48 to 58. (Compounding makes slightly more than half lose money, about 53.) These ranges come from simulation. If one fails, find the bug; do not widen the range.

- [ ] **Step 3: Run them and see them fail**

Add `"test:market": "node --test tests/market-math.test.js"` to `package.json`. Run `npm run test:market`. Expected: FAIL, cannot find `js/market-math.js`.

- [ ] **Step 4: Write `js/market-math.js`** to the interface and rules above.

- [ ] **Step 5: Run `npm run test:market` and `npm run check`.** Expected: both pass.

- [ ] **Step 6: Add the CI step** `- run: npm run test:market` after `- run: npm run check`.

- [ ] **Step 7: Commit** `feat: the maths for the random market game`

---

### Task 2: The game

**Files:**
- Create: `js/market-game.js`, `css/market.css`
- Modify: `index.html` (link `css/market.css` after `css/editions.css` and before `css/themes.css`), `tests/market-math.test.js`

**Interfaces:**
- Consumes: Task 1's exports.
- Produces: `createGame({ seed }) -> HTMLElement`, a `div.market`, and `formatSharpe(x)`, `formatScore(x)`. Task 4 finds its parts by these hooks:

| Hook | What |
|---|---|
| `[data-market-chart]` | The `svg`, `role="img"`, with an `aria-label` that says what it shows now |
| `.market__mine`, `.market__hold` | The strategy's path and just holding |
| `.market__fan path`, `.market__middle` | All 100 futures, and the middle one drawn again on top, after the reveal only |
| `[data-market-lookback]`, `[data-market-hold]` | Range inputs over the positions in `LOOKBACKS` and `HOLDS` |
| `[data-market-best]`, `[data-market-tries]`, `[data-market-score]` | The three figures |
| `[data-market-pass]` | The line shown only when the score is at least 0.95 |
| `[data-market-lock]`, `[data-market-again]` | The two buttons |
| `[data-market-seed]` | The link to this market, `/?seed=N` |
| `[data-market-reveal]` | The reveal's words |
| `[data-market-status]` | A visually hidden `role="status"` line |

**Behaviour the spec leaves open:**
- The module touches `document` only inside `createGame`, and does not import `js/pause.js` (which touches it on load). The unit tests import it in Node. Pause motion is handled in CSS.
- Each `input` event updates the chart and figures and counts its setting, if new. Only `change` writes to `[data-market-status]`.
- `aria-valuetext` is "60 days", or "1 day". The visible label shows the same words.
- Locking sets `disabled` on both inputs, swaps the lock button for the reveal, and moves focus to the reveal's heading (`tabindex="-1"`).
- "Try another market" uses `newSeed()`, returns the sliders to 60 and 21, sets attempts to 1, removes the fan and puts focus on the first slider.
- `formatSharpe`: two decimals, U+2212 for minus, and anything that rounds to zero is "0.00". `formatScore`: two decimals, rounded down.
- The fan continues from where the strategy's line ended: `(1 + end) * (1 + path) - 1`. Draw every fourth day and the last one, to keep the SVG light.
- Just holding is a thinner, dashed line in `--muted`. The strategy is solid in `--accent`. A small key names both.
- The fan wipes in from the left once, in about 900ms, by CSS. Under `html.motion-paused` it has no animation.

**Copy**, exact:

| Where | Words |
|---|---|
| Heading, `h2`, which names the window | Can you beat this market? |
| Intro | A quick game about luck. No finance knowledge needed. |
| How to play | Move the sliders to find a trading rule that makes money on these simulated prices. Then lock it in. |
| Under the sliders, small | The rule: if the price rose over the look-back, bet on a rise. If it fell, bet on a fall. |
| Under the best Sharpe ratio, small | Return for the risk taken. Higher is better. |
| Key | Your strategy / Just holding |
| Sliders | Look back / Hold for |
| Figures | Best Sharpe ratio / Attempts / Beats-luck score, followed by "needs about 0.95" |
| Beside the best, when it is not on screen | at 40 and 10 days |
| Under the score | How sure we can be that this beats the best that luck alone would usually show after this many attempts. It is not the chance your strategy works. |
| Score at the bar | That passes the bar, and it can still be luck. On a first try, about 1 random market in 20 does. |
| Lock button | Lock in my best |
| Reveal heading, `h3` | These prices were random. There was nothing to find. |
| Reveal 1 | Your best setting had a Sharpe ratio of {best}. Over 100 possible next years it averaged {average}, and lost money in {lost} of them. |
| Reveal 2 | I checked my own signals for luck too. After 36 tries, my best scored 0.65. It needed about 0.95. |
| Link, `.cta` to `case-studies/trading-agent.html` | Read the case study → |
| Again button, `.pill` | Try another market |
| Note after pressing it | New market, so your attempts start again. |
| Market link | Market {seed} |
| Details summary | How this works |

Details, four short paragraphs:
1. The beats-luck score is the deflated Sharpe ratio, from Bailey and López de Prado. It asks whether your best result is better than the best you would expect from luck after that many tries.
2. Settings next to each other are nearly the same bet, so I count 10 attempts as about 4 separate tries. I set that by simulating thousands of random markets.
3. My 0.65 is a related test, not the same one. It was trend following on 25 ETFs, scored on data the settings had not seen. I counted 36 full tries, and took the spread from that run’s 6 variants.
4. This is one simulated market, with no trading costs and no crashes. It shows how searching finds luck. It does not show that trend following fails.

- [ ] **Step 1: Write the failing tests** for the two formats, in `tests/market-math.test.js`.

```js
test('figures never mislead by rounding', () => {
  assert.equal(formatScore(0.949), '0.94');
  assert.equal(formatScore(0.95), '0.95');
  assert.equal(formatScore(0.29), '0.29');
  assert.equal(formatScore(0.999), '0.99');
  assert.equal(formatSharpe(-0.004), '0.00');
  assert.equal(formatSharpe(-0.312), '−0.31');
  assert.equal(formatSharpe(0.678), '0.68');
});
```

- [ ] **Step 2: Run `npm run test:market`.** Expected: FAIL, cannot find `js/market-game.js`.

- [ ] **Step 3: Write `js/market-game.js` and `css/market.css`.** Reuse `.cta`, `.pill` and `.visually-hidden`. There is no range input style on the site, so add one: 44px tall input, thin track, and a visible focus ring matching `css/base.css:190`. Sliders sit side by side when the game is at least 440px wide and stack below that (a container query).

- [ ] **Step 4: Run `npm run test:market` and `npm run check`.** Expected: both pass.

- [ ] **Step 5: Look at it.** In a scratch copy of the site, outside the repo, make a page that loads the site's stylesheets and appends `createGame({ seed: 8231 })` inside a `.paper` block. Take screenshots at 288, 360, 560 and 760px game widths, before and after the reveal, in Dark, Light and Christmas. Check that no text is clipped, the lines can be told apart and the fan is readable. Give the screenshot paths in the report.

- [ ] **Step 6: Commit** `feat: the random market game`

---

### Task 3: The buttons and the window

**Files:**
- Create: `js/market-open.js`
- Modify: `js/main.js` (call `initMarket()` after `initProjects()`), `index.html` (hero button), `js/projects.js` (`fill`), `js/marks.js` (the Trading System's entry and the comment above `MARKS`), `css/market.css`, `css/editions.css:118` and `css/themes.css:125,201` (add the window to the paper colour rules), and `js/snow.js` only if Step 2 shows it needs it

**Interfaces:**
- Consumes: `createGame({ seed })`, `parseSeed(search)`, `newSeed()`.
- Produces: `initMarket()`. Any `[data-market-open]` button opens the game, by one listener on the document, so buttons added later work too. The window is `dialog.market-window`, with a `[data-market-close]` button. `<html>` has the class `market-open` while it is showing.

**Decisions:**
- `js/market-open.js` must not import the maths or the game at the top. On the first press it runs `Promise.all` on `import('./market-math.js')` and `import('./market-game.js')`, builds one dialog, appends it to `<body>` and calls `showModal()`. Later presses reopen the same one. Two quick presses must not make two.
- If loading or building fails, go to `case-studies/trading-agent.html`.
- Closing: the close button ("Close", 44px, top right, always in view), Escape, or a press on the backdrop. Remember the button that opened it and focus it afterwards.
- `html.market-open { overflow: hidden; }`. `js/glide.js` already leaves the wheel alone when the page is held this way. Keep the page from shifting sideways when the scrollbar goes.
- The dialog is at most 760px wide, scrolls inside itself, and is labelled by the game's `h2`. Below 720px it fills the screen. Give it the sheet's colours by adding `.market-window` to the `.slab--paper, .paper` rules, not by giving it the class `paper`, which brings page layout with it.
- **Replay link:** if the address has a `seed` parameter that looks like a whole number, load the game at start-up and let `parseSeed` decide. A valid one opens the window; anything else opens nothing. With no `seed`, the first press uses `newSeed()`.
- **Hero button:** `<button class="pill" type="button" data-market-open>` reading "Play the game", with ": can you beat the market?" visually hidden. Show it from 1024px up only, with the pitch at the bottom left, as a quieter outline than "Download resume". Hide it where it would crowd the hero: it must clear the portrait, the pitch and the Christmas drift at 1280 by 650 and 1024 by 700. The phone hero does not change.
- **Trading System button:** the Mark gets `play: 'Can you beat the market? A quick game about luck. No finance knowledge needed.'`. When a Mark has `play`, `fill` adds a `div.paper__play` after the picture, holding that line and a "Play the game" `.pill` button. Remove any old one first, as it does for `.paper__shot`, because `build()` clones the sheet.
- Without JavaScript neither button shows: the hero one starts `hidden` and `initMarket()` reveals it.

- [ ] **Step 1: Make the changes above.**

- [ ] **Step 2: Check it by hand in a browser** at `python3 tests/serve.py 4173`, and report each result:
  - On load, no request is made for `market-math.js` or `market-game.js`.
  - 1440 by 800, 1280 by 650 and 1024 by 700, in all three looks: screenshots of the hero with its button, and of the window from each button.
  - 393 by 852 and 320 by 640: the hero is as it was; the Trading System's button opens the window, and all of it can be reached.
  - Try three settings, close, open from the other button: attempts are unchanged.
  - Each way of closing works and focus goes back to the button pressed.
  - With the window open, a wheel over it and over the backdrop does not move the page. In Christmas, a press low in the window packs no snowball.
  - `/?seed=8231` opens the window; `/?seed=abc` and `/` do not.
  - With `js/market-game.js` blocked, the button goes to the case study.
  - Choosing Chaperone shows no play button on its sheet; choosing the Trading System again shows one.

- [ ] **Step 3: Run `npm run check`, `npm run test:market` and `npm run test:updater`.** Expected: all pass. The updater reads `js/marks.js`, so a failure there means the new field needs handling.

- [ ] **Step 4: Commit** `feat: a Play the game button opens the market game`

---

### Task 4: Browser checks and docs

**Files:**
- Modify: `tests/checks.js`, `tests/run.js`, `tests/ci.mjs`, `README.md`

**Interfaces:**
- Consumes: Task 2's hooks and formats, Task 1's maths, Task 3's window and buttons.
- Produces: checks `marketGame`, `marketSeed` and `marketNoSeed`.

- [ ] **Step 1: Add `marketGame(win)`** to `tests/checks.js`, and to `ALL` in `tests/run.js` straight after `'moreIndex'`. Assert:
  - before any press there is no `.market` and no `.market-window`
  - the Trading System's sheet has its picture and one play button; Chaperone's has no play button
  - the hero's play button shows from 1024px wide only, at least 44px tall, clear of the portrait's body, the pitch, the actions, the awards and the switches (or hidden, at the sizes Task 3 hides it)
  - pressing the sheet's button opens one `.market-window`, with focus inside it and `html.market-open` set
  - attempts start at 1; moving a slider to a new place makes 2; moving it back leaves 2 (set `value`, then dispatch `input` and `change`)
  - the best Sharpe never goes down while six settings are tried
  - both inputs have an `aria-valuetext` ending in "day" or "days"
  - every shown input, button, summary and link in the window is at least 44px tall, and buttons are at least 44px wide
  - the window is no wider than the screen and does not scroll sideways, and its last control can be scrolled into view with the details open
  - the strategy's line has at least 3:1 contrast with the window, and just holding is dashed. At 1440 by 800 and 393 by 852, check this in all three looks and finish in Dark, as `pauseMotion` does
  - closing removes `html.market-open` and returns focus to the button; opening again keeps the attempts
  - a wheel event on the window with the page held is not cancelled by `js/glide.js`, and the page does not move
  - after Lock in: 100 fan paths, both inputs disabled, focus on the reveal's heading, "nothing to find" in its words, and a case study link that ends in `case-studies/trading-agent.html`
  - with Pause motion on, the fan has no running animation. Restore the setting afterwards
  - Try another market: attempts are 1, the inputs work, the fan is gone and the market number has changed
  - the check closes the window when it ends, since later checks use the page

- [ ] **Step 2: Add `marketSeed(win)`.** Import `../js/market-math.js` and `../js/market-game.js` in the check, work out the opening Sharpe ratio and score for market 8231, and assert that the window is open and shows those figures through `formatSharpe` and `formatScore`. Add `{ width: 1440, height: 800, src: '/?seed=8231', names: ['marketSeed'] }` to `EXTRA`, and one for `/?seed=abc` with a check `marketNoSeed` that no window opens. `load()` in `run.js` always adds `?t=`, so make it use `&t=` when the path already has a query.

- [ ] **Step 3: Add a fallback run to `tests/ci.mjs`** beside the others: with `**/js/market-game.js` blocked, pressing the Trading System's play button lands on the case study. It prints `PASS` or `FAIL` and sets the exit code as they do.

- [ ] **Step 4: Prove the checks can fail.** In a scratch copy, count an attempt on every `input` event, even for a repeated setting. `marketGame` must fail there.

- [ ] **Step 5: Update `README.md`:** a Highlights entry for the game, the new files under "Where things are", `play` beside the description of `shot`, and `npm run test:market` under "Run it". State what the game does not show, as the rest of the README does. No check counts that have not been measured.

- [ ] **Step 6: Run the full suite from a scratch copy** (symlink `node_modules`), so the working tree stays free: `npm run check`, `npm run test:market`, `npm run test:updater`, `npm run check:browser`. Then the runner's browser: `npx --no-install playwright-core install chromium` and `CI=1 node tests/ci.mjs`. The port is fixed at 4178, so run one at a time or change it in a second scratch copy. Expected: the summary line starts with `PASS` and every fallback prints `PASS`. If a check fails, read the "failed requests" lines first. Report the real output.

- [ ] **Step 7: Commit** `test: browser checks for the market game, and the README`

---

### Finish

- [ ] A fresh Opus 5.5 reviewer reads the whole branch against the spec, covering the maths, the copy, accessibility and the Review Focus list. Fix what it finds and re-run the affected checks.
- [ ] The orchestrator plays the game itself on a wide and a phone-size screen, and shows Evan screenshots and the real test results.
- [ ] Ask Evan before pushing or opening a pull request.
