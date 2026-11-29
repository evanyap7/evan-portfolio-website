import test from 'node:test';
import assert from 'node:assert/strict';
import { pickSuit, contrastRatio, MODELS, paintName, hueGap, MIN_HUE_GAP } from './suit.js';

const ctx = (name) => ({ name });
const hex = /^#[0-9a-f]{6}$/;

test('pickSuit is deterministic for a repo name', () => {
  assert.deepEqual(pickSuit(ctx('alpha'), []), pickSuit(ctx('alpha'), []));
});

test('pickSuit never returns a neighbour model', () => {
  for (let i = 0; i < 60; i++) {
    const n = [MODELS[i % 4], MODELS[(i + 1) % 4]];
    const s = pickSuit(ctx(`repo-${i}`), n);
    assert.ok(!n.includes(s.model), `${s.model} in ${n}`);
  }
});

test('pickSuit falls back to any model when every model is a neighbour', () => {
  assert.ok(MODELS.includes(pickSuit(ctx('x'), [...MODELS]).model));
});

test('base and accent contrast is at least 3, colours are hex', () => {
  for (let i = 0; i < 200; i++) {
    const s = pickSuit(ctx(`repo-${i}`), []);
    assert.ok(contrastRatio(s.paint.base, s.paint.accent) >= 3, s.colours.join());
    assert.equal(s.colours.length, 2);
    for (const c of s.colours) assert.match(c, hex);
    assert.equal(s.colours[0], '#' + s.paint.base.toString(16).padStart(6, '0'));
    assert.equal(s.colours[1], '#' + s.paint.accent.toString(16).padStart(6, '0'));
    assert.ok(Number.isInteger(s.hue) && s.hue >= 0 && s.hue < 360);
    assert.equal(typeof s.paintName, 'string');
    assert.ok(s.paintName.length > 0);
    assert.equal(typeof s.paint.metal, 'number');
    assert.equal(typeof s.paint.rough, 'number');
  }
});

// ---------------------------------------------------------------- existing Marks and names (T6)

// The site's suits when Valley was drafted (js/hall.js), as [model, hue].
const SITE = [['mark-1', 32], ['mark-7', 4], ['mark-7-lite', 152], ['mark-50', 356], ['mark-7-lite', 268], ['mark-50', 44], ['mark-7-lite', 314], ['mark-7', 218]]
  .map(([model, hue]) => ({ model, hue }));
const names = Array.from({ length: 400 }, (_, i) => `repo-${i}`);

test('with no existing Marks the pick is unchanged', () => {
  for (const name of names.slice(0, 50)) assert.deepEqual(pickSuit({ name }, ['mark-7'], []), pickSuit({ name }, ['mark-7']));
});

test('a pick never shares a model with an existing Mark within 15 degrees of its hue', () => {
  for (const name of names) {
    const s = pickSuit({ name }, [], SITE);
    for (const m of SITE) {
      assert.ok(!(m.model === s.model && hueGap(m.hue, s.hue) < MIN_HUE_GAP), `${name}: ${s.model} at ${s.hue} is next to ${m.model} at ${m.hue}`);
    }
  }
});

test('a pick prefers a hue no existing Mark is near', () => {
  // Gaps of 30 degrees or more are still open on the site, so every pick lands in one.
  for (const name of names) {
    const { hue } = pickSuit({ name }, [], SITE);
    assert.ok(SITE.every((m) => hueGap(m.hue, hue) >= 30), `${name}: hue ${hue}`);
  }
  // With every hue taken, it takes the emptiest one rather than failing.
  const crowded = Array.from({ length: 36 }, (_, i) => ({ model: 'mark-1', hue: i * 10 }));
  const s = pickSuit({ name: 'x' }, [], crowded);
  assert.equal(hueGap(s.hue, Math.round(s.hue / 10) * 10), 5);
  assert.notEqual(s.model, 'mark-1');
});

test('hueGap goes the short way round', () => {
  assert.equal(hueGap(350, 10), 20);
  assert.equal(hueGap(10, 350), 20);
  assert.equal(hueGap(0, 180), 180);
});

test('paint names follow real hue ranges', () => {
  assert.equal(paintName(44, 70), 'Gold');
  assert.equal(paintName(58, 70), 'Yellow'); // Valley's accent, once named "gold"
  assert.equal(paintName(30, 70), 'Orange');
  assert.equal(paintName(16, 28), 'Rust'); // Valley's base #6f3520
  assert.equal(paintName(32, 28), 'Brown');
  assert.equal(paintName(44, 28), 'Bronze');
  assert.equal(paintName(58, 28), 'Olive');
  assert.equal(paintName(74, 28), 'Olive');
  assert.equal(paintName(74, 70), 'Lime');
  assert.equal(paintName(220, 28), 'Blue');
  assert.equal(paintName(355, 28), 'Red');
  for (let h = 0; h < 360; h++) {
    if (paintName(h, 70) === 'Gold') assert.ok(h >= 38 && h < 48, `gold at ${h}`);
  }
});

test('white text on any base has contrast of at least 4.5', () => {
  for (const s of names.flatMap((name) => [pickSuit({ name }), pickSuit({ name }, [], SITE)])) {
    assert.ok(contrastRatio(s.paint.base, 0xffffff) >= 4.5, `${s.colours[0]} at ${s.hue}`);
  }
});
