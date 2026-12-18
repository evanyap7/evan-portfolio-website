# Beat the market: design (approved by Evan, 2026-12-17, then made optional at Evan's request)

## Intent
Visitors to evanyap.com can play with the decorations (the suit, the guitar, the snow) but not with the work.
This game lets them feel the main lesson of the Trading System in under a minute: try enough settings and
something will look brilliant by luck. It is aimed at quant recruiters first, and AI and software teams second.

## Goals
- It is optional. Nobody meets the game unless they press a button, and the page reads the same without it.
- Once it is open, a visitor can reach the reveal in two actions: move a slider, press the button.
- Someone with no finance background understands the point. A quant interviewer finds nothing wrong with the maths.
- It leads into the case study.

## Non-goals
- Real market data, accounts, a server, saved scores, a leaderboard, sharing images or analytics.
- Changes to the case study page, the 3D stage or the stage's own demo.

## Anti-goals (failure even if it works)
- Passing off simulated prices as real ones.
- A flattering market picked by hand. Choosing one would be the mistake the game is about.
- Any wording that says the game proves trend following, or trading in general, does not work.
- A slower or janky home page.

## What the visitor sees
The game opens in a window of its own, over the page, from a "Play the game" button. There are two:
- in the hero, on screens wide enough to have room (1024px and up), as a quiet extra beside the main actions;
- under the bar chart in the Trading System's sheet, at every size, with one line saying what it is.

The bar chart stays where it is. Closing the window goes back to the same place on the page.

```
 Can you beat this market?
 A quick game about luck. No finance knowledge needed.
 Move the sliders to find a trading rule that makes money
 on these simulated prices. Then lock it in.

 [ chart: your strategy, and just holding ]

 Look back  60 days        Hold for  21 days
 -----o---------           -------o-------

 Best Sharpe ratio  0.68       Attempts  10
 Beats-luck score   0.55       needs about 0.95

 [ Lock in my best ]
```

After the button, the reveal replaces the search: the intro, the sliders, the figures and the notes under them
go, and the window goes back to its top.

```
 Can you beat this market?

 These prices were random. There was nothing to find.

 [ chart: the 3 years, then 100 possible next years fanning out ]

 Your best setting had a Sharpe ratio of 0.68 and a beats-luck
 score of 0.55 after 10 attempts. Over 100 possible next years it
 averaged 0.01, and lost money in 51 of them.

 I checked my own signals for luck too. After 36 tries, my best
 scored 0.65. It needed about 0.95.

 [ Read the case study -> ]   Try another market

 > How this works
```

The numbers above are examples. The game works out every visitor figure live; only 36, 0.65 and 0.95 are fixed.

## Rules of the game
1. **The market.** Daily returns are independent random draws from a bell curve: zero average, 1% daily
   volatility. There are 252 trading days in a year, 756 scored days, and 250 earlier days that only feed the look-back.
   The first decision is made at the close of the last of those, and earns from the first scored day.
2. **The rule.** At a close, compare the price with the one L days earlier: higher means long, lower means short
   (a tie means long). Hold that position for H days, then decide again. The position earns from the next day on,
   so it never sees the future. There are no trading costs.
3. **The sliders.** Look back: 5, 10, 20, 40, 60, 90, 120, 180, 250 days. Hold for: 1, 5, 10, 21, 42, 63 days.
   That makes 54 settings. The game opens on 60 and 21.
4. **Attempts.** Every different setting whose result is shown counts once, including the opening one and any
   passed while dragging. Going back to one is free.
5. **The chart and figures.** The chart follows the current setting, as cumulative return. "Best Sharpe ratio" is
   the highest found so far, annualised with 252 days. When the current setting is not the best, the best one's
   days are named beside the figure.
6. **Beats-luck score.** The deflated Sharpe ratio of the best setting, from 0 to 1, with the variance of
   the trials set to 1 / 756 and N = attempts to the power 0.6. The power allows for overlap: neighbouring settings
   are nearly the same bet, so 10 attempts count as about 4 separate tries, and all 54 as about 11. It was fitted by
   simulation so that a typical lucky result scores about 0.5 however many settings are tried. It is a port of `deflated_sharpe` in the trading repo's `quant/stats.py`.
7. **Locking in.** The button is always available and uses the best setting found, not the one on screen. The
   sliders then stop changing anything until a new market starts. It comes straight after the figures, before the
   notes on what they mean, so the whole button is in view as the window opens on a laptop's screen (1024x768,
   1280x720, 1366x768, 1440x800, 1536x864, and 1280x650 too). The pass line comes after the button, so appearing
   never moves it.
8. **The reveal.** Continue the same market 100 times for 252 days each and run the locked setting on every one,
   starting with a fresh decision. Show all 100 faintly and the middle path strongly. Report the average Sharpe
   ratio and how many lost money (a final return below zero). The reveal replaces the search: what stays, in order,
   is the title, the verdict, the chart with its futures, the words (which give the best Sharpe ratio, its
   beats-luck score and the attempts, since the figures go), the two buttons, How this works and the market's
   link.
9. **Another market.** Offered only after the reveal, so nobody can shop for a lucky market mid-game. It draws a
   new market and starts attempts again at 1, with a line saying so. The search comes back, with the window at its
   top and focus on the first slider.
10. **Which market.** A new random one on each page load. An address with a market's number (`/?seed=8231`) opens
    that market and the same 100 futures. An invalid number is ignored. The game showed the number as a link,
    "Link to market 8231", until Evan had it removed on 2026-12-18.

## Why these settings
Measured over 3,000 simulated markets, trying settings in random order:

| Attempts | Counted as | Typical best Sharpe | Typical beats-luck score | Passes 0.95 by luck |
|---|---|---|---|---|
| 1 | 1 | 0 | 0.50 | about 5% |
| 5 | 2.6 | 0.51 | 0.55 | 3.5% |
| 10 | 4.0 | 0.67 | 0.55 | 2.6% |
| all 54 | 11 | 0.95 | 0.51 | 1.0% |

The best result keeps climbing while the score stays near a coin flip. That is the whole lesson: better-looking,
but no more convincing. Moving one notch at a time gives typical scores of 0.48 to 0.51. In the next year the best
of all 54 settings has a typical Sharpe ratio of about 0 and loses money slightly more than half the time (about 53 in 100,
because returns compound).

- **Why not count every attempt in full:** the first draft did, and the score fell to 0.26. Review showed that
  fall came mostly from counting overlapping settings as separate tries, which a quant interviewer could spot.
- **Zero average return:** with an upward drift, simply being long earns a real return, and "nothing to find"
  would be false.
- **Three years:** long enough to look serious, short enough that luck can look impressive.
- **100 futures, not one:** with one, about 1 visitor in 10 would see a Sharpe of about 1.3 or more and think it worked.

## Copy
Plain words and no em dashes. The lines in the two sketches are the proposed copy, plus:

- **The rule:** "The rule: if the price rose over the look-back, bet on a rise. If it fell, bet on a fall. Keep
  that bet for the hold, then decide again."
- **Under the score:** "How sure we can be that this beats the best that luck alone would usually show after this
  many attempts. It is not the chance your strategy works."
- **If the score reaches 0.95:** "That passes the bar, and it can still be luck. On a first try, about 1 random
  market in 20 does." After locking in, the reveal works as normal.
- **How this works** (closed by default) says:
  - the score is the deflated Sharpe ratio (Bailey and Lopez de Prado);
  - neighbouring settings are nearly the same bet, so attempts are counted as fewer separate tries (10 as about 4),
    a figure set by simulation;
  - Evan's 0.65 is a related test, not the same one. It was trend following on 25 ETFs, scored on data the settings
    had not seen and counted as 36 full trials, with the spread taken from the 6 trend variants in that run;
  - this is one simulated market with no costs or crashes. Each day's move was drawn on its own, with no link to
    the days before and no drift. It shows how searching finds luck. It does not show that trend following fails.

## Constraints
- Plain ES modules and CSS, no new library and no three.js. Works at 320px wide, with no sideways scroll.
- **Loading:** the game itself (its maths and interface) is fetched only when a button is pressed or a replay link
  is opened; only the small script for the buttons and the stylesheet load with the page. If it cannot load, the
  button goes to the case study, where the bar chart is.
- **The window:** a native `<dialog>`. It closes with its button, Escape, a press outside it or Back (any change
  of the address's #, which moves the page behind it), and focus returns to the button that opened it. The page behind does not scroll. Closing and opening again keeps the attempts.
- **Height:** the window scrolls inside itself when it does not fit, so nothing is ever cut off.
- **A replay link** (`/?seed=8231`) opens the game on that market. No other address opens it.
- **Colours:** the paper sheet's own tokens, so Dark, Light and Christmas all work without a theme event. SVG, not
  canvas. Avoid `--signal`, which is not set for paper. The two lines must differ by more than colour.
- **Pause motion:** when on, the reveal appears finished. Nothing in the game moves by itself otherwise.
- **Access:** native range inputs with spoken values ("60 days"), 44px targets, visible focus, a text description of
  the chart, and results announced when a slider settles and not at every step. Its heading is an h4.
- **Names the test suite forbids:** `.ticks`, `.chip`, `.mark`, `.wave`, `.sheet` and others in its `removed` check.

## Checks
- The maths against the Python versions, to 6 decimals, with these reference values. For
  `r = [0.012, -0.004, 0.007, -0.011, 0.003, 0.009, -0.002, 0.005, -0.006, 0.010, 0.001, -0.003]`:
  - annualised Sharpe 3.899602; probabilistic Sharpe against 0, 0.785734
  - deflated Sharpe with variance 1/12: N=1 0.785734, N=2 0.621014, N=5 0.375302, N=10 0.250395, N=30 0.127705
  - expected best of 54 at variance 1/756, 0.083855; of 36, 0.078105
  - all-zero returns give a Sharpe of 0. A constant series must also give 0, where Python returns a huge number
    from rounding; this difference is deliberate.
- No peeking: changing future prices never changes an earlier position.
- The same seed gives the same market, results and futures.
- Over many seeds, the figures stay close to the table above.
- In the browser suite: attempts count once per setting, the reveal, another market, keyboard use, state kept after
  closing and opening again, the case study fallback, all three looks, every size, and Pause motion.
- `npm run check`, then `npm run check:browser`, plus the CI browser run described in `CLAUDE.md`.

## Approaches considered
- **A. Evan's real results:** flip through the settings Evan tested. All real, but closer to a report than a game.
- **B. A random market (picked by Evan, 2026-12-17):** the strongest surprise, and it needs no data or server.
- **C. Both:** the most complete, and much more work. A can still be added to the case study later.

## Decided by Evan
Quant firms first, then AI and software teams. The random market game. A Fable 5.2 orchestrator with Opus 5.5
subagents for the work. The game is optional and opens from a button, because not every recruiter is a quant and
some would not know what they were looking at.

## Proposed by Claude, approved with the design
- The prices are called "simulated" from the start. The surprise is that they hold no pattern, not that they are fake.
- Overlapping settings count as fewer tries, so the score holds near 0.5 and does not fall.
- The reveal shows 100 possible next years in place of one.
- The score is called "Beats-luck score" and runs from 0 to 1, to match the 0.65 and 0.95 already on the site.
- The buttons are on the home page only.
- After Evan asked for a button: the window, the two places for the button, and the plain intro.

## Left to the builder
File names and structure, the random number generator, slider and chart styling, chart scaling, the reveal's
animation and the exact layout at each size, within the constraints above. The README needs a line on the game.
