# Ink reveal for the hero suit: design

Date: 2026-12-24. Status: approved by Evan in conversation ("let's do what you recommended").

## Intent

The hero already hides a Mark 7 suit over the portrait and shows it through a circle that follows the pointer
(`js/helmet.js`, a CSS radial mask on `.hero__helmet`). Evan saw a creator's site (benkaluza.com, itself after
landonorris.com) where the cursor drags liquid ink and the second face shows wherever the ink is. He wants that
feel on his own hero: the suit bleeding through a liquid trail instead of a tidy lens.

## Goals

- The pointer leaves a liquid trail over the hero figure; the suit shows only where there is ink.
- Nothing shows at rest: the ink drains within about two and a half seconds of the pointer stopping or leaving.
- A tap on the portrait (touch) lays one blot that spreads and drains in about 2.5 s.
- The one automatic sweep after load becomes a stroke of ink.
- The current circle stays, untouched, as the fallback wherever the ink cannot run.
- A throwaway harness page to tune the feel before and after it is in the hero.

## Non-goals (later, separate work)

- The scroll beat (split down the face, the suit taking over, the dissolve into About).
- A depth map head turn, a code backdrop, a career timeline.
- Ink outside the suit's box (over the name, the pitch or the ground).

## Anti-goals

- The hero's text, links and layout must not move or lose legibility.
- The page must not get slower to open: nothing new is fetched before first paint, and no three.js in the hero.
- The CI runner draws WebGL in software. The ink must never starve the page there.

## Approaches considered

1. **Ink reveal only, in a canvas over the suit's box (chosen).** A small fluid simulation makes a mask; a canvas
   the size of the suit draws the suit picture through it. Keeps both existing pictures and the whole hero layout.
2. **Ink plus the scroll beat.** The full effect from the reel. Needs the hero pinned and its text moved out of the
   way; touches the deck and the scroll checks. Deferred until the ink has been felt on the real page.
3. **CSS only (several trailing circles, or an SVG goo filter).** No WebGL, but it reads as blobs following the
   pointer, not as liquid, and an SVG filter over a 2464px picture is slow. Rejected.

Raw WebGL2 was chosen over three.js: the simulation is a handful of full-screen passes, three.js is only fetched
from the CDN when Projects is near, and the hero should not depend on it.

## Design

### Parts

- `js/ink.js` (new): the engine. Raw WebGL2, no imports except `js/perf.js`. Knows nothing about the hero.
- `js/helmet.js` (changed): owns the pointer, the canvas element, the choice between ink and circle, the hint.
- `css/editions.css` (changed): the canvas's box and the `is-ink` state.
- `spike/ink.html` (new, throwaway): the engine on the two hero pictures with sliders for every parameter.
- `tests/checks.js`, `tests/ci.mjs` (changed): the hero checks for both modes, and a run with the ink blocked.

### Engine contract (`js/ink.js`)

```js
// Returns null when WebGL2 or a float colour buffer (EXT_color_buffer_half_float or EXT_color_buffer_float)
// is missing, or the context cannot be made. Never throws.
export function createInk({ canvas, image, onRest, onLost, params }) // -> ink | null
export const PARAMS // the default tuning, a plain object of numbers (see below)

ink.splat(u, v, du, dv, size = 1) // lay ink at (u, v); (du, dv) is the move since the last splat
ink.resize()                      // re-read the canvas's CSS size and set its backing store
ink.at(u, v)                      // -> 0..1, how far the ink uncovers (u, v) right now, as if the picture were solid
ink.stop()                        // clear the canvas, halt the loop (fires onRest if it was running)
ink.destroy()                     // free everything; the canvas is left cleared
ink.running                       // getter: true while the frame loop runs
ink.params                        // the live tuning object; changing a number takes effect next frame
```

- `(u, v)` are fractions of the canvas, origin at its top left, y down. Points outside 0..1 are allowed and are
  simply laid off-canvas (the flow may carry their edge in).
- `canvas` is an `HTMLCanvasElement` already in the page and sized by CSS. `image` is a loaded picture with
  alpha (`HTMLImageElement`, decoded); it is uploaded once, premultiplied, and stretched to fill the canvas.
- The canvas shows the picture where there is ink and is fully transparent elsewhere (premultiplied alpha).
- `splat` with `du = dv = 0` lays a round blot; otherwise an ellipse long along the motion. `size` scales it
  (the tap uses a larger one). A call to `splat` starts the loop if it is stopped.
- The simulation steps in 60ths of a second (accumulated from real time, at most 4 steps a frame), so a 120 Hz
  screen and a 60 Hz one look the same.
- **Rest:** ink fades by a fixed share each step, so the strongest ink is known without reading pixels. When it
  has fallen under the visible cut everywhere, the engine clears the canvas, stops its loop and calls `onRest()`.
  At rest there is no `requestAnimationFrame` and no GPU work at all.
- `at(u, v)` draws the current frame and reads one pixel, in the same call. It reports the ink, not the picture:
  the picture is clear beside the helmet and the shoulders, so its own alpha there is always 0. It is for the checks and the
  harness; it works whether the loop runs or not (0 at rest).
- `webglcontextlost`: the engine stops and calls `onLost()` once. It does not try to restore.
- Quality ladder through `js/perf.js` (`startingLevel`, `createGovernor`), best first:
  `{ ratio: 2, sim: 128, dye: 256, iterations: 8 }`, `{ ratio: 1.5, sim: 128, dye: 256, iterations: 8 }`,
  `{ ratio: 1, sim: 96, dye: 192, iterations: 6 }`, `{ ratio: 0.75, sim: 64, dye: 128, iterations: 4 }`.
  `ratio` is capped by `devicePixelRatio`; the backing store is also capped at 1.6 million pixels.
  `sim` and `dye` are the grid's width in cells; its height follows the canvas's shape.

Method: stable fluids on a small grid (velocity advect, divergence, a few Jacobi pressure passes, gradient
subtract, then the ink advected by the velocity). Velocity adds up under the pointer; ink takes the max, so a
resting pointer cannot pile up a puddle. The mask is the ink cut hard (`smoothstep` around `cut`) with a little
grain, so the edge reads as liquid. A thin pale rim sits on the edge, only where the suit picture has alpha.

`PARAMS` starting values (all tunable in the harness; Evan sets the final ones by eye):
`radius: 0.11` (splat radius across the motion, share of canvas width; wide, so one pass over the face shows the mask from brow to chin), `stretch: 1.6` (how much longer along
the motion), `strength: 1.8` (ink laid per splat), `push: 6` (velocity per unit of pointer move),
`fade: 0.985` (share of ink kept per step), `drag: 0.97` (share of velocity kept per step), `curl: 22`
(vorticity confinement), `cut: 0.22`, `soft: 0.05`, `grain: 0.015`, `rim: 0.5`, `rimColour: [0.78, 0.93, 1]`,
`gap: 0.012` (longest move, in canvas widths, laid as one splat; longer moves are split so the trail has no holes).

### Hero contract (`js/helmet.js`, `css/editions.css`)

- The markup in `index.html` does not change. The canvas is made by the script:
  `<canvas class="hero__ink" aria-hidden="true">`, appended to `.hero__figure` after `.hero__helmet`.
- `.hero__ink` has the suit's box (`left: -15%; width: 140%; top: -12%; height: 112%`), `pointer-events: none`,
  and under 1024px the same foot fade the suit has (`linear-gradient(#000 90%, transparent)` as its mask).
- The engine is fetched with `import('./ink.js')` after the page has settled (an idle callback after load, not
  before first paint), and made once the suit picture has decoded. Until it is ready, and for good if it cannot
  be made or the fetch fails, the circle works exactly as today.
- Once ready the figure carries `is-ink`. In that state `.hero__helmet` is never visible (opacity 0) and the
  circle's custom properties are no longer written.
- `is-revealing` keeps its meaning in both modes: the suit is showing somewhere. In ink mode it is added on the
  first splat and removed by the engine's `onRest`.
- Mouse or pen: each `pointermove` over `.hero` lays ink at the pointer, with the move since the last event. The
  first event after entering has no move (a blot). `pointerleave` lays nothing more; the ink drains by itself.
- Touch: `pointerdown` on the figure lays one blot of `size` 2.4 at the finger. `pointermove` from touch is
  ignored, as today.
- The hint (once, 1.4 s after load, not when paused, scrolled or already moved): in ink mode the same path is
  laid as a stroke of ink. If the engine is not ready by then, the circle does it as today.
- Pause motion does not turn the ink off: it answers the visitor's own hand. It only stops the hint, as today.
- `onLost`: `is-ink` and `is-revealing` come off, the canvas is removed, the circle takes over.
- For the checks, the figure exposes `figure.inkAt = (clientX, clientY) => 0..1` while in ink mode (it maps the
  point into the canvas and calls `ink.at`), and deletes it when ink mode ends.
  It also exposes `figure.inkParams`, the engine's live tuning: the hero check lowers `fade` to 0.94 while it runs,
  so each drain takes about half a second, and puts it back. At the real speed the check took 14 s a page.
- A resize of the figure calls `ink.resize()`.

### What the checks hold

In ink mode (`is-ink` present):
- the canvas is in the figure, `aria-hidden`, over the suit's box (same rectangle as `.hero__helmet`, within 1px);
- `.hero__helmet` has opacity 0 at rest and while revealing;
- at rest: no `is-revealing`, and `inkAt` over the face is 0;
- a short stroke of mouse moves across the face, ending at the collar: `is-revealing` comes on, `inkAt` at the
  stroke's end is above 0.5, and `inkAt` at a far corner of the figure is 0;
- after `pointerleave`, `is-revealing` comes off by itself within 6 s (waiting on frames, not only on time);
- a touch `pointerdown` on the face: `is-revealing` on, then off by itself.

In circle mode (no `is-ink` after the engine had its chance): the checks that exist today, unchanged.

`tests/ci.mjs` gains two runs. With `**/js/ink.js` blocked: after a hover on the portrait the figure is
`is-revealing`, never `is-ink`, and the suit's mask is the radial gradient. And the ink at work: where the browser
has a float colour buffer the engine must start, lay ink under a real mouse and drain by itself. The checks in the
page accept the circle wherever the ink did not start, so this second run is what catches a broken engine.

## Constraints

- Plain ES modules, no build step, no new dependencies. Comments in the repo's plain style. No em dashes anywhere.
- `/img` is cached for a week: no existing picture is changed. No new pictures are needed.
- `npm run check` must pass. `npm run check:browser` and `CI=1 node tests/ci.mjs` must pass before this is done.
- Checks wait for frames (`drawn()` in `tests/checks.js`), not milliseconds, where the page acts on a frame.
- README: the hero's bullet ("A suit under the pointer") and the files table are brought up to date.

## Left to the builder

Shader details, the exact shape of the hint stroke, and how the harness lays out its sliders.
