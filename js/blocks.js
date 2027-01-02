// The portrait as a relief of blocks, which turn to armour under the pointer.
//
// Every block is one box of an instanced mesh, and all the graphics card is told
// about it from frame to frame is one number: how far it is toward armour. The
// turning, lifting, drifting and glowing are worked out from that number in the
// vertex shader. Nothing is drawn while nothing changes.
//
// Lengths are in cells of the grid (js/blocks-grid.js). The camera stands where
// the canvas is exactly as tall as the grid, so a block at rest covers the same
// place on the page as its cells do in the picture, whatever its depth.

import * as THREE from 'three';
import { CUT, GRID, LAYER_FILES, armour, buildCells, tone } from './blocks-grid.js';
import { createGovernor, startingLevel } from './perf.js';

const { cols, rows, head, person } = GRID;
const RELIEF = 1.4 * head.w;      // how far the nearest point stands out from the furthest
const FORWARD = 0.05 * head.w;    // how far the armour stands in front of the person
const GAP = 0.15;                 // between blocks, as a share of a block
const PIVOT = { x: head.x + head.w / 2, y: head.y + head.h, z: 0.55 * RELIEF }; // the chin
const VIEW = 24;                  // the camera's field of view, in degrees
const DISTANCE = rows / 2 / Math.tan(THREE.MathUtils.degToRad(VIEW / 2));
const YAW = THREE.MathUtils.degToRad(12);
const PITCH = THREE.MathUtils.degToRad(6);

const REACH = 0.18 * person.h;    // the radius of the armour around the pointer
const FALL = 0.6;                 // seconds for armour to recede
const WAVE = { every: 7, takes: 2.6, lift: 0.1 * head.w };
const LEVELS = [2, 1.5, 1];       // pixel ratios, best first

// Local contrast: how much further each block's brightness moves from that of the
// blocks around it. This is what keeps the eyes and the teeth at this size.
const CONTRAST = 0.9;
// It is stronger across the eyes, which otherwise read as nearly closed. The band
// is in shares of the height of the head's box.
const EYES = { top: 0.38, bottom: 0.5, gain: 1.25 };
// The white collar shows in the head's box from this share of its height down.
const COLLAR = 0.92;

// The canvas around the person's picture, in shares of that picture's box. The
// caller's CSS must place it so.
const CANVAS = { left: 0.15, top: 0.12, width: 1.4, height: 1.12 };

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;

const number = (value) => value.toFixed(8); // as GLSL wants it, with a point

const vertexShader = /* glsl */`
attribute vec4 aPerson, aSuit; // colour, and how much of its cell the block fills
attribute vec4 aDepth;         // the front of each, then how far back each reaches
attribute vec4 aTilt;          // the slope of the surface there, for each
attribute float aSeed, aArmour;
uniform float uWave, uDrift;
varying vec3 vColor, vFacing;
varying vec2 vFace;
varying float vSuit, vFront, vGlow, vWave;
const float PI = 3.14159265;
const float HEAD = ${number(head.w)};

void main() {
  float side = instanceMatrix[0].x;
  vec2 place = instanceMatrix[3].xy;
  float r1 = aSeed, r2 = fract(r1 * 57.31), r3 = fract(r1 * 191.7);
  float isPerson = step(.001, aPerson.w), isSuit = step(.001, aSuit.w);

  // Each block turns at a moment of its own, so neighbours are at different
  // stages and the edge of the armour is a swarm rather than a line.
  float start = .08 + r1 * .5;
  float done = smoothstep(start, start + .34, aArmour);
  float flip = isSuit * done;
  float suit = mix(1., step(.5, flip), isPerson);
  float band = smoothstep(0., .4, aArmour) * (1. - smoothstep(.6, 1., aArmour));
  float edgeOn = sin(flip * PI);

  // From half way it comes round from the other side: the same look as a half
  // turn, with no back to draw. A block that is only armour grows without turning.
  float angle = isPerson * (flip < .5 ? flip : flip - 1.) * PI;
  float size = mix(aSuit.w * flip, mix(aPerson.w * mix(1. - done, 1., isSuit), aSuit.w, step(.5, flip)), isPerson);
  float filled = size;
  float back = mix(mix(aDepth.z, aDepth.w, flip), side, max(edgeOn, band));

  // A shallow wave of lifted blocks, from the lower left to the upper right.
  float along = (dot(place - vec2(${number(PIVOT.x - cols / 2)}, ${number(rows / 2 - PIVOT.y)}), vec2(.45, .9)) / HEAD - mix(-2.7, 2.1, uWave)) / .2;
  float wave = step(0., uWave) * exp(-along * along) * (1. - band);

  float front = mix(aDepth.x, aDepth.y, flip);
  // The blocks further back are made larger and set further out by as much as
  // distance shrinks them, so at rest each one covers its own cells.
  float near = 1. - front * ${number(1 / DISTANCE)};
  float lift = edgeOn * side * 2.2 + band * (.3 + .7 * r2) * .05 * HEAD + wave * ${number(WAVE.lift)}
    - (1. - isPerson) * (1. - flip) * side * 3.;
  vec2 drift = uDrift * band * side * vec2((r2 - .5) * 5.5, (r3 - .5) * 5.5 + r3 * 1.5);
  size *= (1. - .18 * edgeOn) * (1. - band * (.05 + .45 * r3)) * (1. - .16 * wave);

#ifdef TILE
  // Behind each block, as wide as its cells and in the ground's colour.
  vec3 p = vec3(position.xy * side * near * 1.02 * step(.6, filled), -.7 * side);
  vec3 middle = vec3(place * near, front + min(lift, 0.));
#else
  vec3 p = position * vec3(vec2(side * near * ${number(1 - GAP)} * size), back * step(.0001, size));
  vec3 middle = vec3((place + drift) * near, front + lift - back * .5);
#endif
  vec3 n = normal;
  vFront = step(.5, n.z);
  if (vFront > .5) n = normalize(vec3(mix(aTilt.xy, aTilt.zw, suit) + (vec2(r2, r3) - .5) * band * 1.6, 1.));
#ifndef TILE
  float c = cos(angle), s = sin(angle);
  p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
#endif
  vFacing = mat3(modelMatrix) * n;
  vColor = mix(aPerson.rgb, aSuit.rgb, suit);
  vSuit = suit;
  vGlow = band * (.35 + .65 * max(edgeOn, r2 * r2));
  vWave = wave;
  vFace = uv - .5;
  middle.xy -= vec2(${number(PIVOT.x - cols / 2)}, ${number(rows / 2 - PIVOT.y)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(middle + p, 1.);
}`;

const fragmentShader = /* glsl */`
uniform float uBevel;
uniform vec3 uGround, uGlow;
varying vec3 vColor, vFacing;
varying vec2 vFace;
varying float vSuit, vFront, vGlow, vWave;

void main() {
#ifdef TILE
  gl_FragColor = vec4(uGround, 1.);
#else
  vec3 n = normalize(vFacing), key = normalize(vec3(-.45, .6, .75));
  float lit = max(dot(n, key), 0.), rim = max(dot(n, normalize(vec3(.9, .15, .25))), 0.);
  float shine = pow(max(dot(n, normalize(key + vec3(0., 0., 1.))), 0.), 22.);
  vec3 person = vColor * (.5 + .68 * lit) + vec3(.01, .1, .22) * rim * .45 + vec3(0., .006, .016);
  vec3 deep = max(mix(vec3(dot(vColor, vec3(.2126, .7152, .0722))), vColor, 1.12), 0.);
  vec3 suit = deep * (.5 + .5 * lit + .2 * rim) + vColor * shine * .18;
  // The sides are darker than the front, so each block reads as a solid.
  vec3 c = mix(person, suit, vSuit) * mix(mix(.42, .5, vSuit), 1., vFront);
  // A light upper left edge and a dark lower right one.
  float light = max(smoothstep(.3, .46, vFace.y), smoothstep(.3, .46, -vFace.x));
  float dark = max(smoothstep(.3, .46, -vFace.y), smoothstep(.3, .46, vFace.x));
  c *= 1. + vFront * uBevel * (.35 * light * (1. - dark) - .4 * dark);
  c = mix(c, uGlow, min(vGlow * 1.25, .95) * (.35 + .65 * vFront));
  c += (c * .7 + vec3(0., .035, .07)) * vWave * (.4 + .6 * vFront);
  c = clamp(c, 0., 1.);
  gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)), 1.);
#endif
}`;

// The layers' pixels, one per cell. Rejects when one does not load.
async function readLayers() {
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
function makeRelief(layers, unit) {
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

// A CSS colour as the three numbers a shader takes.
function readColor(color) {
  const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}

// Resolves to null when WebGL2 is missing, a layer fails to load, or the context
// cannot be made; the caller then keeps its still.
//   box     () => DOMRect, where the person's picture sits
//   ground  () => string, a CSS colour for the tiles behind the gaps
//   unit    the finest block's side, in cells
//   turns   whether the relief follows the pointer
//   onRest  no armour is showing any more
//   onLost  the context was lost: the caller puts its still back
export async function createBlocks({ canvas, box, ground, unit = 1, turns = true, onRest = () => {}, onLost = () => {} }) {
  const layers = await readLayers().catch(() => null);
  const gl = layers && canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const { cells, own, data } = makeRelief(layers, unit);
  const count = cells.length;

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const relief = new THREE.Group();
  relief.position.set(PIVOT.x - cols / 2, rows / 2 - PIVOT.y, 0);
  scene.add(relief);
  const camera = new THREE.PerspectiveCamera(VIEW, cols / rows, 10, 2 * DISTANCE);
  camera.position.z = DISTANCE;

  const uniforms = {
    uWave: { value: -1 }, // how far across the wave is, or -1 for none
    uDrift: { value: 1 },
    uBevel: { value: 0 },
    uGround: { value: new THREE.Vector3() },
    uGlow: { value: new THREE.Vector3(...tone(1).map((value) => linear(value / 255))) },
  };
  const attributes = Object.entries(data).map(([name, array]) => [name, new THREE.InstancedBufferAttribute(array, array.length / count)]);
  const solid = new THREE.BoxGeometry(1, 1, 1);
  solid.setIndex([...solid.index.array].slice(0, 30)); // five faces: the back is never seen
  const meshes = [[solid, {}], [new THREE.PlaneGeometry(1, 1), { TILE: 1 }]].map(([geometry, defines]) => {
    for (const [name, attribute] of attributes) geometry.setAttribute(name, attribute);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines }), count);
    const matrix = new THREE.Matrix4();
    cells.forEach(({ i, j, m }, t) => {
      mesh.setMatrixAt(t, matrix.makeScale(m, m, 1).setPosition(i + m / 2 - cols / 2, rows / 2 - j - m / 2, 0));
    });
    mesh.frustumCulled = false;
    relief.add(mesh);
    return mesh;
  });
  const values = data.aArmour;
  const changing = solid.attributes.aArmour.setUsage(THREE.DynamicDrawUsage);

  const pointer = { on: false, x: 0, y: 0, size: 1 };
  const turn = { yaw: 0, pitch: 0 };
  let spread = null;    // the armour spreading by itself, from arm()
  let whole = false;    // whole armour, held until leave()
  let showing = false;  // any armour at all
  let wave = -1;
  let paused = false;
  let stopped = false;
  let over = false;     // the context has gone
  let frames = 0;
  let request = 0;
  let last = 0;         // when the previous frame was drawn, or 0 after a rest
  let timer = 0;
  let color = '';

  // The grid's corner and the size of one cell, in client pixels.
  const layout = () => {
    const at = box();
    return {
      left: at.left - CANVAS.left * at.width,
      top: at.top - CANVAS.top * at.height,
      w: (CANVAS.width * at.width) / cols,
      h: (CANVAS.height * at.height) / rows,
    };
  };

  // The place on the grid under a client point: where the line from the camera
  // through that point meets the plane of the chin, turned as the relief is now.
  // None while the picture's box has no size, as when it is hidden.
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const under = (x, y) => {
    const { left, top, w, h } = layout();
    if (!w || !h) return null;
    relief.worldToLocal(eye.set(0, 0, DISTANCE));
    relief.worldToLocal(aim.set((x - left) / w - cols / 2, rows / 2 - (y - top) / h, 0));
    aim.sub(eye).multiplyScalar(eye.z / -aim.z).add(eye);
    return { x: aim.x + PIVOT.x, y: PIVOT.y - aim.y };
  };

  // Where the relief should be turned to.
  const heading = () => {
    if (!turns || paused || !pointer.on) return { yaw: 0, pitch: 0 };
    const { left, top, w, h } = layout();
    if (!w || !h) return turn;
    return {
      yaw: YAW * clamp((pointer.x - left - PIVOT.x * w) / (person.w * w / 2), -1, 1),
      pitch: PITCH * clamp((pointer.y - top - PIVOT.y * h) / (person.h * h / 2), -1, 1),
    };
  };

  // Moves everything on by some seconds and says whether anything changed. An
  // endless step takes everything to where it was going.
  function step(seconds) {
    let changed = false;
    if (wave >= 0) {
      wave += seconds / WAVE.takes;
      if (wave >= 1) {
        wave = -1;
        waitForWave();
      }
      changed = true;
    }

    const to = heading();
    if (turn.yaw !== to.yaw || turn.pitch !== to.pitch) {
      const ease = 1 - 0.8 ** (seconds * 60); // 0.2 of what is left, each sixtieth of a second
      turn.yaw += (to.yaw - turn.yaw) * ease;
      turn.pitch += (to.pitch - turn.pitch) * ease;
      if (Math.abs(to.yaw - turn.yaw) + Math.abs(to.pitch - turn.pitch) < 0.0005) Object.assign(turn, to);
      relief.rotation.set(turn.pitch, turn.yaw, 0);
      relief.updateMatrixWorld();
      changed = true;
    }

    // The spreading edge is as wide as the one around the pointer. armour() is none
    // from 1.5 radii on and whole within 0.62, so the edge starts that far short of
    // the origin and ends that far past the furthest block.
    let edge = 0;
    if (spread) {
      spread.time += seconds;
      edge = (spread.far + 0.88 * REACH) * Math.min(1, spread.time / spread.takes) - 1.5 * REACH;
      if (spread.time >= spread.takes) {
        whole = true;
        endSpread();
      }
      changed = true;
    }
    const spot = pointer.on && !whole ? under(pointer.x, pointer.y) : null;
    let any = false;
    let moved = false;
    for (let t = 0; t < count; t += 1) {
      const { i, j, m } = cells[t];
      let goal = whole ? 1 : 0;
      if (spot) goal = armour(Math.hypot(i + m / 2 - spot.x, j + m / 2 - spot.y), REACH * pointer.size);
      if (spread) goal = Math.max(goal, armour(Math.hypot(i + m / 2 - spread.x, j + m / 2 - spread.y) - edge, REACH));
      // Armour comes at once and goes slowly. Rounded as the array rounds it, or a
      // block that has arrived would seem to be still on its way.
      const next = Math.fround(Math.max(goal, values[t] - seconds / FALL));
      if (next !== values[t]) {
        values[t] = next;
        moved = true;
      }
      if (next > 0) any = true;
    }
    if (moved) changing.needsUpdate = true;
    const rested = showing && !any;
    showing = any;
    if (rested) onRest();
    return changed || moved;
  }

  function endSpread() {
    spread?.done();
    spread = null;
  }

  function draw() {
    if (over) return;
    uniforms.uWave.value = wave;
    renderer.render(scene, camera);
    frames += 1;
  }

  const governor = createGovernor(LEVELS, { level: startingLevel(LEVELS), onLevel: fit });

  // The drawing at the canvas's size on the page, as sharp as the machine allows.
  function fit() {
    const { clientWidth, clientHeight } = canvas;
    if (over || !clientWidth || !clientHeight) return;
    const ratio = Math.min(window.devicePixelRatio || 1, LEVELS[governor.level]);
    renderer.setPixelRatio(ratio);
    renderer.setSize(clientWidth, clientHeight, false);
    // A block only a few pixels wide has no room for bevelled edges.
    uniforms.uBevel.value = smooth(4, 8, (clientWidth / cols) * unit * ratio);
  }

  function readGround() {
    color = ground();
    uniforms.uGround.value.set(...readColor(color));
  }

  function frame(now) {
    const gap = last ? now - last : 1000 / 60;
    request = 0;
    if (!step(Math.min(gap / 1000, 0.25))) {
      last = 0;
      return;
    }
    if (last) governor.note(gap);
    last = now;
    draw();
    wake();
  }

  function wake() {
    if (!request && !stopped && !over) request = requestAnimationFrame(frame);
  }

  function sleep() {
    cancelAnimationFrame(request);
    clearTimeout(timer);
    request = 0;
    last = 0;
  }

  // Whole armour stands still, so the wave passes it by.
  function waitForWave() {
    clearTimeout(timer);
    if (paused || stopped || over) return;
    timer = setTimeout(() => {
      if (whole) {
        waitForWave();
        return;
      }
      wave = 0;
      wake();
    }, (WAVE.every - WAVE.takes) * 1000);
  }

  function end() {
    over = true;
    sleep();
    endSpread();
  }

  // Whole armour at once.
  function armed() {
    endSpread();
    whole = true;
    wave = -1;
    step(0);
    draw();
  }

  function lose() {
    end();
    onLost();
  }

  function dispose() {
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    renderer.dispose();
    if (!gl.isContextLost()) renderer.forceContextLoss(); // through WEBGL_lose_context
  }

  // The shaders compile without holding the page up where the browser can do that.
  await renderer.compileAsync(scene, camera);
  if (gl.isContextLost()) {
    dispose();
    return null;
  }
  canvas.addEventListener('webglcontextlost', lose, { once: true });
  relief.updateMatrixWorld();
  readGround();
  fit();
  draw();
  waitForWave();

  return {
    // The pointer is here: armour forms around it. `size` widens the circle.
    point(x, y, size = 1) {
      Object.assign(pointer, { on: true, x, y, size });
      wake();
    },
    // The pointer has gone: all armour recedes, whole or not.
    leave() {
      pointer.on = false;
      whole = false;
      wake();
    },
    // Armour spreads from a place on the armour's picture until it is whole.
    arm(ms, origin = { u: 0.485, v: 0.814 }) {
      endSpread();
      if (paused || over) {
        armed();
        return Promise.resolve();
      }
      const [x, y] = [origin.u * cols, origin.v * rows];
      const far = Math.max(...cells.map(({ i, j, m }) => Math.hypot(i + m / 2 - x, j + m / 2 - y)));
      return new Promise((done) => {
        spread = { x, y, far, takes: ms / 1000, time: 0, done };
        wake();
      });
    },
    armed,
    // How armoured the block under a client point is, from 0 to 1.
    at(x, y) {
      const spot = under(x, y);
      const [i, j] = spot ? [Math.floor(spot.x), Math.floor(spot.y)] : [-1, -1];
      const t = i >= 0 && i < cols ? own[j * cols + i] ?? -1 : -1;
      return t < 0 ? 0 : values[t];
    },
    // Where the head is drawn, in client pixels, when the relief faces front.
    headRect() {
      const { left, top, w, h } = layout();
      return { left: left + head.x * w, top: top + head.y * h, width: head.w * w, height: head.h * h };
    },
    // Paused, nothing moves by itself. What was under way is finished at once, and
    // a block under the pointer still turns in its place.
    pause(on) {
      if (on === paused) return;
      paused = on;
      uniforms.uDrift.value = on ? 0 : 1;
      sleep();
      if (on) step(Infinity);
      draw();
      waitForWave();
      wake();
    },
    // The canvas or the picture's box has changed.
    resize() {
      fit();
      draw();
      wake(); // the pointer may be over another block now
    },
    // Reads the ground's colour again and draws at once, even while stopped.
    redraw() {
      readGround();
      draw();
    },
    stop() {
      stopped = true;
      sleep();
    },
    start() {
      stopped = false;
      waitForWave();
      wake();
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', lose);
      end();
      dispose();
    },
    count,
    get pitch() { return layout().w * unit; },
    get frames() { return frames; },
    get ground() { return color; },
    // Whether frames are being drawn now: false while there is nothing to move.
    get running() { return request !== 0; },
  };
}
