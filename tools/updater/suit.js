import { createHash } from 'node:crypto';

export const MODELS = ['mark-1', 'mark-7', 'mark-7-lite', 'mark-50'];

/** @typedef {{ model: 'mark-1'|'mark-7'|'mark-7-lite'|'mark-50', paint: { base: number, accent: number, metal: number, rough: number },
 *   paintName: string, colours: [string,string], hue: number }} SuitSpec */

const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminance(rgb) {
  return 0.2126 * lin((rgb >> 16) & 255) + 0.7152 * lin((rgb >> 8) & 255) + 0.0722 * lin(rgb & 255);
}

/** WCAG contrast ratio between two 0xRRGGBB colours. */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hslToRgb(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x) => Math.round(x * 255);
  return (to(f(0)) << 16) | (to(f(8)) << 8) | to(f(4));
}

const hex6 = (n) => '#' + n.toString(16).padStart(6, '0');

// Hue ranges in degrees, each [upper bound, name]. "Gold" is only the narrow band a gold reads
// as (about 38 to 48); a yellow past it is "yellow", not gold.
const HUE_NAMES = [
  [12, 'Red'], [38, 'Orange'], [48, 'Gold'], [64, 'Yellow'], [90, 'Lime'], [160, 'Green'], [195, 'Teal'],
  [250, 'Blue'], [290, 'Purple'], [330, 'Magenta'], [345, 'Rose'], [360, 'Red'],
];

/**
 * The name a colour reads as, from its hue and lightness (0 to 100). A dark orange is rust or
 * brown, a dark gold bronze and a dark yellow or lime olive, since that is what they look like on screen.
 */
export function paintName(hue, lightness) {
  const h = ((hue % 360) + 360) % 360;
  const name = HUE_NAMES.find(([max]) => h < max)[1];
  if (lightness < 40) {
    if (name === 'Orange') return h < 25 ? 'Rust' : 'Brown';
    if (name === 'Gold') return 'Bronze';
    if (name === 'Yellow' || name === 'Lime') return 'Olive';
  }
  return name;
}

/** Degrees between two hues, the short way round the wheel (0 to 180). */
export const hueGap = (a, b) => {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return Math.min(d, 360 - d);
};

// A new Mark that shares a model with an existing one must sit at least this far from its hue.
export const MIN_HUE_GAP = 15;
// Hues are first sought this far from every existing Mark, so a new suit takes an unused hue.
const PREFERRED_HUE_GAP = 30;

/**
 * The hue nearest `start` (searching outwards, clockwise first) that is at least `gap` from every
 * hue in `taken`, or null.
 */
function nearestFree(start, taken, gap) {
  for (let d = 0; d <= 180; d++) {
    for (const h of d ? [(start + d) % 360, (start - d + 360) % 360] : [start]) {
      if (taken.every((t) => hueGap(h, t) >= gap)) return h;
    }
  }
  return null;
}

/** The hue farthest from every taken hue (ties go to the one nearest `start`). */
function emptiest(start, taken) {
  let best = start;
  let bestGap = -1;
  for (let d = 0; d <= 180; d++) {
    for (const h of d ? [(start + d) % 360, (start - d + 360) % 360] : [start]) {
      const g = Math.min(...taken.map((t) => hueGap(h, t)));
      if (g > bestGap) [best, bestGap] = [h, g];
    }
  }
  return best;
}

/** The base hue: the hash's own when it is unused, else the nearest unused one. */
function chooseHue(start, taken) {
  if (!taken.length) return start;
  return nearestFree(start, taken, PREFERRED_HUE_GAP) ?? nearestFree(start, taken, MIN_HUE_GAP) ?? emptiest(start, taken);
}

const FINISH = {
  'mark-1': { metal: 0.35, rough: 0.6 },
  'mark-7': { metal: 0.75, rough: 0.38 },
  'mark-7-lite': { metal: 0.6, rough: 0.45 },
  'mark-50': { metal: 0.7, rough: 0.35 },
};

/**
 * Deterministic suit from the repo name: hash -> hue -> base (dark) and accent
 * (light, lightened in fixed steps until contrast >= 3); model by hash among non-neighbours.
 * With `existing` Marks, the hue moves to the nearest one at least 30 degrees from all of them
 * (else 15, else the emptiest), and the model is never one an existing Mark within 15 degrees wears.
 * @param {{ name: string }} ctx
 * @param {string[]} neighbours adjacent suit model names to avoid
 * @param {{ model?: string, hue?: number }[]} [existing] every Mark already on the site
 * @returns {SuitSpec}
 */
export function pickSuit(ctx, neighbours = [], existing = []) {
  const h = createHash('sha256').update(String(ctx.name ?? '')).digest();
  const marks = existing.filter((m) => Number.isFinite(m?.hue));
  const hue = chooseHue(h.readUInt16BE(0) % 360, marks.map((m) => ((Math.round(m.hue) % 360) + 360) % 360));
  const base = hslToRgb(hue, 55, 28);
  const accentHue = (hue + 30 + (h[2] % 30)) % 360;
  let accent = 0;
  let accentL = 62;
  for (let l = 62; l <= 98; l += 4) {
    accent = hslToRgb(accentHue, 60, l);
    accentL = l;
    if (contrastRatio(base, accent) >= 3) break;
  }
  // A model an existing Mark near this hue already wears would read as the same suit.
  const near = new Set(marks.filter((m) => hueGap(m.hue, hue) < MIN_HUE_GAP).map((m) => m.model));
  const taken = new Set(neighbours);
  const tiers = [MODELS.filter((m) => !taken.has(m) && !near.has(m)), MODELS.filter((m) => !near.has(m)), MODELS.filter((m) => !taken.has(m)), MODELS];
  const choices = tiers.find((t) => t.length);
  const model = choices[h.readUInt32BE(4) % choices.length];
  return {
    model,
    paint: { base, accent, ...FINISH[model] },
    paintName: `${paintName(hue, 28)} and ${paintName(accentHue, accentL).toLowerCase()}`,
    colours: [hex6(base), hex6(accent)],
    hue,
  };
}
