// Christmas's weather (js/theme.js starts and stops it; css/themes.css
// styles it). Snow falls across the screen on one fixed canvas and gathers
// in a drift along the foot of it. Sweeping a mouse along the drift rolls a
// snowball that grows as it goes; a tap or click on the drift packs one.
// A ball can be picked up and thrown, rolled bigger along the ground, and
// set on another: two make a snowman, three give it a hat and a scarf.
//
// The canvas takes no pointer events, so the page under it works as before.
// The balls are elements of their own, so a finger can hold one without the
// page scrolling and without a listener that would slow every other touch.

const FINE = window.matchMedia('(hover: hover) and (pointer: fine)');
const COL = 6;        // px between the drift's height samples
const GRAVITY = 1900; // px/s²
const MIN_R = 14;
const MAX_R = 46;
const MAX_BALLS = 9;
const SIT = 0.78;     // a ball's centre rests this much of its radius above the snow
const TIGHT = 0.82;   // how closely stacked balls sit, as a share of their radii

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

let live = null;

export function startSnow() {
  if (!live) live = create();
}

export function stopSnow() {
  live?.();
  live = null;
}

// One soft flake, drawn once: white at the heart, a cool grey rim so it
// still reads against the light sheets.
function dot() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const fill = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  fill.addColorStop(0, 'rgba(255, 255, 255, 1)');
  fill.addColorStop(0.5, 'rgba(255, 255, 255, 0.96)');
  fill.addColorStop(0.74, 'rgba(160, 180, 205, 0.34)');
  fill.addColorStop(1, 'rgba(160, 180, 205, 0)');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 32, 32);
  return canvas;
}

function create() {
  const coarse = !FINE.matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  const field = document.createElement('div');
  field.className = 'snowfield';
  field.setAttribute('aria-hidden', 'true');
  document.body.append(canvas, field);

  const ctx = canvas.getContext('2d');
  const sprite = dot();
  const off = new AbortController();
  const on = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: off.signal });
  const timers = [];

  let W = 0;
  let H = 0;
  let ratio = 1;
  let heights = new Float32Array(2); // the drift, px above the foot of the screen
  let floor = new Float32Array(2);   // what it settles back to after being rolled away
  let fill = null;
  const cap = coarse ? 26 : 36;
  let flakes = [];
  const puffs = [];
  const balls = [];
  let held = null;
  let rolling = null;
  let travel = 0;
  let gust = 0;
  const mouse = { x: 0, y: 0, vx: 0, at: -1e9 };
  let lastScroll = window.scrollY;
  const started = performance.now();
  let last = started;
  let frame = 0;
  let count = 0;
  let slow = 0;

  const ground = (x) => {
    const i = clamp(x / COL, 0, heights.length - 1);
    const a = Math.floor(i);
    const b = Math.min(heights.length - 1, a + 1);
    return heights[a] + (heights[b] - heights[a]) * (i - a);
  };
  const sitY = (ball) => H - ground(ball.x) - ball.r * SIT;
  const level = (ball) => (ball.on ? 1 + level(ball.on) : 1);

  const flake = (above) => {
    const z = Math.random();
    return {
      x: Math.random() * W,
      y: above ? -Math.random() * H : -8 - Math.random() * 40,
      z,
      r: 0.9 + z * z * 2.6,
      vy: 18 + z * 52,
      sway: 6 + Math.random() * 16,
      w: 0.4 + Math.random() * 0.9,
      p: Math.random() * 6.28,
    };
  };

  const puff = (x, y, n, power) => {
    for (let i = 0; i < n; i += 1) {
      const angle = -Math.PI * Math.random();
      const speed = power * (0.3 + Math.random() * 0.7);
      puffs.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: 1 + Math.random() * 2.4, life: 1 });
    }
  };

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === W && h === H) return;
    const wider = w !== W;
    W = w;
    H = h;
    ratio = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    fill = ctx.createLinearGradient(0, H - cap - 6, 0, H);
    fill.addColorStop(0, '#ffffff');
    fill.addColorStop(1, 'hsl(210, 44%, 90%)');
    if (!wider) return;
    const n = Math.ceil(W / COL) + 2;
    const old = heights;
    heights = new Float32Array(n);
    floor = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      floor[i] = (coarse ? 0.7 : 1) * (16 + 6 * Math.sin(i * 0.05 + 1) + 4 * Math.sin(i * 0.13) + 2.5 * Math.sin(i * 0.37 + 2));
      heights[i] = old.length > 2 ? old[Math.round((i * (old.length - 1)) / (n - 1))] : 0;
    }
    const want = Math.round(clamp((W * H) / 11000, 40, 170) * (coarse ? 0.6 : 1));
    while (flakes.length < want) flakes.push(flake(true));
    flakes.length = want;
  };

  // The snowman's clothes follow who stands on whom.
  const dress = () => {
    balls.forEach((ball) => {
      const head = Boolean(ball.on) && !ball.top;
      ball.el.classList.toggle('is-head', head);
      ball.el.classList.toggle('is-body', Boolean(ball.top) && !ball.top.top);
      ball.el.classList.toggle('is-hat', head && level(ball) === 3);
      ball.el.classList.toggle('is-under', Boolean(ball.top));
      ball.el.style.zIndex = String(level(ball));
    });
  };

  const remove = (ball) => {
    if (ball.on) ball.on.top = null;
    if (ball.top) {
      ball.top.on = null;
      ball.top.state = 'free';
    }
    if (rolling === ball) rolling = null;
    if (held?.ball === ball) held = null;
    ball.el.remove();
    balls.splice(balls.indexOf(ball), 1);
    dress();
  };

  let hint = null;
  const played = () => {
    try {
      localStorage.setItem('snow-hint', '1');
    } catch {
      // Private browsing: it is said again next time.
    }
    hint?.classList.remove('is-in');
  };

  const release = () => {
    const { ball, trail } = held;
    const now = performance.now();
    const end = trail[trail.length - 1];
    const from = trail.find((sample) => now - sample[0] < 110) ?? end;
    const span = Math.max(16, end[0] - from[0]) / 1000;
    let vx = (end[1] - from[1]) / span;
    let vy = (end[2] - from[2]) / span;
    const speed = Math.hypot(vx, vy);
    if (speed > 2600) {
      vx *= 2600 / speed;
      vy *= 2600 / speed;
    }
    ball.vx = vx;
    ball.vy = vy;
    ball.state = 'free';
    ball.el.classList.remove('is-held');
    held = null;
  };

  const make = (x, y, r) => {
    // The oldest ball, and whatever stands with it, makes room.
    if (balls.length >= MAX_BALLS) {
      let oldest = balls[0];
      while (oldest.on) oldest = oldest.on;
      for (let ball = oldest; ball; ball = ball.top) ball.state = 'melt';
    }
    const el = document.createElement('div');
    el.className = 'snowball';
    el.innerHTML = '<i class="snowball__tex"></i><i class="snowball__kit"></i><i class="snowball__face"></i>';
    const ball = { el, tex: el.firstChild, x, y, r, vx: 0, vy: 0, rot: 0, state: 'free', on: null, top: null, shift: 0, since: 0 };

    el.addEventListener('pointerdown', (event) => {
      if (held || ball.top || ball.state === 'melt') return;
      event.preventDefault();
      try {
        // Keeps the ball with a fast pointer; the window hears the rest either way.
        el.setPointerCapture(event.pointerId);
      } catch {
        // Not a live pointer (a scripted press).
      }
      if (ball.on) {
        ball.on.top = null;
        ball.on = null;
        dress();
      }
      if (rolling === ball) rolling = null;
      held = { ball, id: event.pointerId, dx: event.clientX - ball.x, dy: event.clientY - ball.y, tx: ball.x, ty: ball.y, trail: [[performance.now(), event.clientX, event.clientY]] };
      ball.state = 'held';
      el.classList.add('is-held');
    });
    // A held ball never starts a text selection or a drag in the page.
    el.addEventListener('mousedown', (event) => event.preventDefault());
    el.addEventListener('dragstart', (event) => event.preventDefault());

    field.append(el);
    balls.push(ball);
    played();
    return ball;
  };

  // Rolling along the ground: the ball turns, takes up the snow under it
  // and grows by it, more slowly the bigger it is.
  const roll = (ball, dx) => {
    const d = Math.abs(dx);
    if (!d) return;
    ball.rot += dx / ball.r;
    if (ball.r < MAX_R) ball.r = Math.min(MAX_R, ball.r + d * 0.03 * (1 - (0.7 * ball.r) / MAX_R));
    const from = Math.max(0, Math.floor((ball.x - ball.r * 0.6) / COL));
    const to = Math.min(heights.length - 1, Math.ceil((ball.x + ball.r * 0.6) / COL));
    for (let i = from; i <= to; i += 1) heights[i] = Math.max(2.5, heights[i] - d * 0.06);
  };

  const walls = (ball) => {
    if (ball.x < ball.r) {
      if (ball.vx < -650) puff(0, ball.y, 8, -ball.vx * 0.2);
      ball.x = ball.r;
      ball.vx *= -0.42;
    } else if (ball.x > W - ball.r) {
      if (ball.vx > 650) puff(W, ball.y, 8, ball.vx * 0.2);
      ball.x = W - ball.r;
      ball.vx *= -0.42;
    }
  };

  const stick = (ball, under) => {
    ball.on = under;
    under.top = ball;
    ball.state = 'stack';
    ball.shift = clamp(ball.x - under.x, -under.r * 0.16, under.r * 0.16);
    ball.vx = 0;
    ball.vy = 0;
    ball.rot = Math.atan2(Math.sin(ball.rot), Math.cos(ball.rot));
    puff(ball.x, under.y - under.r * TIGHT, 8, 130);
    dress();
    // A finished snowman: snow flies up around it.
    if (level(ball) === 3) {
      for (let i = 0; i < 5; i += 1) puff(under.x + (i - 2) * under.r * 0.7, ball.y, 7, 320);
    }
  };

  const letGo = () => {
    if (!rolling) return;
    rolling.state = 'ground';
    rolling.vx = clamp(mouse.vx, -900, 900);
    rolling = null;
  };

  const step = (ball, dt, now) => {
    if (ball.state === 'held') {
      const before = ball.x;
      ball.x = clamp(held.tx, ball.r, W - ball.r);
      const rest = sitY(ball);
      ball.y = Math.min(held.ty, rest);
      if (ball.y >= rest - 0.5) roll(ball, ball.x - before);
      else ball.rot += (ball.x - before) * 0.004;
    } else if (ball.state === 'roll') {
      const before = ball.x;
      ball.x = clamp(ball.x + (mouse.x - ball.x) * Math.min(1, dt * 16), ball.r, W - ball.r);
      roll(ball, ball.x - before);
      ball.vx = (ball.x - before) / dt;
      ball.y = sitY(ball);
    } else if (ball.state === 'free') {
      ball.vy += GRAVITY * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.rot += (ball.vx * dt) / ball.r / 2;
      walls(ball);
      for (const other of balls) {
        if (other === ball || other.state === 'held' || other.state === 'melt' || other.state === 'free') continue;
        const dx = ball.x - other.x;
        const dy = ball.y - other.y;
        const d = Math.hypot(dx, dy);
        const reach = (ball.r + other.r) * TIGHT;
        if (d >= reach || d === 0) continue;
        const settled = other.state === 'rest' || other.state === 'stack';
        // Coming down onto a ball no smaller than itself, it stays there.
        if (settled && !other.top && ball.vy > 0 && dy < 0 && ball.r <= other.r * 1.08 && Math.abs(dx) < other.r * 0.8 && level(other) < 3) {
          stick(ball, other);
          return;
        }
        const nx = dx / d;
        const ny = dy / d;
        ball.x = other.x + nx * reach;
        ball.y = other.y + ny * reach;
        const into = ball.vx * nx + ball.vy * ny;
        if (into < 0) {
          ball.vx -= 1.35 * into * nx;
          ball.vy -= 1.35 * into * ny;
          if (into < -500) puff(ball.x - nx * ball.r, ball.y - ny * ball.r, 6, -into * 0.2);
          if (other.state === 'rest' && !other.on && !other.top) {
            other.state = 'ground';
            other.vx = nx * into * 0.4;
          }
        }
      }
      const rest = sitY(ball);
      if (ball.y >= rest) {
        const hit = ball.vy;
        ball.y = rest;
        // Thrown down hard, it breaks up a little; a small one, altogether.
        if (hit > 1050) {
          puff(ball.x, ball.y + ball.r * 0.7, Math.round(10 + ball.r * 0.4), hit * 0.25);
          ball.r *= 0.84;
          if (ball.r < 7) {
            remove(ball);
            return;
          }
        }
        ball.vx *= 0.88;
        if (hit > 300) {
          ball.vy = -hit * 0.2;
        } else {
          ball.vy = 0;
          ball.state = 'ground';
        }
      }
    } else if (ball.state === 'ground') {
      const before = ball.x;
      ball.vx *= Math.exp(-2.4 * dt);
      ball.x += ball.vx * dt;
      walls(ball);
      roll(ball, ball.x - before);
      ball.y = sitY(ball);
      if (Math.abs(ball.vx) < 7) {
        ball.vx = 0;
        ball.state = 'rest';
        ball.since = now;
      }
    } else if (ball.state === 'rest') {
      ball.y = sitY(ball);
      // A ball left alone melts away in time; a snowman stays.
      if (!ball.on && !ball.top && now - ball.since > 50000) ball.state = 'melt';
    } else if (ball.state === 'stack') {
      ball.x = ball.on.x + ball.shift;
      ball.y = ball.on.y - (ball.on.r + ball.r) * TIGHT;
      ball.rot *= Math.exp(-8 * dt);
    } else if (ball.state === 'melt') {
      ball.r *= Math.exp(-3 * dt);
      if (ball.on) {
        ball.x = ball.on.x + ball.shift;
        ball.y = ball.on.y - (ball.on.r + ball.r) * TIGHT;
      } else {
        ball.y = sitY(ball);
      }
      if (ball.r < 2.5) remove(ball);
    }
  };

  // Balls on the ground do not pass through each other: a rolled or rolling
  // one pushes a loose one along; a snowman stands its ground.
  const jostle = () => {
    const low = balls.filter((ball) => ball.state === 'roll' || ball.state === 'ground' || ball.state === 'rest');
    for (let i = 0; i < low.length; i += 1) {
      for (let j = i + 1; j < low.length; j += 1) {
        const a = low[i];
        const b = low[j];
        const gap = (a.r + b.r) * 0.92 - Math.abs(b.x - a.x);
        if (gap <= 0) continue;
        const dir = b.x >= a.x ? 1 : -1;
        const push = (mover, by, sign) => {
          mover.x = clamp(mover.x + sign * gap, mover.r, W - mover.r);
          if (mover === rolling) return;
          mover.state = 'ground';
          mover.vx = by.vx;
        };
        if (a.top && b.top) continue;
        if (b.top || b === rolling) push(a, b, -dir);
        else if (a.top || a === rolling) push(b, a, dir);
        else if (Math.abs(a.vx) >= Math.abs(b.vx)) push(b, a, dir);
        else push(a, b, -dir);
      }
    }
  };

  const draw = (now, dt) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // The page scrolls under the snow, so the flakes shift with it a little,
    // the near ones most: the snow is in the page's air, not on the glass.
    const scrolled = clamp(window.scrollY - lastScroll, -160, 160);
    lastScroll = window.scrollY;
    gust *= Math.exp(-1.5 * dt);
    const wind = 14 * Math.sin(now * 0.00013) + gust;
    const brush = !coarse && now - mouse.at < 400;

    for (const f of flakes) {
      f.y += f.vy * dt - scrolled * (0.2 + 0.6 * f.z);
      f.x += (wind * (0.4 + f.z) + Math.sin(now * 0.001 * f.w + f.p) * f.sway) * dt;
      if (brush) {
        const dx = f.x - mouse.x;
        const dy = f.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 4900 && d2 > 1) {
          const d = Math.sqrt(d2);
          const shove = (70 - d) * 2.4 * dt;
          f.x += (dx / d) * shove;
          f.y += (dy / d) * shove;
        }
      }
      if (f.x < -6) f.x += W + 12;
      else if (f.x > W + 6) f.x -= W + 12;
      if (f.y < -12) f.y = -12;
      if (f.y > H - ground(f.x)) {
        // The near flakes add to the drift where they land.
        if (f.z > 0.45) {
          const i = clamp(Math.round(f.x / COL), 1, heights.length - 2);
          heights[i] = Math.min(cap, heights[i] + 0.6);
          heights[i - 1] = Math.min(cap, heights[i - 1] + 0.3);
          heights[i + 1] = Math.min(cap, heights[i + 1] + 0.3);
        }
        Object.assign(f, flake(false));
      }
      ctx.globalAlpha = 0.35 + f.z * 0.6;
      ctx.drawImage(sprite, f.x - f.r * 1.6, f.y - f.r * 1.6, f.r * 3.2, f.r * 3.2);
    }

    for (let i = puffs.length - 1; i >= 0; i -= 1) {
      const p = puffs[i];
      p.life -= dt * 1.5;
      if (p.life <= 0) {
        puffs.splice(i, 1);
        continue;
      }
      p.vy += GRAVITY * 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = p.life;
      ctx.drawImage(sprite, p.x - p.r * 1.6, p.y - p.r * 1.6, p.r * 3.2, p.r * 3.2);
    }

    // The drift rises when the snow starts, fills back in slowly where it
    // was rolled away, and is smoothed now and then so no step stays sharp.
    const rise = Math.min(1, (now - started) / 1800);
    const pace = Math.min(1, dt * (rise < 1 ? 5 : 0.25));
    const n = heights.length;
    for (let i = 0; i < n; i += 1) {
      const want = floor[i] * rise;
      if (heights[i] < want) heights[i] += (want - heights[i]) * pace;
    }
    if (count % 8 === 0) {
      for (let i = 1; i < n - 1; i += 1) heights[i] += (heights[i - 1] + heights[i + 1] - 2 * heights[i]) * 0.12;
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(-2, H + 2);
    ctx.lineTo(-2, H - heights[0]);
    for (let i = 1; i < n - 1; i += 1) {
      const x = i * COL;
      const y = H - heights[i];
      ctx.quadraticCurveTo(x, y, x + COL / 2, (y + H - heights[i + 1]) / 2);
    }
    ctx.lineTo(W + 2, H - heights[n - 1]);
    ctx.lineTo(W + 2, H + 2);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 165, 195, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (dt <= 0) return;
    count += 1;

    // Held back by a slow device, the snow thins out instead of stuttering.
    if (dt > 0.03) slow += 1;
    if (count % 120 === 0) {
      if (slow > 40 && flakes.length > 24) flakes.length = Math.max(24, Math.round(flakes.length * 0.7));
      slow = 0;
    }

    [...balls].forEach((ball) => step(ball, dt, now));
    jostle();
    draw(now, dt);
    balls.forEach((ball) => {
      ball.el.style.transform = `translate3d(${(ball.x - 50).toFixed(1)}px, ${(ball.y - 50).toFixed(1)}px, 0) scale(${(ball.r / 50).toFixed(3)})`;
      ball.tex.style.transform = `rotate(${ball.rot.toFixed(3)}rad)`;
    });
  };

  // A held ball follows its pointer, and is thrown as it is let go.
  on(window, 'pointermove', (event) => {
    if (!held || event.pointerId !== held.id) return;
    held.tx = event.clientX - held.dx;
    held.ty = event.clientY - held.dy;
    held.trail.push([performance.now(), event.clientX, event.clientY]);
    if (held.trail.length > 10) held.trail.shift();
  }, { passive: true });
  const up = (event) => {
    if (held && event.pointerId === held.id) release();
  };
  on(window, 'pointerup', up);
  on(window, 'pointercancel', up);

  // A mouse along the drift: its sideways speed stirs the air, and a sweep
  // through the snow gathers a ball that follows it until the pointer lifts.
  on(window, 'pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const now = performance.now();
    const fresh = now - mouse.at < 120;
    const dx = fresh ? event.clientX - mouse.x : 0;
    if (fresh) {
      gust = clamp(gust + dx * 0.5, -140, 140);
      mouse.vx = (dx / Math.max(1, now - mouse.at)) * 1000;
    }
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.at = now;
    if (held || event.buttons) {
      travel = 0;
      return;
    }
    // A window open over the page (the market game's) is not the drift.
    const covered = Boolean(event.target.closest?.('dialog'));
    if (rolling) {
      if (covered || event.clientY < H - 110 - rolling.r * 2) letGo();
      return;
    }
    if (covered || event.clientY < H - ground(event.clientX) - 20) {
      travel = 0;
      return;
    }
    const near = balls.find((ball) => ball.state === 'rest' && !ball.on && !ball.top && Math.abs(ball.x - event.clientX) < ball.r + 6);
    if (near) {
      near.state = 'roll';
      rolling = near;
      travel = 0;
      return;
    }
    travel += Math.abs(dx);
    if (travel > 56) {
      travel = 0;
      rolling = make(event.clientX, H - ground(event.clientX), MIN_R * 0.8);
      rolling.state = 'roll';
      puff(event.clientX, H - ground(event.clientX), 6, 110);
    }
  }, { passive: true });
  on(document.documentElement, 'mouseleave', letGo);

  // A tap or click on the drift packs a ball there, where nothing else
  // would have answered the click. A window over the page, and its
  // backdrop, are not the drift.
  on(window, 'click', (event) => {
    if (event.target.closest?.('a, button, input, textarea, select, label, summary, dialog, .snowfield')) return;
    const top = H - ground(event.clientX);
    if (event.clientY < top - 12) return;
    const ball = make(event.clientX, top - 6, MIN_R);
    ball.vy = -420;
    ball.vx = (Math.random() - 0.5) * 90;
    puff(event.clientX, top, 8, 150);
  });

  on(window, 'resize', resize);
  resize();
  frame = requestAnimationFrame(tick);

  // How to play, said once, on the home page's first screen, to someone who
  // has not made a ball yet. It goes after a moment, or at the first scroll.
  const top = document.getElementById('top');
  let told = true;
  try {
    told = !top || top.getBoundingClientRect().bottom < window.innerHeight / 2 || Boolean(localStorage.getItem('snow-hint') || sessionStorage.getItem('snow-hint'));
    if (!told) sessionStorage.setItem('snow-hint', '1');
  } catch {
    // Without storage the hint is skipped: better silent than said on every page.
  }
  if (!told) {
    hint = document.createElement('p');
    hint.className = 'snow-hint';
    hint.setAttribute('role', 'status');
    const words = document.createElement('span');
    words.textContent = coarse
      ? 'Tap the snow to make a snowball.'
      : 'Sweep the snow to roll a snowball.';
    hint.append(words);
    document.body.append(hint);
    // On a phone the hero's pitch and buttons are where the hint would sit:
    // it goes above whichever of them it would cover, lowest first.
    const clear = () => {
      const box = words.getBoundingClientRect();
      const gap = 10 - (parseFloat(getComputedStyle(hint).translate.split(' ')[1]) || 0); // it rises as it comes in
      let up = 0;
      [...document.querySelectorAll('#top .hero__lede, #top .hero__proof, #top .hero__actions')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.height && r.right > box.left && r.left < box.right)
        .sort((a, b) => b.bottom - a.bottom)
        .forEach((r) => {
          if (r.bottom > box.top - up && r.top < box.bottom - up) up = box.bottom - r.top + gap;
        });
      if (up && box.top - up > 60) hint.style.bottom = `${parseFloat(getComputedStyle(hint).bottom) + up}px`;
    };
    const from = window.scrollY;
    let gone = false;
    on(window, 'scroll', () => {
      if (gone || Math.abs(window.scrollY - from) < 8) return;
      gone = true;
      hint.classList.remove('is-in');
    }, { passive: true });
    // On a page that has just opened, the ink's own sweep over the portrait
    // (helmet.js) comes first, and is gone about ten seconds in.
    const wait = performance.now() < 10500 ? 10500 : 2600;
    timers.push(setTimeout(() => {
      if (balls.length || gone) return;
      clear();
      hint.classList.add('is-in');
    }, wait));
    timers.push(setTimeout(() => hint.classList.remove('is-in'), wait + 4200));
  }

  return () => {
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    off.abort();
    canvas.remove();
    field.remove();
    hint?.remove();
  };
}
