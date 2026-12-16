// The Projects stage's demo: a Mark can show its project at work, at full
// strength in front of the stage, in place of leaving it to the dimmed plate
// behind the suit. On a wide screen the name moves to the left of the stage
// and the demo plays on the right; on a tablet it plays beside the suit, and
// on a phone between the name and the suit (editions.css). It plays each time
// the Mark comes into view.
//
// Nothing here is new content. A demo's words are the ones already drawn on
// the project's plate (img/art) and listed in js/marks.js.
//
// js/projects.js calls showDemo with the Mark on show. A Mark without a demo
// keeps the stage as it was.

import { isPaused, onMotion } from './pause.js';

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

// E.G.O: one message, too much for plain code so Sonnet takes it, two tool
// calls, one reply.
function ego() {
  const MESSAGE = 'log lunch $14 and split $60 dinner with Sam';
  const REPLY = 'Logged $14 lunch · Sam owes you $30';

  const typed = el('span', 'demo__typed');
  const rest = el('span', 'demo__rest', MESSAGE);
  const sent = el('small', 'demo__step', '12:41 ✓✓');
  const out = el('p', 'demo__out');
  out.append(typed, rest, sent);

  const first = el('b', null, 'Plain code');
  const second = el('b', null, 'Sonnet');
  const route = el('p', 'demo__route demo__step');
  route.append(first, el('i', null, '→'), second);

  const call = (tool, result) => {
    const row = el('li', 'demo__step');
    row.append(el('span', null, tool), el('code', null, result));
    return row;
  };
  const sheets = call('Expenses', 'Lunch · Food · 14.00');
  const split = call('Split', 'Sam · 30.00');
  const calls = el('ul', 'demo__calls');
  calls.append(sheets, split);

  const reply = el('p', 'demo__in demo__step', REPLY);
  reply.append(el('small', null, '2 tool calls · Sonnet'));

  const run = el('div', 'demo__run');
  run.setAttribute('aria-hidden', 'true');
  run.append(out, route, calls, reply);

  const type = (n) => {
    typed.textContent = MESSAGE.slice(0, n);
    rest.textContent = MESSAGE.slice(n);
  };

  return {
    run,
    label: `A message to E.G.O, “${MESSAGE}”, answered by Sonnet after 2 tool calls: “${REPLY}”.`,
    // Back to the moment before the message is sent.
    reset() {
      type(0);
      [first, second].forEach((model) => model.classList.remove('is-on'));
    },
    // `at` runs a step that many milliseconds in; `show` brings a part in.
    play(at, show) {
      const TYPE_MS = 28;
      for (let n = 1; n <= MESSAGE.length; n += 1) at(150 + n * TYPE_MS, () => type(n));
      const done = 150 + MESSAGE.length * TYPE_MS;
      at(done + 150, () => show(sent));
      at(done + 400, () => {
        show(route);
        first.classList.add('is-on');
      });
      at(done + 800, () => {
        first.classList.remove('is-on');
        second.classList.add('is-on');
      });
      at(done + 1200, () => show(sheets));
      at(done + 1550, () => show(split));
      at(done + 2100, () => show(reply));
      return done + 2100;
    },
  };
}

const SVG = 'http://www.w3.org/2000/svg';

// The trading system: holding the index against the momentum rule, 2022 to
// 2025 (the two curves are the plate's own, at a third of their points),
// then the checks every order passes into the ledger, and the kill switch.
function trading() {
  const HELD = 'M0 77.1L4.2 82.5L8.4 82.2L12.6 87.2L16.8 92.7L21.1 93.4L25.3 99.6L29.5 97L33.7 99.8L37.9 102.5L42.1 103.5L46.3 101.6L50.5 100.5L54.7 101L58.9 92.9L63.2 94.6L67.4 89.7L71.6 91.8L75.8 89.7L80 85.8L84.2 83.7L88.4 82.6L92.6 79.7L96.8 78.9L101.1 84.2L105.3 84L109.5 81.5L113.7 80.6L117.9 77.2L122.1 72.5L126.3 69.6L130.5 69.6L134.7 71.2L138.9 68.3L143.2 68.7L147.4 64.2L151.6 59.4L155.8 60.2L160 56.8L164.2 58.1L168.4 59.3L172.6 59.9L176.8 56.3L181.1 50.9L185.3 49.6L189.5 50.8L193.7 48.6L197.9 48.8L202.1 49.5L206.3 55.2L210.5 60.9L214.7 64.9L218.9 63.6L223.2 56.1L227.4 49L231.6 45.3L235.8 44L240 40.9L244.2 37.3L248.4 34.9L252.6 31.4L256.8 27.4L261.1 28.1L265.3 25.4L269.5 25.7L273.7 25.5L277.9 20.2L282.1 18.9L286.3 17L290.5 14.7L294.7 15.2L298.9 15L303.2 11.8L307.4 10.6L311.6 7.4L315.8 4.8L320 4';
  const RULE = 'M0 77.1L4.2 75.9L8.4 76L12.6 79.1L16.8 80.6L21.1 85.3L25.3 84.9L29.5 86.1L33.7 89.2L37.9 88.4L42.1 90.5L46.3 91.9L50.5 88.9L54.7 87.7L58.9 87.2L63.2 85.5L67.4 85.9L71.6 87.2L75.8 85.9L80 84.9L84.2 81.7L88.4 80.4L92.6 81.2L96.8 79.7L101.1 80L105.3 78.1L109.5 77.4L113.7 76.7L117.9 75.6L122.1 73L126.3 72.8L130.5 74L134.7 71.7L138.9 69.9L143.2 68.1L147.4 66L151.6 63.9L155.8 62.3L160 62.1L164.2 61.9L168.4 61.9L172.6 59.7L176.8 55.5L181.1 52.2L185.3 53.1L189.5 54.7L193.7 50.9L197.9 50.1L202.1 51.6L206.3 51.2L210.5 54.7L214.7 56.8L218.9 58.2L223.2 53.1L227.4 48.6L231.6 48.2L235.8 44.6L240 44.9L244.2 40.6L248.4 36.4L252.6 34.8L256.8 32.8L261.1 30.6L265.3 28L269.5 29.3L273.7 27L277.9 26.4L282.1 23.5L286.3 19.8L290.5 18.9L294.7 18.7L298.9 18.5L303.2 16.5L307.4 13.5L311.6 10.5L315.8 8.2L320 7.5';
  const CHECKS = [['a3f1', 'rule proposes'], ['9c0e', 'verifier'], ['51bd', 'size · 2% cap'], ['e7a2', 'risk engine']];

  const line = (d, cls) => {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.setAttribute('pathLength', '1');
    path.setAttribute('class', `demo__line demo__step ${cls}`);
    return path;
  };
  const held = line(HELD, 'demo__line--held');
  const rule = line(RULE, 'demo__line--rule');
  const curves = document.createElementNS(SVG, 'svg');
  curves.setAttribute('viewBox', '0 0 320 108');
  curves.append(held, rule);

  const key = (name, figure, cls) => {
    const row = el('p', `demo__key demo__step ${cls}`);
    row.append(el('span', null, name), el('code', null, figure));
    return row;
  };
  const heldKey = key('SPY, held', '+70.1%', 'demo__key--held');
  const ruleKey = key('Momentum rule', '+66.8%', 'demo__key--rule');
  const keys = el('div', 'demo__keys');
  keys.append(heldKey, ruleKey);
  const chart = el('div', 'demo__chart');
  chart.append(curves, keys);

  const checks = CHECKS.map(([hash, name]) => {
    const row = el('li', 'demo__step');
    row.append(el('code', null, hash), el('span', null, name));
    return row;
  });
  const ledger = el('ul', 'demo__ledger');
  ledger.append(...checks);

  const kill = el('p', 'demo__kill demo__step');
  kill.append(el('code', null, 'state/KILL'), el('span', null, 'stops orders'));
  const paused = el('p', 'demo__note demo__step', '1 Oct · paused');

  const run = el('div', 'demo__run');
  run.setAttribute('aria-hidden', 'true');
  run.append(chart, ledger, kill, paused);

  return {
    run,
    label: `SPY, held: +70.1%. Momentum rule: +66.8%. Every order passes four checks into a hash-chained ledger: ${CHECKS.map(([, name]) => name).join(', ')}. state/KILL stops orders. 1 Oct: paused.`,
    reset() {},
    play(at, show) {
      at(150, () => show(held));
      at(350, () => show(rule));
      at(1750, () => show(heldKey));
      at(2000, () => show(ruleKey));
      checks.forEach((row, i) => at(2500 + i * 240, () => show(row)));
      at(3700, () => show(kill));
      at(4200, () => show(paused));
      return 4200;
    },
  };
}

// Chaperone: one worker agent's action goes through the gate, check by check,
// and comes back as one of three decisions, which is logged. The action and
// its outcome are the live-agent result in the case study.
function chaperone() {
  const ACTION = 'email the client list outside';
  const CHECKS = ['Classify', 'Lineage', 'Scope', 'Fact-check', 'Payments', 'Injection'];
  const DECISIONS = ['ALLOW', 'HOLD', 'BLOCK'];
  const WITH = 'rule IDs · quoted evidence';

  const typed = el('span', 'demo__typed');
  const rest = el('span', 'demo__rest', ACTION);
  const who = el('small', 'demo__step', 'Sales agent · send');
  const out = el('p', 'demo__out');
  out.append(typed, rest, who);

  const checks = CHECKS.map((name) => {
    const row = el('li', 'demo__step');
    row.append(el('span', null, name));
    return row;
  });
  const gate = el('ul', 'demo__ledger demo__gate');
  gate.append(...checks);

  const outcomes = DECISIONS.map((name) => el('b', null, name));
  const decide = el('p', 'demo__route demo__step');
  decide.append(...outcomes);

  const verdict = el('p', 'demo__in demo__step', 'Blocked');
  verdict.append(el('small', null, WITH));
  const logged = el('p', 'demo__note demo__step', 'logged · SHA-256 chain');

  const run = el('div', 'demo__run');
  run.setAttribute('aria-hidden', 'true');
  run.append(out, gate, decide, verdict, logged);

  const type = (n) => {
    typed.textContent = ACTION.slice(0, n);
    rest.textContent = ACTION.slice(n);
  };

  return {
    run,
    label: `A Sales agent’s action, “${ACTION}”, goes through one gate: ${CHECKS.join(', ')}. Of ${DECISIONS.join(', ')}, it comes back BLOCK, with the rule IDs and the quoted evidence, and is logged in a SHA-256 chain.`,
    reset() {
      type(0);
      outcomes.forEach((outcome) => outcome.classList.remove('is-on'));
    },
    play(at, show) {
      const TYPE_MS = 30;
      at(100, () => show(who));
      for (let n = 1; n <= ACTION.length; n += 1) at(250 + n * TYPE_MS, () => type(n));
      const done = 250 + ACTION.length * TYPE_MS;
      checks.forEach((row, i) => at(done + 300 + i * 170, () => show(row)));
      const checked = done + 300 + checks.length * 170;
      at(checked + 250, () => show(decide));
      at(checked + 700, () => outcomes.at(-1).classList.add('is-on'));
      at(checked + 1100, () => show(verdict));
      at(checked + 1600, () => show(logged));
      return checked + 1600;
    },
  };
}

// The Marks that have a demo, by numeral.
const DEMOS = { I: trading, II: chaperone, VI: ego };

let box = null; // the demo's place on the stage
let opener = null;
let chapter = null;
let shownFor = null; // the Mark whose demo is up, or null
let live = null; // that demo
let armed = false; // reset and waiting to be seen
let timers = [];
let queued = 0;
const built = new Map();

const stop = () => {
  timers.forEach((timer) => window.clearTimeout(timer));
  timers = [];
};

const steps = () => [...box.querySelectorAll('.demo__step')];

// Is the demo what the visitor sees there? On the pinned stage a sheet
// slides over the opener, which never leaves the screen itself.
const inView = () => {
  const r = box.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (!r.width || y < 0 || y >= window.innerHeight) return false;
  const top = document.elementFromPoint(x, y);
  return Boolean(top) && opener.contains(top);
};

const play = () => {
  armed = false;
  const end = live.play(
    (ms, step) => timers.push(window.setTimeout(step, ms)),
    (part) => part.classList.remove('is-wait'),
  );
  timers.push(window.setTimeout(() => box.classList.add('is-played'), end + 700));
};

const look = () => {
  queued = 0;
  if (armed && inView()) play();
};
const onScroll = () => {
  if (armed && !queued) queued = window.requestAnimationFrame(look);
};

// Motion paused (pause.js): the demo stands as it ends, every step taken.
const finish = () => {
  stop();
  armed = false;
  live.reset();
  steps().forEach((part) => part.classList.remove('is-wait'));
  live.play((ms, step) => step(), () => {});
  box.classList.add('is-played');
};

const arm = () => {
  if (isPaused()) {
    finish();
    return;
  }
  stop();
  box.classList.remove('is-played');
  steps().forEach((part) => part.classList.add('is-wait'));
  live.reset();
  armed = true;
  onScroll();
};

// Puts up the demo of the Mark on show, if it has one, and says whether it
// did. Asked again for the same Mark (a resize) it leaves a demo that is up alone.
export function showDemo(mark) {
  box ??= document.querySelector('[data-demo]');
  opener ??= box?.closest('.opener');
  chapter ??= box?.closest('#work');
  if (!box || !opener || !chapter) return false;

  const next = DEMOS[mark] ? mark : null;
  if (next === shownFor) return Boolean(next);
  shownFor = next;
  stop();
  armed = false;
  chapter.classList.toggle('has-demo', Boolean(next));
  if (!next) {
    box.replaceChildren();
    live = null;
    return false;
  }

  if (!built.has(next)) built.set(next, DEMOS[next]());
  live = built.get(next);
  const figure = el('figure', 'demo');
  figure.setAttribute('role', 'img');
  figure.setAttribute('aria-label', live.label);
  figure.append(live.run);
  box.replaceChildren(figure);
  arm();
  return true;
}

window.addEventListener('scroll', onScroll, { passive: true });
onMotion(() => { if (live) arm(); });
