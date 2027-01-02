// What the graphics card does with each block of the portrait (js/blocks.js): where
// it stands at each stage of its turn to armour, and how it is lit.

import { MathUtils } from 'three';
import { GRID } from './blocks-grid.js';
import { PIVOT } from './blocks-relief.js';

const { cols, rows, head } = GRID;
const GAP = 0.15;                 // between blocks, as a share of a block
const WAVE_LIFT = 0.1 * head.w;   // how far the wave lifts a block
export const VIEW = 24;           // the camera's field of view, in degrees
export const DISTANCE = rows / 2 / Math.tan(MathUtils.degToRad(VIEW / 2));

const number = (value) => value.toFixed(8); // as GLSL wants it, with a point

export const vertexShader = /* glsl */`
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
  float lift = edgeOn * side * 2.2 + band * (.3 + .7 * r2) * .05 * HEAD + wave * ${number(WAVE_LIFT)}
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

export const fragmentShader = /* glsl */`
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
