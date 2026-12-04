// The sound of About's guitar strings (js/about.js draws them and says when
// one is plucked).
//
// No recording is fetched. Each string's ring is worked out once, the way a
// plucked string behaves: a burst of noise goes round a delay line one period
// long and loses a little on every trip, the high harmonics soonest. A pluck
// plays that ring through a few nodes that set where along the string it was
// picked and how hard.
//
// The six strings are held as a G chord (3-2-0-0-3-3), so a run across them
// is a strum.
//
// A browser lets a page sound only after a click, a tap or a key press on it.
// Until then a pluck is kept for a moment (a tap's own lifting finger is what
// unlocks it), and the page is told it is locked so it can say so.

// Thinnest string first, as they are drawn: G4 D4 G3 D3 B2 G2.
export const NOTES = [392.0, 293.66, 196.0, 146.83, 123.47, 98.0];

const RATE = 44100;      // the rings are worked out at this rate on every device
const FRESH = 600;       // ms: a pluck that could not sound is dropped after this
const LOCKED_AFTER = 350; // ms without sound before the page is told
const IDLE = 9000;       // ms after the last pluck: the sound card is let go
const MASTER = 0.45;      // the level of everything, after the limiter

// How long string i rings (the seconds it takes to fall by e): a little less
// than its drawing swings (js/about.js), so the sound is gone as it stills.
export const sustain = (i) => 0.9 * (0.55 + i * 0.09);

// The same noise on every visit, so every visit sounds the same.
function noise(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

// One string's ring as samples: `hz` at `rate`, dying away by e every `tau`
// seconds. The loop is the delay line, a two-sample average (the loss) and an
// all-pass filter that makes up the fraction of a sample the pitch needs.
export function ring(rate, hz, tau, seed = 1) {
  const gain = Math.exp(-1 / (hz * tau));
  const loop = rate / hz - 0.5;            // the average delays half a sample
  const size = Math.floor(loop - 0.1);
  const part = loop - size;                // 0.1 to 1.1 of a sample
  const c = (1 - part) / (1 + part);
  const line = new Float32Array(size);

  // The pick: noise with its edge taken off and no standing offset.
  const random = noise(seed);
  let soft = 0;
  let mean = 0;
  for (let i = 0; i < size; i += 1) {
    soft += 0.55 * (random() - soft);
    line[i] = soft;
    mean += soft / size;
  }
  for (let i = 0; i < size; i += 1) line[i] -= mean;

  const out = new Float32Array(Math.ceil(rate * tau * 4.6));
  let at = 0;
  let before = 0;
  let apIn = 0;
  let apOut = 0;
  for (let n = 0; n < out.length; n += 1) {
    const now = line[at];
    out[n] = now;
    const lost = gain * 0.5 * (now + before);
    before = now;
    apOut = c * lost + apIn - c * apOut;
    apIn = lost;
    line[at] = apOut;
    at = at + 1 === size ? 0 : at + 1;
  }

  // Every string as loud as the next, and a tail that closes on silence.
  const head = Math.min(out.length, Math.round(rate * 0.25));
  let power = 0;
  let peak = 0;
  for (let n = 0; n < head; n += 1) power += out[n] * out[n];
  for (let n = 0; n < out.length; n += 1) peak = Math.max(peak, Math.abs(out[n]));
  const level = Math.min(0.2 / Math.sqrt(power / head), 0.98 / peak);
  const tail = Math.round(rate * 0.08);
  for (let n = 0; n < out.length; n += 1) {
    const left = out.length - n;
    out[n] *= level * (left < tail ? left / tail : 1);
  }
  return out;
}

// What every pluck plays into: a little of a guitar's body (its two low
// resonances), a small room, and a limiter so six strings at once cannot clip.
export function board(ctx) {
  const input = ctx.createGain();
  input.gain.value = 0.5;
  const air = ctx.createBiquadFilter();
  air.type = 'peaking';
  air.frequency.value = 105;
  air.Q.value = 1.2;
  air.gain.value = 4;
  const top = ctx.createBiquadFilter();
  top.type = 'peaking';
  top.frequency.value = 210;
  top.Q.value = 1.4;
  top.gain.value = 2.5;

  const room = ctx.createConvolver();
  const length = Math.round(ctx.sampleRate * 0.9);
  const echo = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const random = noise(7 + channel);
    const data = echo.getChannelData(channel);
    for (let n = 0; n < length; n += 1) data[n] = random() * Math.exp(-n / (ctx.sampleRate * 0.16));
  }
  room.buffer = echo;
  const wet = ctx.createGain();
  wet.gain.value = 0.1;

  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -16;
  limit.knee.value = 8;
  limit.ratio.value = 6;
  limit.attack.value = 0.003;
  limit.release.value = 0.2;

  input.connect(air).connect(top).connect(limit);
  top.connect(room).connect(wet).connect(limit);
  // The limiter makes up for what it takes off, about 8 dB: this takes that
  // back and more, so a page's sound sits under whatever else is playing.
  const master = ctx.createGain();
  master.gain.value = MASTER;
  limit.connect(master).connect(ctx.destination);
  return input;
}

// One pluck of `buffer` (a ring of `hz`) into `out` at time `when`. `at` is
// how far along the string it was picked (0 to 1) and `force` how hard (0 to
// 1). A pick near an end is thin and bright, one near the middle round: the
// ring minus itself a fraction of a period later drops the harmonics that
// have a still point there. A soft pluck is duller as well as quieter.
export function voice(ctx, out, buffer, hz, at, force, when) {
  const from = 0.12 + 0.6 * Math.min(at, 1 - at);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.detune.value = (Math.random() - 0.5) * 5;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.5;
  tone.frequency.value = 1500 + 5000 * force;
  const late = ctx.createDelay(0.02);
  late.delayTime.value = from / hz;
  const minus = ctx.createGain();
  minus.gain.value = -1;
  const level = ctx.createGain();
  level.gain.value = (0.4 + 0.6 * force) / Math.sqrt(2 * Math.sin(Math.PI * from));

  source.connect(tone).connect(level).connect(out);
  tone.connect(late).connect(minus).connect(level);
  source.start(when);
  return { source, level };
}

// The page's strings. `onState('locked')` when a pluck could not sound because
// the page has not been clicked yet, `onState('on')` once it can.
export function createStrum(onState = () => {}) {
  const Context = window.AudioContext;
  if (!Context) return { can: false, pluck() {}, hush() {} };

  let ctx = null;
  let out = null;
  let waiting = [];      // plucks asked for while the context was not running
  let wanted = false;    // a pluck has gone unheard
  let touched = false;   // for browsers without navigator.userActivation
  let broken = false;    // this browser's audio threw: the strings stay silent
  let lockTimer = 0;
  let idleTimer = 0;
  const buffers = [];
  const ringing = [];

  // The drawing never waits on the sound: if audio fails here, it is left off.
  const safely = (work) => {
    if (broken) return;
    try {
      work();
    } catch {
      broken = true;
      clearTimeout(lockTimer);
    }
  };
  const allowed = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : touched);
  const running = () => Boolean(ctx) && ctx.state === 'running';

  const buffer = (i) => {
    if (!buffers[i]) {
      const samples = ring(RATE, NOTES[i], sustain(i), i + 1);
      buffers[i] = ctx.createBuffer(1, samples.length, RATE);
      buffers[i].getChannelData(0).set(samples);
    }
    return buffers[i];
  };

  const sound = (i, at, force, when) => {
    // A string plucked again stops its last ring first, as a finger would.
    const last = ringing[i];
    if (last) {
      last.level.gain.setTargetAtTime(0, when, 0.006);
      last.source.stop(when + 0.06);
    }
    ringing[i] = voice(ctx, out, buffer(i), NOTES[i], at, force, when);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (running()) ctx.suspend(); }, IDLE);
  };

  // Plucks kept while the context started are played with their own spacing.
  const flush = () => safely(() => {
    if (!running()) return;
    clearTimeout(lockTimer);
    const now = performance.now();
    const fresh = waiting.filter((each) => now - each.t < FRESH);
    waiting = [];
    fresh.forEach((each) => sound(each.i, each.at, each.force, ctx.currentTime + (each.t - fresh[0].t) / 1000));
    if (wanted) onState('on');
    wanted = false;
  });

  const wake = () => {
    if (!allowed()) return;
    if (!ctx) {
      ctx = new Context({ latencyHint: 'interactive' });
      out = board(ctx);
      ctx.addEventListener('statechange', flush);
    }
    if (!running()) ctx.resume().then(flush, () => {});
  };

  // Only a real press can unlock sound, so this is where a kept pluck gets out.
  const pressed = () => {
    touched = true;
    if (wanted) safely(wake);
  };
  ['pointerup', 'mousedown', 'touchend', 'keydown', 'click'].forEach((type) => {
    window.addEventListener(type, pressed, { capture: true, passive: true });
  });

  return {
    can: true,
    // Everything ringing is stopped, and anything kept is let go.
    hush() {
      safely(() => {
        waiting = [];
        wanted = false;
        clearTimeout(lockTimer);
        if (!ctx) return;
        ringing.forEach((last) => {
          last.level.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
          last.source.stop(ctx.currentTime + 0.2);
        });
        ringing.length = 0;
      });
    },
    // String `i` (0 is the thinnest), picked `at` of the way along, `force` 0 to 1.
    pluck(i, at, force) {
      safely(() => {
        if (running()) {
          sound(i, at, force, ctx.currentTime);
          return;
        }
        waiting.push({ i, at, force, t: performance.now() });
        if (waiting.length > 12) waiting.shift();
        wanted = true;
        wake();
        clearTimeout(lockTimer);
        lockTimer = setTimeout(() => { if (!broken && !running()) onState('locked'); }, LOCKED_AFTER);
      });
    },
  };
}
