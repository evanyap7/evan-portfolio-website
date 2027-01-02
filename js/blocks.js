// The portrait as a relief of blocks, which turn to armour under the pointer.
//
// Every block is one box of an instanced mesh, and all the graphics card is told
// about it from frame to frame is one number: how far it is toward armour. The
// turning, lifting, drifting and glowing are worked out from that number in the
// vertex shader (js/blocks-shaders.js). Nothing is drawn while nothing changes.
//
// Lengths are in cells of the grid (js/blocks-grid.js). The camera stands where
// the canvas is exactly as tall as the grid, so a block at rest covers the same
// place on the page as its cells do in the picture, whatever its depth.

import * as THREE from 'three';
import { GRID, armour } from './blocks-grid.js';
import { PIVOT, clamp, makeRelief, readLayers, smooth } from './blocks-relief.js';
import { DISTANCE, VIEW, fragmentShader, vertexShader } from './blocks-shaders.js';
import { createGovernor, startingLevel } from './perf.js';

const { cols, rows, head, person } = GRID;
const YAW = THREE.MathUtils.degToRad(12);
const PITCH = THREE.MathUtils.degToRad(6);

const REACH = 0.18 * person.h;    // the radius of the armour around the pointer
const FALL = 0.6;                 // seconds for armour to recede
const WAVE = { every: 7, takes: 2.6 }; // seconds
const LEVELS = [2, 1.5, 1];       // pixel ratios, best first
const FLOOR = 1;                  // the level a 30 Hz screen keeps (js/perf.js): at the last, a sharp one blurs

// The pale cyan that the swarm at the edge of the armour glows, in linear light.
const GLOW = [0.16, 0.72, 1];

// The canvas around the person's picture, in shares of that picture's box. The
// caller's CSS must place it so.
const CANVAS = { left: 0.15, top: 0.12, width: 1.4, height: 1.12 };

// A CSS colour as the three numbers a shader takes.
function readColor(color) {
  const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}

// Resolves to null when WebGL2 is missing, a layer fails to load, the context is
// lost, or the scene cannot be built on it; the caller then keeps its still.
//   box     () => DOMRect, where the person's picture sits
//   ground  () => string, a CSS colour for the tiles behind the gaps
//   unit    the finest block's side, in cells
//   turns   whether the relief follows the pointer
//   onRest  no armour is showing any more
//   onLost  the context was lost: the caller puts its still back
export async function createBlocks({ canvas, box, ground, unit = 1, turns = true, onRest = () => {}, onLost = () => {} }) {
  const layers = await readLayers().catch(() => null);
  const gl = layers && canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  // A canvas that has lost its context hands the same lost one over again.
  if (!gl || gl.isContextLost()) return null;
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext(); // none once it is lost
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  } catch {
    release();
    return null;
  }
  const { cells, own, data } = makeRelief(layers, unit);
  const count = cells.length;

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
    uGlow: { value: new THREE.Vector3(...GLOW) },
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
  let showing = false;  // any armour at all, or a pointer come that may form some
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

  const governor = createGovernor(LEVELS, { level: startingLevel(LEVELS), floor: FLOOR, onLevel: fit });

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
    waitForWave(); // the one cut short will not ask for the next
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
    release();
  }

  // The shaders compile without holding the page up where the browser can do that.
  // three.js does not throw for one that fails, so each program is asked. One whose
  // context has gone is not linked either.
  let linked = false;
  try {
    await renderer.compileAsync(scene, camera);
    linked = renderer.info.programs.every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS));
  } catch {
    // linked stays false
  }
  if (!linked) {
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
    // The pointer is here: armour forms around it. `size` widens the circle. Where
    // it is near no block, nothing forms, and that is told through onRest as well.
    point(x, y, size = 1) {
      Object.assign(pointer, { on: true, x, y, size });
      showing = true;
      wake();
    },
    // The pointer has gone: all armour recedes, whole or not. A spread under way
    // from arm() is not called off: it goes on, and ends whole.
    leave() {
      pointer.on = false;
      whole = false;
      wake();
    },
    // Armour spreads from a place on the armour's picture until it is whole, and
    // the promise resolves then. Call it once: another call while it spreads starts
    // it over, and resolves the first promise there and then, before it is whole.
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
