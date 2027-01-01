// Draws img/art/deck-checks.svg for Mark III, the Deck Builder. Behind the
// name, a deck's slides laid out as a contact sheet: the master pages it
// copies in faint, the pages it draws fresh each time lit. LEFT, the
// storyline: numbered pages, each with its switch. RIGHT, the quality gate
// that reads every built deck, every check passing. FOOT, the
// finished file. Every word on it is made up.
//
//   node tools/art/deck.mjs [out.svg]
import { plate, text, card, rng } from './lib.mjs';

const C = {
  teal: '#1f9a96', hi: '#7fd8d2', lo: '#0c3d3d', card: '#062626',
  paper: '#e3dccb', ink: '#eef6f4', bad: '#e07a5f', ok: '#7fd8d2',
};
const out = [];
const add = (s) => out.push(s);
const rand = rng(31);

// The contact sheet: rows of 16:9 slides across the plate.
const SW = 236;
const SH = 133;
const GAP = 34;
const drawn = new Set([1, 9, 10, 11, 13, 14]);
let n = 0;
for (let row = 0; row < 9; row += 1) {
  const y = 40 + row * (SH + GAP);
  const shift = (row % 2) * -(SW / 2);
  for (let x = shift - 20; x < 2400; x += SW + GAP) {
    const page = n % 17;
    n += 1;
    const lit = drawn.has(page);
    const op = lit ? 0.42 : 0.14;
    add(`<rect x="${x.toFixed(1)}" y="${y}" width="${SW}" height="${SH}" rx="8" fill="${lit ? C.lo : C.card}" fill-opacity="0.85" stroke="${lit ? C.hi : C.paper}" stroke-opacity="${op}" stroke-width="2"/>`);
    // A title bar, then a few lines or blocks.
    add(`<rect x="${(x + 16).toFixed(1)}" y="${y + 16}" width="${(70 + rand() * 110).toFixed(1)}" height="9" rx="4.5" fill="${lit ? C.hi : C.paper}" fill-opacity="${lit ? 0.55 : 0.22}"/>`);
    if (page % 3 === 0) {
      for (let k = 0; k < 3; k += 1) add(`<rect x="${(x + 16 + k * 72).toFixed(1)}" y="${y + 48}" width="56" height="56" rx="6" fill="${C.paper}" fill-opacity="${lit ? 0.18 : 0.08}"/>`);
    } else {
      for (let k = 0; k < 4; k += 1) add(`<rect x="${(x + 16).toFixed(1)}" y="${y + 44 + k * 18}" width="${(90 + rand() * 110).toFixed(1)}" height="6" rx="3" fill="${C.paper}" fill-opacity="${lit ? 0.3 : 0.12}"/>`);
    }
  }
}

// LEFT: the storyline, a page a row with its switch.
add(card(176, 660, 424, 360, C.card, C.teal));
add(text(200, 702, 'Storyline · 15 of 15', { size: 20, mono: true, fill: C.ink, op: 0.6 }));
[['1', 'Cover'], ['2', 'The team'], ['3', 'Agenda'], ['10', 'Background'], ['11', 'The problem'], ['14', 'Next steps'], ['15', 'Closing']].forEach(([num, name], i) => {
  const y = 740 + i * 38;
  add(text(214, y, num, { size: 19, mono: true, fill: C.ink, op: 0.5, anchor: 'end' }));
  add(text(232, y, name, { size: 21, fill: C.ink, op: 0.85 }));
  add(`<rect x="530" y="${y - 17}" width="44" height="22" rx="11" fill="${C.teal}"/><circle cx="563" cy="${y - 6}" r="8" fill="${C.ink}"/>`);
});

// RIGHT: the gate, every check passing.
add(card(1962, 680, 368, 470, C.card, C.teal));
add(text(1986, 722, 'Quality gate', { size: 20, mono: true, fill: C.ink, op: 0.6 }));
[['names', true], ['punctuation', true], ['placeholders', true], ['fonts', true], ['video', true], ['open items', true], ['attachments', true]].forEach(([name, ok], i) => {
  const y = 772 + i * 52;
  add(`<rect x="1986" y="${y - 30}" width="320" height="42" rx="8" fill="${ok ? C.lo : '#3d1712'}"/>`);
  add(text(2002, y - 2, name, { size: 19, mono: true, fill: ok ? C.ink : C.bad, op: ok ? 0.8 : 1 }));
  add(text(2290, y - 2, ok ? 'pass' : 'fail', { size: 18, mono: true, fill: ok ? C.ok : C.bad, anchor: 'end', weight: 700 }));
});
add(text(1986, 1128, 'A barred name stops the save.', { size: 19, fill: C.ink, op: 0.65 }));

// FOOT: the finished file.
add(card(1520, 1364, 810, 92, C.card, C.teal));
add(`<rect x="1546" y="1384" width="40" height="52" rx="6" fill="${C.paper}" fill-opacity="0.85"/><text x="1566" y="1418" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="13" fill="${C.card}" text-anchor="middle" font-weight="700">PPTX</text>`);
add(text(1604, 1408, 'Intro deck, final.pptx', { size: 20, fill: C.ink, op: 0.85 }));
add(text(1604, 1436, 'Checks: pass · Download', { size: 18, mono: true, fill: C.hi, op: 0.8 }));

plate('deck-checks.svg', ['#0f4a49', '#082c2b', '#031312'], out);
