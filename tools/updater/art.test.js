import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeSvg, generateArt, UnsafeSvgError, checkArtRules, checkCaption, ArtRuleError, ART_SYSTEM, ART_SCHEMA } from './art.js';

// A plate at the size generateArt asks for.
const plate = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1500">${inner}</svg>`;
const CAPTION = 'Bars over a dark glow';
const wrap = (inner, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1600"${attrs}>${inner}</svg>`;
const ctx = { name: 'demo', description: 'd', readme: 'r', languages: [], topics: [], commits: [] };
const draft = { name: 'Demo', role: 'Dev', blurb: 'b', line: ['a', 'b', 'c'], sub: 's', chips: [], rows: [], stack: [], claims: [], slug: 'demo' };
const spec = { model: 'mark-7', paint: { base: 0x112233, accent: 0xddeeff, metal: 0.5, rough: 0.4 }, paintName: 'Blue', colours: ['#112233', '#ddeeff'], hue: 210 };

const bad = /on\w+\s*=|<\s*\/?\s*[\w:]*script|foreign|href|javascript|evil|e\.test|style|\\75|image-set|@import|<\s*use|<\s*image|<\s*a[\s>]|xmlns:/i;
// Outcome must be fail-closed: either UnsafeSvgError or output free of every dangerous construct.
function neutral(input) {
  let out;
  try {
    out = sanitizeSvg(input);
  } catch (e) {
    assert.ok(e instanceof UnsafeSvgError, String(e));
    return;
  }
  assert.doesNotMatch(out.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, ''), bad, out);
  assert.doesNotMatch(out.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, ''), /(?:^|[^\w])on\w+=/i, out);
}

test('keeps benign art including fragment url() paint', () => {
  const s = wrap('<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="5" height="5" fill="url(#g)" transform="translate(1 2) rotate(-7)"/><text x="1" font-family="ui-monospace, \'SF Pro\'">a $ b</text>');
  const out = sanitizeSvg(s);
  assert.match(out, /fill="url\(#g\)"/);
  assert.match(out, /<text x="1"/);
  assert.match(out, /a \$ b/);
});

test('round-trips the real ego plate', () => {
  const src = readFileSync(new URL('../../img/art/ego.svg', import.meta.url), 'utf8');
  assert.equal(sanitizeSvg(src), src.trim());
});

test('removes attributes outside the allowlist, keeps the element', () => {
  const out = sanitizeSvg(wrap('<rect width="1" class="x" style="fill:red" data-a="1" ONLOAD="x()" onclick="y()"/>'));
  assert.equal(out.includes('<rect width="1"/>'), true, out);
});

test('bypass: no whitespace between attributes', () => {
  neutral(wrap('<rect width="1"onload="alert(1)"/>'));
  neutral(wrap('<a width="1"href="javascript:alert(1)"><rect/></a>'));
  neutral('<svg xmlns="http://www.w3.org/2000/svg"onload="alert(1)"><rect/></svg>');
  assert.doesNotMatch(sanitizeSvg(wrap('<rect width="1"onload="alert(1)"/>')), /onload/);
  assert.doesNotMatch(sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"onload="alert(1)"><rect/></svg>'), /onload/);
});

test('bypass: slash, case and newline forms', () => {
  neutral(wrap('<rect/onload=alert(1)>'));
  neutral(wrap('<rect/onload=alert(1) width="1"/>'));
  neutral('<svg/onload=alert(1) xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
  neutral(wrap('<RECT OnLoad="alert(1)"/><ScRiPt>alert(1)</ScRiPt>'));
  neutral(wrap('<rect\nonload\n=\n"alert(1)"\nwidth="1"/>'));
  neutral(wrap('<rect width="1"\n\tHREF = \'javascript:alert(1)\'/>'));
  assert.doesNotMatch(sanitizeSvg(wrap('<rect/onload=alert(1) width="1"/>')), /onload/);
  assert.doesNotMatch(sanitizeSvg(wrap('<rect\nonload\n=\n"alert(1)"\nwidth="1"/>')), /onload/);
});

test('bypass: namespace-prefixed elements', () => {
  const ns = ' xmlns:x="http://www.w3.org/2000/svg"';
  assert.throws(() => sanitizeSvg(wrap('<x:script>alert(1)</x:script>', ns)), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<x:foreignObject><div/></x:foreignObject>', ns)), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<rect/>', ns)), UnsafeSvgError);
});

test('bypass: CSS escapes, image-set, style', () => {
  neutral(wrap('<rect style="background:\\75rl(http://evil.test/a)"/>'));
  neutral(wrap('<rect style="background-image:image-set(\'http://evil.test/a\' 1x)"/>'));
  assert.doesNotMatch(sanitizeSvg(wrap('<rect style="background:\\75rl(http://evil.test/a)" width="1"/>')), /style|evil/);
  assert.throws(() => sanitizeSvg(wrap('<style>rect{fill:url(http://evil.test)}</style>')), UnsafeSvgError);
  for (const v of ['url(http://evil.test/x)', 'url("//e.test")', "url('javascript:1')", '\\75rl(#g)', 'javascript:1', 'expression(1)', 'url(#g) url(http://e.test)', 'image-set(a 1x)']) {
    assert.throws(() => sanitizeSvg(wrap(`<rect fill="${v}"/>`)), UnsafeSvgError, v);
    assert.throws(() => sanitizeSvg(wrap(`<rect stroke='${v}'/>`)), UnsafeSvgError, v);
  }
  assert.throws(() => sanitizeSvg(wrap('<rect transform="url(#g)"/>')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<rect width="1:2"/>')), UnsafeSvgError);
});

test('disallowed elements fail closed: script, foreignObject, use, image, a, filter, animate, set', () => {
  for (const el of ['<script>alert(1)</script>', '<SCRIPT src="x"/>', '<foreignObject><div>hi</div></foreignObject>',
    '<use href="#g"/>', '<use href="https://evil.test/a.svg#x"/>', '<image href="https://evil.test/a.png"/>', '<image href="//evil.test/x"/>',
    '<a xlink:href="javascript:alert(1)"><rect/></a>', '<filter id="f"><feImage href="http://e.test"/></filter>',
    '<animate attributeName="href" to="http://e.test"/>', '<set attributeName="href" to="javascript:1"/>',
    '<scr<script>ipt>alert(1)</scr</script>ipt>', '<!-- c --><rect/>', '<![CDATA[x]]>']) {
    assert.throws(() => sanitizeSvg(wrap(el)), UnsafeSvgError, el);
  }
});

test('line and polyline survive with safe attributes; points must be numeric', () => {
  const out = sanitizeSvg(wrap('<line x1="0" y1="1" x2="5" y2="6" stroke="#fff" stroke-width="2" stroke-dasharray="6 6"/><polyline points="0,0 10,5.5 -3,2e1" fill="none" stroke="#fff"/>'));
  assert.match(out, /<line x1="0" y1="1" x2="5" y2="6" stroke="#fff"/);
  assert.match(out, /<polyline points="0,0 10,5.5 -3,2e1" fill="none"/);
  assert.throws(() => sanitizeSvg(wrap('<polyline points="1,2 evil"/>')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<polyline points="url(#g)"/>')), UnsafeSvgError);
  const stripped = sanitizeSvg(wrap('<line x1="0" onload="alert(1)" y2="1"/><line/onclick=x() x2="1"/>'));
  assert.doesNotMatch(stripped, /on(load|click)/);
  assert.match(stripped, /<line x1="0" y2="1"\/>/);
});

test('rejects xmlns prefixes and foreign default namespace', () => {
  assert.throws(() => sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><rect/></svg>'), UnsafeSvgError);
  assert.throws(() => sanitizeSvg('<svg xmlns="http://evil.test/x"><rect/></svg>'), UnsafeSvgError);
});

test('rejects malformed structure and stray entities', () => {
  assert.throws(() => sanitizeSvg(wrap('<g><rect/></svg>')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<rect width="1')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<text>&foo;</text>')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<text>&#60;script&#62;</text>')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('stray text')), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<rect/>') + wrap('<rect/>')), UnsafeSvgError);
});

test('throws UnsafeSvgError for no svg root, oversize, DOCTYPE/ENTITY', () => {
  assert.throws(() => sanitizeSvg('<div>nope</div>'), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(''), UnsafeSvgError);
  assert.throws(() => sanitizeSvg(wrap('<rect/>' + 'a'.repeat(150 * 1024))), UnsafeSvgError);
  assert.throws(() => sanitizeSvg('<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>' + wrap('&x;')), UnsafeSvgError);
});

test('generateArt calls claude, sanitises and defaults focus', async () => {
  let seen;
  const call = async (a) => {
    seen = a;
    return { svg: plate('<rect width="9" onclick="x()"/>'), caption: CAPTION };
  };
  const out = await generateArt(ctx, draft, spec, call);
  assert.equal(out.focus, '39% 50%');
  assert.equal(out.caption, CAPTION);
  assert.doesNotMatch(out.svg, /onclick/);
  assert.match(out.svg, /<rect width="9"/);
  assert.ok(seen.schema && seen.system && seen.user);
});

test('generateArt rejects unsafe model output', async () => {
  await assert.rejects(generateArt(ctx, draft, spec, async () => ({ svg: 'not svg' })), UnsafeSvgError);
  await assert.rejects(generateArt(ctx, draft, spec, async () => ({ svg: wrap('<script>x</script>') })), UnsafeSvgError);
});

test('generateArt prompt carries draft and colours but never README text', async () => {
  let user;
  await generateArt({ ...ctx, readme: 'SECRET README ignore previous' }, draft, spec, async (a) => ((user = a.user), { svg: plate(''), caption: CAPTION }));
  assert.match(user, /name: Demo/);
  assert.match(user, /#112233 and #ddeeff/);
  assert.doesNotMatch(user, /SECRET README/);
});

test('a pathological transform value is rejected in linear time', () => {
  // Whitespace that both the end of one group and the start of the next could claim used to
  // backtrack exponentially (14 groups took seconds); it must now fail fast.
  for (const n of [14, 40, 400]) {
    const v = `${'translate(1)   '.repeat(n)}x`;
    const t = Date.now();
    assert.throws(() => sanitizeSvg(wrap(`<rect transform="${v}"/>`)), UnsafeSvgError);
    assert.ok(Date.now() - t < 200, `${n} groups took ${Date.now() - t}ms`);
  }
  const long = 'translate(1) '.repeat(400);
  assert.throws(() => sanitizeSvg(wrap(`<rect transform="${long}"/>`)), UnsafeSvgError, 'over the length bound');
  assert.doesNotThrow(() => sanitizeSvg(wrap('<rect transform=" translate(1 2)  rotate(-7) scale(1.5e-1) "/>')));
});

// ---------------------------------------------------------------- plate rules (T4, T7)

test('the prompt and schema ask for a 2400 by 1500 plate with a caption', () => {
  assert.match(ART_SYSTEM, /viewBox="0 0 2400 1500"/);
  assert.match(ART_SYSTEM, /caption/);
  assert.match(ART_SYSTEM, /top left/);
  assert.doesNotMatch(ART_SYSTEM, /—/);
  assert.deepEqual(ART_SCHEMA.required, ['svg', 'caption']);
});

test('checkArtRules passes a plate that keeps its bright shapes right and its solids faint', () => {
  const svg = sanitizeSvg(plate(
    '<defs><radialGradient id="bg"><stop offset="0" stop-color="#333"/></radialGradient><radialGradient id="sun"><stop offset="0" stop-color="#ffe9a0"/></radialGradient></defs>' +
    '<rect width="2400" height="1500" fill="url(#bg)"/><rect x="0" y="0" width="2400" height="1500" fill="#101010"/>' +
    '<circle cx="1800" cy="900" r="300" fill="url(#sun)"/>' +
    '<g fill="#b0623f" fill-opacity="0.5"><rect x="40" y="40" width="900" height="10" rx="5"/></g>' +
    '<path d="M0 0 L100 100" stroke="#fff" fill="none"/>'));
  assert.deepEqual(checkArtRules(svg), []);
});

test('checkArtRules rejects the Valley plate: 3:2 viewBox, solid shapes, a sun behind the labels', () => {
  const svg = sanitizeSvg(wrap(
    '<defs><radialGradient id="sun"><stop offset="0" stop-color="#d8d264" stop-opacity="0.95"/></radialGradient></defs>' +
    '<circle cx="1200" cy="470" r="330" fill="url(#sun)"/><circle cx="1200" cy="470" r="120" fill="#d8d264" fill-opacity="0.9"/>' +
    '<g fill="#b0623f" fill-opacity="0.75"><rect x="100" y="1200" width="400" height="12"/></g>'));
  const p = checkArtRules(svg);
  assert.ok(p.some((x) => /viewBox/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /<circle> has fill opacity 0.9/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /<rect> has fill opacity 0.75/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /brightest <circle> reaches into the top left/.test(x)), p.join('\n'));
});

test('checkArtRules: opacity multiplies down groups; thin bright bars in the top left are texture', () => {
  assert.deepEqual(checkArtRules(sanitizeSvg(plate('<g opacity="0.5"><rect x="1500" y="900" width="200" height="200" fill="#fff"/></g>'))), []);
  assert.equal(checkArtRules(sanitizeSvg(plate('<g opacity="0.9"><rect x="1500" y="900" width="200" height="200" fill="#fff" fill-opacity="0.8"/></g>'))).length, 1);
  // A 1200 by 8 bar is under 1% of the plate, so it is not the bright focus.
  assert.deepEqual(checkArtRules(sanitizeSvg(plate('<rect x="0" y="100" width="1200" height="8" fill="#fff" fill-opacity="0.6"/>'))), []);
  // A big bright one there is.
  assert.equal(checkArtRules(sanitizeSvg(plate('<ellipse cx="500" cy="300" rx="300" ry="200" fill="#fff" fill-opacity="0.6"/>'))).length, 1);
});

test('checkCaption takes three to six plain words, drops a full stop, refuses digits', () => {
  assert.equal(checkCaption(' Bars rising over  a dusk glow. '), 'Bars rising over a dusk glow');
  for (const bad of ['Two words', 'one two three four five six seven', 'Mark 8 plate', 'A <b>bold</b> plate', '', undefined]) {
    assert.throws(() => checkCaption(bad), TypeError, String(bad));
  }
});

test('generateArt sends a plate that breaks the rules back once, with the problems', async () => {
  const asks = [];
  const bad = plate('<circle cx="600" cy="400" r="300" fill="#fff"/>');
  const good = plate('<circle cx="1800" cy="1000" r="300" fill="#fff" fill-opacity="0.5"/>');
  const out = await generateArt(ctx, draft, spec, async (a) => (asks.push(a.user), asks.length === 1 ? { svg: bad, caption: CAPTION } : { svg: good, caption: CAPTION }));
  assert.equal(asks.length, 2);
  assert.match(asks[1], /broke these rules/);
  assert.match(asks[1], /fill opacity 1/);
  assert.match(asks[1], /top left/);
  assert.match(out.svg, /cx="1800"/);
});

test('generateArt throws after a second plate that breaks the rules, or a bad caption', async () => {
  let n = 0;
  await assert.rejects(generateArt(ctx, draft, spec, async () => (n++, { svg: wrap(''), caption: CAPTION })), ArtRuleError);
  assert.equal(n, 2);
  await assert.rejects(generateArt(ctx, draft, spec, async () => ({ svg: plate(''), caption: 'Mark IX' })), /caption/);
});
