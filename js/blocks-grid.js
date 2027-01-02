// The portrait as a grid of blocks: where each block sits and how large it is,
// the blue that a brightness becomes, and how far the armour reaches from the
// pointer.
//
// Everything here is plain numbers, with no page access and no three.js, so the
// same code runs in the browser, in the sampler that makes the layers
// (tools/blocks/sample.mjs) and under node's test runner
// (tests/blocks-grid.test.js).

// The grid and what sits on it, all in cells: the head's box, and the person
// picture's box inside the larger armour picture.
export const GRID = {
  cols: 280,
  rows: 254,
  head: { x: 101, y: 29, w: 66, h: 93 },
  person: { x: 30, y: 27, w: 200, h: 227 },
};

// The coverage above which a layer counts as being there: a cell when the layers
// are made, a block when they are drawn.
export const CUT = 0.3;

// The dark tiles behind the gaps: the Dark look's ground, hsl(205 45% 2.6%) in
// css/base.css. They keep it in every look, so one set of stills serves all three
// and a still does not change when the live scene takes over. It is written as hex
// because three.js's Color reads that hsl as white.
export const TILE = '#04070a';

// One pixel per cell. The colour layers carry coverage in their alpha: a cell is
// covered where it is above CUT. The depth layers are grey: white is near, and
// 0 is outside the figure.
export const LAYER_FILES = {
  person: 'img/blocks/person-v1.png',
  personDepth: 'img/blocks/person-depth-v1.png',
  suit: 'img/blocks/suit-v1.png',
  suitDepth: 'img/blocks/suit-depth-v1.png',
};

const MIDDLE = 1.9; // inside this ring the largest squares split into four
const FINE = 1;     // and inside this one they split again
const KEEP = 0.3;   // a block needs more than this share of its cells covered

// How far a cell position is from the middle of the head, measured so that ring 1
// is an ellipse a little larger than the head's box is wide and tall.
export function ring(i, j, grid = GRID) {
  const { x, y, w, h } = grid.head;
  return Math.hypot((i - x - w / 2) / (0.62 * w), (j - y - h / 2) / (0.6 * h));
}

// The blocks, in three sizes: `unit` cells a side on the face, twice that around
// it and four times that at the edges. `cover` holds a 1 for each cell that the
// person or the armour covers, row by row. A largest square that would cross the
// right or bottom edge is left out, so no block reaches outside the grid.
export function buildCells(cover, grid = GRID, unit = 1) {
  const cells = [];
  const largest = 4 * unit;

  const share = (i, j, m) => {
    let covered = 0;
    for (let b = 0; b < m; b += 1) for (let a = 0; a < m; a += 1) covered += cover[(j + b) * grid.cols + i + a];
    return covered / (m * m);
  };

  const place = (i, j, m) => {
    if (m > unit && ring(i + m / 2, j + m / 2, grid) < (m === largest ? MIDDLE : FINE)) {
      const half = m / 2;
      place(i, j, half);
      place(i + half, j, half);
      place(i, j + half, half);
      place(i + half, j + half, half);
    } else if (share(i, j, m) > KEEP) {
      cells.push({ i, j, m });
    }
  };

  for (let j = 0; j + largest <= grid.rows; j += largest) {
    for (let i = 0; i + largest <= grid.cols; i += largest) place(i, j, largest);
  }
  return cells;
}

// The hologram's blues, from dark to light: brightness, then hue, saturation and
// lightness as CSS writes them.
const TONES = [
  [0, 218, 72, 7],
  [0.25, 212, 82, 20],
  [0.55, 205, 88, 45],
  [0.8, 198, 92, 71],
  [1, 190, 90, 94],
];

// The blue of a brightness from 0 to 1, as sRGB from 0 to 255.
export function tone(lum) {
  const t = Math.min(1, Math.max(0, lum));
  const k = Math.max(1, TONES.findIndex(([at]) => t <= at));
  const [from, to] = [TONES[k - 1], TONES[k]];
  const along = (t - from[0]) / (to[0] - from[0]);
  const [hue, saturation, lightness] = [1, 2, 3].map((n) => from[n] + (to[n] - from[n]) * along);
  // HSL to RGB, by the formula in the CSS Color specification.
  const light = lightness / 100;
  const swing = (saturation / 100) * Math.min(light, 1 - light);
  return [0, 8, 4].map((n) => {
    const turn = (n + hue / 30) % 12;
    return 255 * (light - swing * Math.max(-1, Math.min(turn - 3, 9 - turn, 1)));
  });
}

// How much armour shows at a distance from the pointer: whole out to 0.62 of the
// radius, then a soft edge, and none from 1.5 radii on.
export function armour(distance, radius) {
  const t = Math.min(1, Math.max(0, (distance / radius - 0.62) / (1.5 - 0.62)));
  return 1 - t * t * (3 - 2 * t);
}
