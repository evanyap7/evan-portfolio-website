// The layer images read into blocks (js/blocks.js): each block's colour, depth and
// slope, for the person and for the armour. None of it changes once it is made.

import { CUT, GRID, LAYER_FILES, buildCells, tone } from './blocks-grid.js';

const { cols, rows, head } = GRID;
const RELIEF = 1.4 * head.w;      // how far the nearest point stands out from the furthest
const FORWARD = 0.05 * head.w;    // how far the armour stands in front of the person
export const PIVOT = { x: head.x + head.w / 2, y: head.y + head.h, z: 0.55 * RELIEF }; // the chin

// Local contrast: how much further each block's brightness moves from that of the
// blocks around it. This is what keeps the eyes and the teeth at this size.
const CONTRAST = 0.9;
// It is stronger across the eyes, which otherwise read as nearly closed. The band
// is in shares of the height of the head's box.
const EYES = { top: 0.38, bottom: 0.5, gain: 1.25 };
// The white collar shows in the head's box from this share of its height down.
const COLLAR = 0.92;

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;

// The layers' pixels, one per cell. Rejects when one does not load.
export async function readLayers() {
  const read = async ([name, file]) => {
    const image = Object.assign(new Image(), { src: new URL(`../${file}`, import.meta.url).href });
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: cols, height: rows });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return [name, context.getImageData(0, 0, cols, rows).data];
  };
  return Object.fromEntries(await Promise.all(Object.entries(LAYER_FILES).map(read)));
}

// A block's mean colour, depth and coverage in one layer, each from 0 to 1. Colour
// and depth are weighted by coverage, so the cut-out's edge does not darken.
function average(color, depth, { i, j, m }) {
  const sum = [0, 0, 0, 0];
  let weight = 0;
  for (let b = 0; b < m; b += 1) {
    for (let a = 0; a < m; a += 1) {
      const k = ((j + b) * cols + i + a) * 4;
      for (let n = 0; n < 3; n += 1) sum[n] += color[k + n] * color[k + 3];
      sum[3] += depth[k] * color[k + 3];
      weight += color[k + 3];
    }
  }
  const [r, g, b, deep] = sum.map((total) => (weight ? total / weight / 255 : 0));
  return { rgb: [r, g, b], deep, cover: weight / (m * m * 255) };
}

// The person's brightness in each block, from 0 to 1: local contrast first, then
// stretched over the range found on the head above the collar, so the white shirt
// does not flatten the face.
function brightness(cells, own, people) {
  const plain = people.map((block) => (block ? 0.2126 * block.rgb[0] + 0.7152 * block.rgb[1] + 0.0722 * block.rgb[2] : 0));
  const down = ({ j, m }) => (j + m / 2 - head.y) / head.h;
  const sharp = cells.map((cell, t) => {
    if (!people[t]) return 0;
    const around = [];
    for (let y = Math.max(0, cell.j - 2); y < Math.min(rows, cell.j + cell.m + 2); y += 1) {
      for (let x = Math.max(0, cell.i - 2); x < Math.min(cols, cell.i + cell.m + 2); x += 1) {
        const o = own[y * cols + x];
        if (o >= 0 && people[o]) around.push(plain[o]);
      }
    }
    const eyes = down(cell) > EYES.top && down(cell) < EYES.bottom;
    return Math.max(0, plain[t] + (plain[t] - mean(around)) * CONTRAST * (eyes ? EYES.gain : 1));
  });
  const onHead = sharp.filter((_, t) => {
    const across = (cells[t].i + cells[t].m / 2 - head.x) / head.w;
    return people[t] && across > 0 && across < 1 && down(cells[t]) > 0 && down(cells[t]) < COLLAR;
  }).sort((a, b) => a - b);
  const [low, high] = [0.01, 0.995].map((share) => onHead[Math.floor(onHead.length * share)]);
  return sharp.map((value) => clamp((value - low) / (high - low), 0, 1));
}

// The blocks and what the shader needs to know of each, which never changes.
export function makeRelief(layers, unit) {
  const covered = (k) => Math.max(layers.person[k * 4 + 3], layers.suit[k * 4 + 3]) / 255 > CUT;
  const cells = buildCells(Uint8Array.from({ length: cols * rows }, (_, k) => covered(k)), GRID, unit);
  const own = new Int32Array(cols * rows).fill(-1); // which block each cell is in
  cells.forEach(({ i, j, m }, t) => {
    for (let b = 0; b < m; b += 1) own.fill(t, (j + b) * cols + i, (j + b) * cols + i + m);
  });

  // What each layer has for each block, or null. Where the two only make up enough
  // between them, the block is the one that covers more of it.
  const people = [];
  const suits = [];
  for (const cell of cells) {
    const body = average(layers.person, layers.personDepth, cell);
    const suit = average(layers.suit, layers.suitDepth, cell);
    people.push(body.cover > CUT || (suit.cover <= CUT && body.cover >= suit.cover) ? body : null);
    suits.push(suit.cover > CUT || !people.at(-1) ? suit : null);
  }
  const bright = brightness(cells, own, people);

  const names = { aPerson: 4, aSuit: 4, aDepth: 4, aTilt: 4, aSeed: 1, aArmour: 1 };
  const data = Object.fromEntries(Object.entries(names).map(([name, size]) => [name, new Float32Array(cells.length * size)]));
  const fronts = [people, suits].map((blocks, which) => blocks.map((block) => (block ? block.deep * RELIEF + which * FORWARD - PIVOT.z : NaN)));

  // The fronts of the blocks that touch one side of a block, whatever their size.
  const beside = ({ i, j, m }, di, dj, front) => {
    const found = [];
    for (let s = 0; s < m; s += 1) {
      const x = di ? i + (di > 0 ? m : -1) : i + s;
      const y = dj ? j + (dj > 0 ? m : -1) : j + s;
      const o = x >= 0 && y >= 0 && x < cols && y < rows ? own[y * cols + x] : -1;
      if (o >= 0 && !Number.isNaN(front[o])) found.push(front[o]);
    }
    return found;
  };

  cells.forEach((cell, t) => {
    const { i, j, m } = cell;
    const k = j * cols + i;
    const rough = Math.sin(k * 78.233) * 0.25 * m; // no two neighbours are quite level
    [people[t], suits[t]].forEach((block, which) => {
      if (!block) return;
      const front = fronts[which];
      const sides = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([di, dj]) => beside(cell, di, dj, front));
      const [left, right, up, down] = sides.map((list) => (list.length ? mean(list) : front[t]));
      const color = which ? block.rgb : tone(bright[t]).map((value) => value / 255);
      data[which ? 'aSuit' : 'aPerson'].set([...color.map(linear), Math.sqrt(smooth(0, 0.9, block.cover))], t * 4);
      data.aTilt.set([clamp((left - right) / (2 * m), -1.3, 1.3), clamp((down - up) / (2 * m), -1.3, 1.3)], t * 4 + which * 2);
      // Each block reaches back past its lowest neighbour, so that a turned relief
      // has no holes between its steps.
      const back = Math.min(front[t] - Math.min(front[t], ...sides.flat()) + 1.4 * m, 0.6 * RELIEF);
      data.aDepth[t * 4 + which] = front[t] + rough;
      data.aDepth[t * 4 + 2 + which] = back;
    });
    // A block in one layer only has the same depth on both sides of its turn.
    if (!people[t] || !suits[t]) {
      const [from, to] = people[t] ? [0, 1] : [1, 0];
      data.aDepth[t * 4 + to] = data.aDepth[t * 4 + from];
      data.aDepth[t * 4 + 2 + to] = data.aDepth[t * 4 + 2 + from];
    }
    data.aSeed[t] = ((Math.sin(k * 12.9898) * 43758.5453) % 1) * 0.5 + 0.5;
  });
  return { cells, own, data };
}
