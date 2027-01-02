// Makes the four small layers the portrait's blocks are drawn from: each large
// layer in tools/blocks/layers/, averaged down to one pixel per cell of the grid
// in js/blocks-grid.js. Also writes layers/cover.json, the cells that the person
// or the armour covers, so the tests need no browser to decode a picture.
//
//   node tools/blocks/sample.mjs
//
// It needs Google Chrome installed, whose canvas reads the large layers.
// Files under /img are cached for a week, so once a layer has shipped, a changed
// one needs a new name in LAYER_FILES.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { constants, crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { GRID, LAYER_FILES } from '../../js/blocks-grid.js';

const COVERED = 0.3; // the mean alpha above which a cell is covered

const layers = new URL('./layers/', import.meta.url);
const root = new URL('../../', import.meta.url);
const source = (name) => `data:image/png;base64,${readFileSync(new URL(name, layers)).toString('base64')}`;

// Runs in the page. Colour is weighted by alpha, so the cut-out's edge does not
// darken; depth is averaged over the pixels that have one, as 0 means none.
async function average({ color, depth, cols, rows }) {
  const read = async (src) => {
    const image = Object.assign(new Image(), { src });
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  };

  const { data: c, width, height } = await read(color);
  const { data: d } = await read(depth);
  const sums = Array.from({ length: cols * rows }, () => ({ pixels: 0, alpha: 0, rgb: [0, 0, 0], deep: 0, depth: 0 }));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * 4;
      // Each pixel counts in the one cell its middle falls in.
      const sum = sums[Math.floor((y + 0.5) * rows / height) * cols + Math.floor((x + 0.5) * cols / width)];
      sum.pixels += 1;
      sum.alpha += c[p + 3];
      for (let n = 0; n < 3; n += 1) sum.rgb[n] += c[p + n] * c[p + 3];
      if (d[p]) { sum.deep += 1; sum.depth += d[p]; }
    }
  }
  return {
    color: sums.flatMap((sum) => (sum.alpha
      ? [...sum.rgb.map((total) => Math.round(total / sum.alpha)), Math.round(sum.alpha / sum.pixels)]
      : [0, 0, 0, 0])),
    depth: sums.map((sum) => (sum.deep ? Math.round(sum.depth / sum.deep) : 0)),
  };
}

// The five ways a PNG row can be written: each byte less a guess made from the
// bytes to its left, above it, and above and to the left.
const GUESSES = [
  () => 0,
  (left) => left,
  (left, up) => up,
  (left, up) => (left + up) >> 1,
  (left, up, corner) => {
    const [l, u, c] = [left, up, corner].map((value) => Math.abs(left + up - corner - value));
    if (l <= u && l <= c) return left;
    return u <= c ? up : corner;
  },
];

// A PNG of the grid, grey (one channel) or RGBA (four). Chrome's own encoder
// favours speed and writes no grey: its four files weighed 206 KB, and the page
// is allowed 150. Here each row takes the guess that leaves the smallest numbers.
function png(pixels, channels) {
  const stride = GRID.cols * channels;
  const rows = Array.from({ length: GRID.rows }, (_, j) => {
    const written = GUESSES.map((guess, kind) => {
      const row = Buffer.alloc(stride + 1);
      row[0] = kind;
      let cost = 0;
      for (let x = 0; x < stride; x += 1) {
        const at = j * stride + x;
        const left = x >= channels ? pixels[at - channels] : 0;
        const up = j ? pixels[at - stride] : 0;
        const corner = x >= channels && j ? pixels[at - stride - channels] : 0;
        const rest = (pixels[at] - guess(left, up, corner)) & 255;
        row[x + 1] = rest;
        cost += Math.min(rest, 256 - rest);
      }
      return { row, cost };
    });
    return written.reduce((best, next) => (next.cost < best.cost ? next : best)).row;
  });

  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const [length, check] = [data.length, crc32(body)].map((value) => {
      const bytes = Buffer.alloc(4);
      bytes.writeUInt32BE(value);
      return bytes;
    });
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(GRID.cols, 0);
  header.writeUInt32BE(GRID.rows, 4);
  header[8] = 8; // bits a channel
  header[9] = channels === 1 ? 0 : 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9, memLevel: 9, strategy: constants.Z_FILTERED })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const browser = await chromium.launch({ channel: 'chrome' });
let person;
let suit;
try {
  const page = await browser.newPage();
  const sample = (name) => page.evaluate(average, {
    color: source(`${name}-color.png`), depth: source(`${name}-depth.png`), cols: GRID.cols, rows: GRID.rows,
  });
  person = await sample('person');
  suit = await sample('suit');
} finally {
  await browser.close();
}

// A cell that a layer does not cover is left empty in it: the page draws nothing
// there, and the faint fringe around the cut-out would only add weight.
const covers = ({ color }, k) => color[k * 4 + 3] / 255 > COVERED;
for (const layer of [person, suit]) {
  for (let k = 0; k < GRID.cols * GRID.rows; k += 1) if (!covers(layer, k)) layer.color.fill(0, k * 4, k * 4 + 4);
}

const save = (file, bytes) => {
  writeFileSync(new URL(file, root), bytes);
  console.log(`${file}: ${(bytes.length / 1024).toFixed(1)} KB`);
};
mkdirSync(new URL('img/blocks/', root), { recursive: true });
save(LAYER_FILES.person, png(person.color, 4));
save(LAYER_FILES.personDepth, png(person.depth, 1));
save(LAYER_FILES.suit, png(suit.color, 4));
save(LAYER_FILES.suitDepth, png(suit.depth, 1));

// The covered cells of each row, as runs [from, to).
const runs = Array.from({ length: GRID.rows }, (_, j) => {
  const row = [];
  for (let i = 0; i < GRID.cols; i += 1) {
    const k = j * GRID.cols + i;
    if (!covers(person, k) && !covers(suit, k)) continue;
    if (row.at(-1)?.[1] === i) row.at(-1)[1] = i + 1;
    else row.push([i, i + 1]);
  }
  return row;
});
writeFileSync(new URL('cover.json', layers), `${JSON.stringify({ cols: GRID.cols, rows: GRID.rows, runs })}\n`);
