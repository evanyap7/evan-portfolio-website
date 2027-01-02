// The portrait's blocks (js/blocks-grid.js): which cells make a block and how
// large it is, the blue of each brightness, how far the armour reaches, the four
// small layers the page loads, and the four still pictures of the result.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { GRID, LAYER_FILES, ring, buildCells, tone, armour } from '../js/blocks-grid.js';

// The cells the person or the armour covers. tools/blocks/sample.mjs writes them
// beside the layers, as runs [from, to) in each row, so no browser is needed here.
const { runs } = JSON.parse(readFileSync('tools/blocks/layers/cover.json', 'utf8'));
const cover = new Uint8Array(GRID.cols * GRID.rows);
runs.forEach((row, j) => row.forEach(([from, to]) => cover.fill(1, j * GRID.cols + from, j * GRID.cols + to)));

const centre = (c) => ring(c.i + c.m / 2, c.j + c.m / 2);

// Width and height are the first two numbers of a PNG's header.
const pngSize = (file) => {
  const header = readFileSync(file);
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
};

// A WebP says its size in its first chunk, in one of three ways: VP8X is a picture
// with extras such as alpha, 'VP8 ' a plain lossy one and VP8L a lossless one.
const webpSize = (file) => {
  const bytes = readFileSync(file);
  const kind = bytes.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  assert.equal(kind, 'VP8L', `${file} is not a WebP`);
  const bits = bytes.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
};

test('no cell belongs to two blocks, and nearly every covered cell belongs to one', () => {
  const owned = new Uint8Array(GRID.cols * GRID.rows);
  for (const { i, j, m } of buildCells(cover)) for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) owned[(j + b) * GRID.cols + i + a] += 1;
  assert.equal(Math.max(...owned), 1);
  const covered = cover.reduce((n, c) => n + c, 0);
  const kept = cover.reduce((n, c, k) => n + (c && owned[k] ? 1 : 0), 0);
  assert.ok(kept / covered >= 0.95, `${kept} of ${covered}`);
});

test('blocks are fine on the face, coarser around it and coarsest at the edges', () => {
  const cells = buildCells(cover);
  assert.ok(cells.filter((c) => centre(c) < 0.8).every((c) => c.m === 1));
  assert.ok(cells.filter((c) => centre(c) > 1.2 && centre(c) < 1.6).every((c) => c.m === 2));
  assert.ok(cells.filter((c) => centre(c) > 2.3).every((c) => c.m === 4));
});

test('about ten thousand blocks', () => {
  const n = buildCells(cover).length;
  assert.ok(n >= 9000 && n <= 12000, String(n));
});

test('a larger unit gives larger blocks and far fewer of them', () => {
  const cells = buildCells(cover, GRID, 3);
  assert.ok(cells.every((c) => [3, 6, 12].includes(c.m)));
  assert.ok(cells.length < 2000, String(cells.length));
});

test('the blue ramp runs from deep navy to pale cyan without going back', () => {
  assert.deepEqual(tone(0).map(Math.round), [5, 14, 31]);
  assert.deepEqual(tone(1).map(Math.round), [226, 249, 253]);
  const lum = (t) => tone(t).reduce((s, c, k) => s + c * [0.2126, 0.7152, 0.0722][k], 0);
  for (let t = 0.05; t <= 1; t += 0.05) assert.ok(lum(t) >= lum(t - 0.05));
});

test('armour is whole at the pointer and gone a radius and a half away', () => {
  assert.equal(armour(0, 100), 1);
  assert.equal(armour(150, 100), 0);
  assert.ok(armour(90, 100) > 0 && armour(90, 100) < 1);
});

test('the shipped layers are 280 by 254 and weigh under 150 KB together', () => {
  const sizes = Object.values(LAYER_FILES).map((f) => ({ ...pngSize(f), bytes: statSync(f).size }));
  assert.ok(sizes.every((s) => s.width === 280 && s.height === 254));
  assert.ok(sizes.reduce((sum, s) => sum + s.bytes, 0) <= 150 * 1024);
});

test('the stills exist, keep their shape and stay within budget', () => {
  const want = [['img/evan-blocks-v1-1100.webp', 1100, 1250, 120], ['img/evan-blocks-v1-2200.webp', 2200, 2500, 350],
    ['img/evan-blocks-suit-v1-1540.webp', 1540, 1400, 150], ['img/evan-blocks-suit-v1-3080.webp', 3080, 2800, 450]];
  for (const [file, width, height, kb] of want) {
    assert.deepEqual(webpSize(file), { width, height }, file);
    assert.ok(statSync(file).size <= kb * 1024, `${file} is over ${kb} KB`);
  }
});
