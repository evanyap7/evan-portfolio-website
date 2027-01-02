// Makes the four still pictures of the portrait's blocks: the person at rest and
// the whole armour, each in two sizes. The hero shows them until the 3D scene is
// ready, and for good where it cannot run. They face front and show the whole
// figure on a clear ground: fading its edges is left to the page's CSS.
//
//   node tools/blocks/stills.mjs [folder for the close-ups]
//
// It also writes close-ups of the head, face-rest.png and face-full.png, for
// looking at only. They go in the system's temporary folder unless one is named.
//
// It needs Google Chrome installed, which draws tests/blocks.html and encodes the
// pictures, and the port that tests/ci.mjs uses, so never run the two at once.
// Files under /img are cached for a week, so once a still has shipped, a changed
// one needs a new name.

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const PORT = 4178;
const root = new URL('../../', import.meta.url);
const closeUps = process.argv[2] ?? tmpdir();

// The person's box as the page lays it out here. At one and at two pixels to the
// point, each still is then drawn at its own size and never resampled. The page's
// usual 1000 points would need a scale of 2.2, and js/blocks.js stops at 2.
const FIGURE = { width: '1100px', height: '1250px' };

// Each still shows one element's box: the person's figure, or the whole canvas,
// which the armour fills. `limit` is the most it may weigh, in KB, as
// tests/blocks-grid.test.js has it.
const STILLS = [
  { file: 'img/evan-blocks-v1-1100.webp', state: 'rest', scale: 1, shows: 'fig', limit: 120 },
  { file: 'img/evan-blocks-v1-2200.webp', state: 'rest', scale: 2, shows: 'fig', limit: 350, closeUp: 'face-rest.png' },
  { file: 'img/evan-blocks-suit-v1-1540.webp', state: 'full', scale: 1, shows: 'c', limit: 150 },
  { file: 'img/evan-blocks-suit-v1-3080.webp', state: 'full', scale: 2, shows: 'c', limit: 450, closeUp: 'face-full.png' },
];

// Runs in the page. The canvas can only be read in the same task as it was drawn
// in, so everything here happens without waiting.
function photograph({ figure, scale, shows, limit }) {
  const canvas = document.getElementById('c');
  Object.assign(document.getElementById('fig').style, figure);
  window.blocks.resize();
  if (canvas.width !== canvas.clientWidth * scale) throw new Error(`drawn ${canvas.width} pixels wide, not ${canvas.clientWidth * scale}`);

  // A part of the drawing, pixel for pixel, on a clear ground or on a colour.
  const from = canvas.getBoundingClientRect();
  const cut = ({ left, top, width, height }, ground = 'transparent') => {
    const [x, y, w, h] = [left - from.left, top - from.top, width, height].map((value) => Math.round(value * scale));
    const part = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const context = part.getContext('2d');
    context.fillStyle = ground;
    context.fillRect(0, 0, w, h);
    context.drawImage(canvas, -x, -y);
    return part;
  };
  const base64 = (part, type, quality) => part.toDataURL(type, quality).split(',')[1];

  // The head with a fifth of its width around it, which the helmet needs.
  const head = window.blocks.headRect();
  const room = head.width / 5;
  const close = cut({ left: head.left - room, top: head.top - room, width: head.width + 2 * room, height: head.height + 2 * room }, window.blocks.ground);

  // The best quality that fits. At 60 the blocks' colours are already blotchy, so
  // it goes no lower.
  const still = cut(document.getElementById(shows).getBoundingClientRect());
  for (let quality = 95; quality >= 60; quality -= 1) {
    const picture = base64(still, 'image/webp', quality / 100);
    if (atob(picture).length <= limit * 1024) {
      return { picture, quality, width: still.width, height: still.height, close: base64(close, 'image/png') };
    }
  }
  throw new Error(`over ${limit} KB even at a quality of 60`);
}

const server = spawn('python3', [fileURLToPath(new URL('tests/serve.py', root)), String(PORT)], { stdio: 'ignore' });
try {
  await new Promise((done) => { setTimeout(done, 800); });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const { file, state, scale, shows, limit, closeUp } of STILLS) {
      const page = await browser.newPage({ deviceScaleFactor: scale });
      await page.goto(`http://localhost:${PORT}/tests/blocks.html?state=${state}`);
      await page.waitForSelector('html[data-ready]');
      const { picture, quality, width, height, close } = await page.evaluate(photograph, { figure: FIGURE, scale, shows, limit });
      await page.close();
      const bytes = Buffer.from(picture, 'base64');
      writeFileSync(new URL(file, root), bytes);
      console.log(`${file}: ${width} x ${height}, ${(bytes.length / 1024).toFixed(1)} KB at quality ${quality}`);
      if (closeUp) {
        writeFileSync(join(closeUps, closeUp), Buffer.from(close, 'base64'));
        console.log(`  close-up: ${join(closeUps, closeUp)}`);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
