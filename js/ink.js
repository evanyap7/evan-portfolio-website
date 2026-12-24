// Liquid ink that shows a picture. A small fluid simulation (stable fluids on
// a coarse grid) carries ink around a canvas, and the picture is drawn only
// where there is ink. It knows nothing about the hero: helmet.js tells it where
// to lay ink. Raw WebGL2, because it is a handful of full-screen passes and the
// hero should not wait for three.js.
//
// Lengths in here are in canvas widths, with y pointing up as WebGL has it.
// Callers use fractions of the canvas from its top left, y down.

import { createGovernor, startingLevel } from './perf.js';

export const PARAMS = {
  // Wide, so one pass over the face shows the mask from brow to chin: a thin
  // trail showed only a strip of it.
  radius: 0.11, // splat radius across the motion, as a share of the canvas's width
  stretch: 1.6, // how much longer a splat is along the motion
  strength: 1.8, // ink laid per splat: more lasts longer
  push: 6, // velocity (widths a second) per width of pointer move
  fade: 0.985, // share of the ink kept per step: gone about 2.5 s after the pointer rests
  drag: 0.97, // share of the velocity kept per step
  curl: 22, // how hard the small swirls are kept alive
  cut: 0.22, // ink at which the picture shows
  soft: 0.05, // half the width of that cut, in ink
  grain: 0.015, // roughness of the cut, in ink
  rim: 0.5, // how strong the pale line on the edge is
  rimColour: [0.78, 0.93, 1],
  gap: 0.012, // longest move laid as one splat, in widths
};

const STEP = 1 / 60; // seconds of flow per step
const MAX_STEPS = 4; // steps a frame may catch up, so a slow machine slows the ink and not the page
const MAX_PIXELS = 1.6e6;
const MAX_SPLITS = 200; // splats one move may be split into
const REACH = 2.8; // radii at which a splat has faded to nothing, so only this much of the grid is drawn
const BLOOM = 0.5; // widths a second a still blot opens at, or it would be a disc that just fades

const LEVELS = [
  { ratio: 2, sim: 128, dye: 256, iterations: 8 },
  { ratio: 1.5, sim: 128, dye: 256, iterations: 8 },
  { ratio: 1, sim: 96, dye: 192, iterations: 6 },
  { ratio: 0.75, sim: 64, dye: 128, iterations: 4 },
];

// Shaders ------------------------------------------------------------

// Every pass draws one rectangle: the whole target, or the part a splat touches.
const VERTEX = `#version 300 es
uniform vec4 area;
out vec2 uv;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = mix(area.xy, area.zw, corner);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 result;
`;

const FRAGMENTS = {
  splat: `
uniform vec2 centre, along, inverse, value;
uniform float aspect;
void main() {
  vec2 d = (uv - centre) * vec2(1.0, aspect);
  vec2 k = vec2(dot(d, along), dot(d, vec2(-along.y, along.x))) * inverse;
  result = vec4(value * exp(-dot(k, k)), 0.0, 1.0);
}`,
  // A blot opens outwards, unevenly so it does not stay a circle. It replaces
  // the velocity under it (alpha is the share), so repeated blots cannot build up.
  bloom: `
uniform vec2 centre, inverse;
uniform float aspect, speed;
void main() {
  vec2 k = (uv - centre) * vec2(1.0, aspect) * inverse;
  float turn = atan(k.y, k.x);
  float lobes = 0.7 + 0.3 * sin(turn * 3.0 + centre.x * 40.0) + 0.2 * sin(turn * 5.0 - centre.y * 40.0);
  float share = exp(-dot(k, k) * 0.7);
  result = vec4(k * speed * lobes, 0.0, share);
}`,
  advect: `
uniform sampler2D velocity, source;
uniform float aspect, dt, keep;
void main() {
  vec2 from = uv - dt * texture(velocity, uv).xy / vec2(1.0, aspect);
  result = texture(source, from) * keep;
}`,
  curl: `
uniform sampler2D velocity;
uniform vec2 cell;
void main() {
  float l = texture(velocity, uv - vec2(cell.x, 0.0)).y;
  float r = texture(velocity, uv + vec2(cell.x, 0.0)).y;
  float b = texture(velocity, uv - vec2(0.0, cell.y)).x;
  float t = texture(velocity, uv + vec2(0.0, cell.y)).x;
  result = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
}`,
  // Pushes each swirl back towards its own middle, which a coarse grid blurs away.
  swirl: `
uniform sampler2D velocity, curls;
uniform vec2 cell;
uniform float amount;
void main() {
  float l = abs(texture(curls, uv - vec2(cell.x, 0.0)).x);
  float r = abs(texture(curls, uv + vec2(cell.x, 0.0)).x);
  float b = abs(texture(curls, uv - vec2(0.0, cell.y)).x);
  float t = abs(texture(curls, uv + vec2(0.0, cell.y)).x);
  vec2 uphill = vec2(r - l, t - b);
  uphill /= length(uphill) + 1e-4;
  vec2 force = vec2(uphill.y, -uphill.x) * texture(curls, uv).x * amount;
  result = vec4(clamp(texture(velocity, uv).xy + force, -4.0, 4.0), 0.0, 1.0);
}`,
  divergence: `
uniform sampler2D velocity;
uniform vec2 cell;
void main() {
  float l = texture(velocity, uv - vec2(cell.x, 0.0)).x;
  float r = texture(velocity, uv + vec2(cell.x, 0.0)).x;
  float b = texture(velocity, uv - vec2(0.0, cell.y)).y;
  float t = texture(velocity, uv + vec2(0.0, cell.y)).y;
  result = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`,
  pressure: `
uniform sampler2D pressure, spread;
uniform vec2 cell;
void main() {
  float l = texture(pressure, uv - vec2(cell.x, 0.0)).x;
  float r = texture(pressure, uv + vec2(cell.x, 0.0)).x;
  float b = texture(pressure, uv - vec2(0.0, cell.y)).x;
  float t = texture(pressure, uv + vec2(0.0, cell.y)).x;
  result = vec4((l + r + b + t - texture(spread, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
  gradient: `
uniform sampler2D pressure, velocity;
uniform vec2 cell;
void main() {
  float l = texture(pressure, uv - vec2(cell.x, 0.0)).x;
  float r = texture(pressure, uv + vec2(cell.x, 0.0)).x;
  float b = texture(pressure, uv - vec2(0.0, cell.y)).x;
  float t = texture(pressure, uv + vec2(0.0, cell.y)).x;
  result = vec4(texture(velocity, uv).xy - 0.5 * vec2(r - l, t - b), 0.0, 1.0);
}`,
  copy: `
uniform sampler2D source;
void main() { result = texture(source, uv); }`,
  show: `
uniform sampler2D ink, picture;
uniform float cut, soft, grain, rim, detail, dense, bare;
uniform vec3 rimColour;
float speck(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z) * 2.0 - 1.0;
}
// A cubic blend of the grid in four reads. The plain blend has a crease at every
// cell, and the hard cut below turns those creases into streaks.
float smoothInk() {
  vec2 size = vec2(textureSize(ink, 0));
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  vec2 g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = (floor(p) - 0.5 + w1 / (w0 + w1)) / size;
  vec2 b = (floor(p) + 1.5 + w3 / (w2 + w3)) / size;
  vec2 far = w2 + w3;
  return mix(mix(texture(ink, a).x, texture(ink, vec2(b.x, a.y)).x, far.x),
    mix(texture(ink, vec2(a.x, b.y)).x, texture(ink, b).x, far.x), far.y);
}
void main() {
  result = vec4(0.0);
  // Most of the canvas is dry, and stops here before it costs anything.
  if (texture(ink, uv).x <= max(cut - soft - grain, 0.0) * 0.5) return;
  float depth = smoothInk();
  float slope = length(vec2(dFdx(depth), dFdy(depth))) * dense; // change in ink per CSS pixel
  // Old ink lies nearly flat, where the same cut would be a wide sandy smear.
  // So the edge is also held to a few pixels, and stays a hard line as it drains.
  float give = clamp(slope * 3.0, 1e-3, max(soft, 1e-3));
  // The grain fades out with the ink, so it can never show on dry canvas.
  depth += speck(gl_FragCoord.xy) * min(grain, slope * 1.5) * min(depth / cut, 1.0);
  float low = max(cut - give, 1e-3);
  float high = cut + give;
  float mask = smoothstep(low, high, depth);
  if (mask <= 0.0) return;
  // The mip level is given: after an early return it cannot be worked out here.
  vec4 suit = max(textureLod(picture, uv, detail), vec4(bare));
  float edge = 1.0 - smoothstep(high, high + min(soft * 3.0, slope * 6.0) + 1e-3, depth);
  // Mixed towards the picture's own alpha, so the rim stays on the picture.
  result = vec4(mix(suit.rgb, rimColour * suit.a, edge * rim), suit.a) * mask;
}`,
};

// Helpers ------------------------------------------------------------

// All the shaders are handed over before any is asked about, so the driver can
// compile them side by side.
function buildPrograms(gl) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const made = Object.entries(FRAGMENTS).map(([name, source]) => {
    const fragment = compile(gl.FRAGMENT_SHADER, HEAD + source);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    return { name, program, fragment };
  });
  const programs = {};
  for (const { name, program, fragment } of made) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`ink ${name}: ${gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(program)}`);
    }
    gl.deleteShader(fragment); // kept alive by its program until that goes
    const at = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i += 1) {
      const { name: uniform } = gl.getActiveUniform(program, i);
      at[uniform] = gl.getUniformLocation(program, uniform);
    }
    programs[name] = { program, at };
  }
  gl.deleteShader(vertex);
  return programs;
}

function createGrid(gl, format, width, height) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, format.internal, width, height, 0, format.layout, gl.HALF_FLOAT, null);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { texture, target, width, height };
}

function freeGrid(gl, grid) {
  gl.deleteTexture(grid.texture);
  gl.deleteFramebuffer(grid.target);
}

// The narrowest half-float format this machine can draw into, or null.
function drawableFormat(gl, choices) {
  for (const format of choices) {
    const grid = createGrid(gl, format, 4, 4);
    const usable = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    freeGrid(gl, grid);
    if (usable) return format;
  }
  return null;
}

function uploadPicture(gl, image) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

// The engine ---------------------------------------------------------

// Null means the ink cannot run here, and the caller keeps what it had.
export function createInk(options) {
  try {
    return start(options);
  } catch {
    return null;
  }
}

function start({ canvas, image, onRest, onLost, params }) {
  if (!image.naturalWidth) return null;
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false,
  });
  if (!gl || gl.isContextLost()) return null;
  // Either one makes half-float grids drawable; without them there is no flow.
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const wide = { internal: gl.RGBA16F, layout: gl.RGBA };
  const one = drawableFormat(gl, [{ internal: gl.R16F, layout: gl.RED }, wide]);
  const two = drawableFormat(gl, [{ internal: gl.RG16F, layout: gl.RG }, wide]);
  if (!one || !two) return null;

  const programs = buildPrograms(gl);
  const picture = uploadPicture(gl, image);
  gl.bindVertexArray(gl.createVertexArray()); // empty: the corners come from the vertex's number

  const live = { ...PARAMS, ...params };
  live.rimColour = [...live.rimColour];

  // A screen that cannot show the sharper rungs has them left out, so a step
  // down is always a real one.
  const screen = window.devicePixelRatio || 1;
  const rungs = LEVELS.map((level) => ({ ...level, ratio: Math.min(level.ratio, screen) }))
    .filter((level, i, all) => !i || level.ratio !== all[i - 1].ratio || level.sim !== all[i - 1].sim);
  let level = rungs[startingLevel(rungs)];

  let grids = null; // each of ink, velocity and pressure is a pair: [now, next]
  let aspect = 1; // the canvas's height in widths
  let queue = []; // splats waiting for the next frame
  let peak = 0; // the strongest ink there can be anywhere
  let frame = 0;
  let last = 0;
  let owed = 0; // seconds of flow not yet stepped
  let dead = false;

  // Drawing ----------------------------------------------------------

  const use = (name, textures = {}) => {
    const { program, at } = programs[name];
    gl.useProgram(program);
    Object.entries(textures).forEach(([uniform, grid], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, grid.texture);
      gl.uniform1i(at[uniform], unit);
    });
    return at;
  };

  const draw = (at, grid, area = [0, 0, 1, 1]) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, grid ? grid.target : null);
    gl.viewport(0, 0, grid ? grid.width : canvas.width, grid ? grid.height : canvas.height);
    gl.uniform4f(at.area, ...area);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const wipe = (grid) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, grid ? grid.target : null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };

  const everyGrid = () => [...grids.ink, ...grids.velocity, ...grids.pressure, grids.curls, grids.spread];

  // One splat, in widths with y up. `move` is its share of the pointer's move.
  const lay = (x, y, moveX, moveY, long, across) => {
    const length = Math.hypot(moveX, moveY);
    const cos = length ? moveX / length : 1;
    const sin = length ? moveY / length : 0;
    const reachX = REACH * Math.hypot(long * cos, across * sin);
    const reachY = (REACH * Math.hypot(long * sin, across * cos)) / aspect;
    const area = [x - reachX, y - reachY, x + reachX, y + reachY];

    gl.enable(gl.BLEND);
    let at = use('splat');
    gl.uniform1f(at.aspect, aspect);
    gl.uniform2f(at.centre, x, y);
    gl.uniform2f(at.along, cos, sin);
    gl.uniform2f(at.inverse, 1 / long, 1 / across);
    // Ink takes the greater of the two, so a resting pointer cannot fill a puddle.
    gl.blendEquation(gl.MAX);
    gl.uniform2f(at.value, live.strength, 0);
    draw(at, grids.ink[0], area);
    gl.blendEquation(gl.FUNC_ADD);
    if (length) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform2f(at.value, moveX * live.push, moveY * live.push);
    } else {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      at = use('bloom');
      gl.uniform1f(at.aspect, aspect);
      gl.uniform2f(at.centre, x, y);
      gl.uniform2f(at.inverse, 1 / long, 1 / across);
      // A bigger blot opens in proportion, so it keeps its shape.
      gl.uniform1f(at.speed, (BLOOM * across) / PARAMS.radius);
    }
    draw(at, grids.velocity[0], area);
    gl.disable(gl.BLEND);
  };

  // Lays the waiting splats. Returns whether there were any.
  const flush = () => {
    if (!queue.length) return false;
    for (const { u, v, du, dv, size } of queue) {
      const moveX = du;
      const moveY = -dv * aspect;
      const length = Math.hypot(moveX, moveY);
      const gap = Math.max(live.gap, 1e-3);
      const parts = Math.min(Math.max(Math.ceil(length / gap), 1), MAX_SPLITS);
      const across = Math.max(live.radius * size, 1e-4);
      // A crawl is nearly round: a hand trembling in place would otherwise flick long splats about.
      const long = across * (1 + (live.stretch - 1) * Math.min(length / gap, 1));
      for (let i = 1; i <= parts; i += 1) {
        const back = 1 - i / parts;
        lay(u - du * back, 1 - v + dv * back, moveX / parts, moveY / parts, long, across);
      }
    }
    queue = [];
    peak = Math.max(peak, live.strength);
    return true;
  };

  const step = () => {
    const { ink, velocity, pressure, curls, spread } = grids;
    const cell = [1 / velocity[0].width, 1 / velocity[0].height];

    let at = use('advect', { velocity: velocity[0], source: velocity[0] });
    gl.uniform1f(at.aspect, aspect);
    gl.uniform1f(at.dt, STEP);
    gl.uniform1f(at.keep, live.drag);
    draw(at, velocity[1]);
    velocity.reverse();

    if (live.curl > 0) {
      at = use('curl', { velocity: velocity[0] });
      gl.uniform2f(at.cell, ...cell);
      draw(at, curls);
      at = use('swirl', { velocity: velocity[0], curls });
      gl.uniform2f(at.cell, ...cell);
      gl.uniform1f(at.amount, live.curl * STEP);
      draw(at, velocity[1]);
      velocity.reverse();
    }

    at = use('divergence', { velocity: velocity[0] });
    gl.uniform2f(at.cell, ...cell);
    draw(at, spread);
    // Starts from the last step's pressure, so a few passes are enough.
    for (let i = 0; i < level.iterations; i += 1) {
      at = use('pressure', { pressure: pressure[0], spread });
      gl.uniform2f(at.cell, ...cell);
      draw(at, pressure[1]);
      pressure.reverse();
    }
    at = use('gradient', { pressure: pressure[0], velocity: velocity[0] });
    gl.uniform2f(at.cell, ...cell);
    draw(at, velocity[1]);
    velocity.reverse();

    at = use('advect', { velocity: velocity[0], source: ink[0] });
    gl.uniform1f(at.aspect, aspect);
    gl.uniform1f(at.dt, STEP);
    gl.uniform1f(at.keep, live.fade);
    draw(at, ink[1]);
    ink.reverse();
    // Moving ink about never makes it stronger, so the peak only fades.
    peak *= live.fade;
  };

  // `bare` draws the ink itself, as if the picture were solid.
  const show = (bare = 0) => {
    const at = use('show', { ink: grids.ink[0], picture: { texture: picture } });
    gl.uniform1f(at.cut, live.cut);
    gl.uniform1f(at.soft, live.soft);
    gl.uniform1f(at.grain, live.grain);
    gl.uniform1f(at.rim, live.rim);
    gl.uniform1f(at.bare, bare);
    gl.uniform1f(at.dense, canvas.width / (canvas.clientWidth || 1));
    // Half a level sharper than exact, which would soften the picture.
    gl.uniform1f(at.detail, Math.max(Math.log2(image.naturalWidth / canvas.width) - 0.5, 0));
    gl.uniform3f(at.rimColour, ...live.rimColour);
    draw(at, null);
  };

  // Size -------------------------------------------------------------

  // New grids take over what the old ones held, so ink on screen survives a
  // resize or a step down in quality.
  const carry = (format, width, height, old) => {
    const pair = [createGrid(gl, format, width, height), createGrid(gl, format, width, height)];
    pair.forEach(wipe);
    if (old) {
      draw(use('copy', { source: old[0] }), pair[0]);
      old.forEach((grid) => freeGrid(gl, grid));
    }
    return pair;
  };

  const fit = () => {
    const wide = canvas.clientWidth || 1;
    const tall = canvas.clientHeight || 1;
    const ratio = Math.min(level.ratio, Math.sqrt(MAX_PIXELS / (wide * tall)));
    const width = Math.max(1, Math.floor(wide * ratio));
    const height = Math.max(1, Math.floor(tall * ratio));
    // Setting either clears the canvas, even to the same number.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    aspect = tall / wide;
    const simTall = Math.min(Math.max(Math.round(level.sim * aspect), 8), 512);
    const dyeTall = Math.min(Math.max(Math.round(level.dye * aspect), 8), 1024);
    if (grids && grids.velocity[0].width === level.sim && grids.velocity[0].height === simTall) return;
    const old = grids;
    grids = {
      ink: carry(one, level.dye, dyeTall, old?.ink),
      velocity: carry(two, level.sim, simTall, old?.velocity),
      pressure: carry(one, level.sim, simTall, old?.pressure),
      curls: createGrid(gl, one, level.sim, simTall),
      spread: createGrid(gl, one, level.sim, simTall),
    };
    if (old) [old.curls, old.spread].forEach((grid) => freeGrid(gl, grid));
  };

  // The loop ---------------------------------------------------------

  const governor = createGovernor(rungs, {
    level: rungs.indexOf(level),
    onLevel: (next) => {
      level = next;
      fit();
    },
  });

  const halt = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    queue = [];
    peak = 0;
  };

  const rest = () => {
    const was = frame !== 0;
    halt();
    if (dead) return;
    everyGrid().forEach(wipe);
    wipe(null);
    if (was) onRest?.();
  };

  const loop = (now) => {
    frame = requestAnimationFrame(loop);
    const gap = last ? now - last : 0;
    last = now;
    if (gap) governor.note(gap);
    let changed = flush();
    owed = Math.min(owed + gap / 1000, MAX_STEPS * STEP);
    // The small allowance keeps a 60 Hz screen, whose frames are a hair under a step, at one step each.
    while (owed > STEP * 0.98) {
      step();
      owed = Math.max(owed - STEP, 0);
      changed = true;
    }
    if (peak <= Math.max(live.cut - live.soft - live.grain, 1e-3)) rest();
    else if (changed) show(); // a frame between steps keeps the picture already there
  };

  const lost = () => {
    if (dead) return;
    dead = true;
    halt();
    onLost?.();
  };
  canvas.addEventListener('webglcontextlost', lost);

  fit();
  // Drivers finish a shader the first time it draws. That is done here, on
  // ink nobody sees, or the first stroke would stutter.
  lay(0.5, 0.5, 0.01, 0, 0.1, 0.1);
  lay(0.5, 0.5, 0, 0, 0.1, 0.1);
  step();
  show();
  rest();

  return {
    splat(u, v, du = 0, dv = 0, size = 1) {
      if (dead) return;
      queue.push({ u, v, du, dv, size });
      if (frame) return;
      last = 0;
      owed = STEP; // the first frame flows too
      frame = requestAnimationFrame(loop);
    },
    resize() {
      if (dead) return;
      fit();
      if (frame) show();
    },
    at(u, v) {
      if (dead || !frame || !(u >= 0 && u < 1 && v >= 0 && v < 1)) return 0;
      flush();
      const x = Math.floor(u * canvas.width);
      const y = canvas.height - 1 - Math.floor(v * canvas.height);
      // The picture may be clear here (the suit's is, beside the helmet), so
      // this reads how far the ink uncovers it, then puts the real frame back.
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, 1, 1);
      show(1);
      gl.disable(gl.SCISSOR_TEST);
      const pixel = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      show();
      return pixel[3] / 255;
    },
    stop: rest,
    destroy() {
      if (dead) return;
      canvas.removeEventListener('webglcontextlost', lost);
      halt();
      wipe(null);
      everyGrid().forEach((grid) => freeGrid(gl, grid));
      Object.values(programs).forEach(({ program }) => gl.deleteProgram(program));
      gl.deleteTexture(picture);
      dead = true;
    },
    get running() {
      return frame !== 0;
    },
    params: live,
  };
}
