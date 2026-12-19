// Renders the pre-made Rewind assets: voxel glyph sprite sheets and the tape ribbon loops.
// Run once after design changes: `node scripts/rewind/render-assets.mjs [glyphs|snacks|tv|loops|ribbon|warp|floaters|reel]`.
// Needs Chrome for Testing (set REWIND_CHROMIUM) and ffmpeg on PATH.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, extname } from 'node:path';
import { homedir } from 'node:os';
import sharp from 'sharp';

const root = new URL('../../', import.meta.url).pathname;
const outDir = join(root, 'public/rewind');
const tmpDir = join(root, 'node_modules/.cache/rewind-frames');
const only = process.argv[2];

const types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2' };
const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const body = await readFile(join(root, path));
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404); response.end();
  }
}).listen(0);
const base = `http://localhost:${server.address().port}/scripts/rewind/render.html`;

const browser = await chromium.launch({
  executablePath: process.env.REWIND_CHROMIUM ?? join(homedir(), 'Library/Caches/ms-playwright/chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});

async function open(query, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${base}?${new URLSearchParams(query)}`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  return page;
}

async function frame(page, t) {
  const dataUrl = await page.evaluate((time) => { window.renderFrame(time); return document.querySelector('canvas').toDataURL('image/png'); }, t);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

await mkdir(outDir, { recursive: true });

// ---------- Glyphs ----------
const GLYPHS = '0123456789%+,.KAB';
const GLYPH_FRAMES = 30; // 1 s at 30 fps
const GLYPH_HEIGHT = 560;

if (!only || only === 'glyphs') {
  await mkdir(join(outDir, 'glyphs'), { recursive: true });
  const probe = await open({ mode: 'cells', char: '0', w: 10, h: 10 }, 10, 10);
  const gridRows = (await probe.evaluate(() => window.setupInfo)).rows;
  await probe.close();
  const unitPx = GLYPH_HEIGHT / (gridRows * 1.62);
  const manifest = { frames: GLYPH_FRAMES, fps: 30, height: GLYPH_HEIGHT, gridRows, glyphs: {} };

  for (const char of GLYPHS) {
    const cellsPage = await open({ mode: 'cells', char, w: 10, h: 10 }, 10, 10);
    const { cols } = await cellsPage.evaluate(() => window.setupInfo);
    await cellsPage.close();
    const width = Math.round((cols + gridRows * 0.5) * unitPx / 2) * 2;
    const page = await open({ mode: 'glyph', char, gridRows, w: width, h: GLYPH_HEIGHT }, width, GLYPH_HEIGHT);
    const frames = [];
    for (let i = 0; i < GLYPH_FRAMES; i++) frames.push(await frame(page, i / (GLYPH_FRAMES - 1)));
    await page.close();

    const name = { '%': 'percent', '+': 'plus', ',': 'comma', '.': 'dot' }[char] ?? char;
    // One horizontal sprite sheet per glyph; the last frame doubles as the static digit.
    await sharp({ create: { width: width * GLYPH_FRAMES, height: GLYPH_HEIGHT, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(frames.map((input, i) => ({ input, left: i * width, top: 0 })))
      .webp({ quality: 82, alphaQuality: 90, effort: 6 })
      .toFile(join(outDir, 'glyphs', `${name}.webp`));
    await sharp(frames.at(-1)).webp({ quality: 88, alphaQuality: 95 }).toFile(join(outDir, 'glyphs', `${name}-still.webp`));
    manifest.glyphs[char] = { file: `${name}.webp`, still: `${name}-still.webp`, width };
    console.log(`glyph ${char}: ${width}px wide`);
  }
  await writeFile(join(outDir, 'glyphs', 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

// ---------- Quiz snacks ----------
const SNACK_FRAMES = 40; // 2 s at 20 fps; a WebP sheet tops out at 16,383 px wide
const SNACK_SIZE = 360;
const SNACK_LARGE = 1000; // a sharp still for the share images

if (!only || only === 'snacks') {
  const { SNACKS } = await import('./snack-art.js');
  await mkdir(join(outDir, 'snacks'), { recursive: true });
  for (const name of Object.keys(SNACKS)) {
    const page = await open({ mode: 'snack', snack: name, w: SNACK_SIZE, h: SNACK_SIZE }, SNACK_SIZE, SNACK_SIZE);
    const frames = [];
    for (let i = 0; i < SNACK_FRAMES; i++) frames.push(await frame(page, i / SNACK_FRAMES));
    await page.close();
    // One horizontal sprite sheet per snack, plus the first frame as a still.
    await sharp({ create: { width: SNACK_SIZE * SNACK_FRAMES, height: SNACK_SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(frames.map((input, i) => ({ input, left: i * SNACK_SIZE, top: 0 })))
      .webp({ quality: 80, alphaQuality: 90, effort: 6 })
      .toFile(join(outDir, 'snacks', `${name}.webp`));
    await sharp(frames[0]).webp({ quality: 88, alphaQuality: 95 }).toFile(join(outDir, 'snacks', `${name}-still.webp`));
    // The share images use a larger still, posed a little off-centre so the depth shows.
    const large = await open({ mode: 'snack', snack: name, w: SNACK_LARGE, h: SNACK_LARGE }, SNACK_LARGE, SNACK_LARGE);
    await sharp(await frame(large, 0.1)).webp({ quality: 90, alphaQuality: 95 }).toFile(join(outDir, 'snacks', `${name}-large.webp`));
    await large.close();
    console.log(`snack ${name}: ${SNACK_FRAMES} frames`);
  }
}

// ---------- Retro TV ----------
// One still of the voxel TV set with its screen cut out. tv.json records where the opening sits,
// as percentages of the trimmed image, so the page can place the clip behind it.
if (!only || only === 'tv') {
  const [width, height] = [2000, 1700];
  const page = await open({ mode: 'tv', w: width, h: height }, width, height);
  const { corners } = await page.evaluate(() => window.setupInfo);
  const png = await frame(page, 0);
  await page.close();
  const { info } = await sharp(png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
  const left = -(info.trimOffsetLeft ?? 0), top = -(info.trimOffsetTop ?? 0);
  const xs = corners.map(([x]) => x - left), ys = corners.map(([, y]) => y - top);
  const pct = (value, of) => Number(((value / of) * 100).toFixed(2));
  const hole = {
    x: pct(Math.min(...xs), info.width), y: pct(Math.min(...ys), info.height),
    w: pct(Math.max(...xs) - Math.min(...xs), info.width), h: pct(Math.max(...ys) - Math.min(...ys), info.height),
  };
  await sharp(png).extract({ left, top, width: info.width, height: info.height }).resize({ width: 1400 })
    .webp({ quality: 86, alphaQuality: 95, effort: 6 }).toFile(join(outDir, 'tv.webp'));
  await writeFile(join(outDir, 'tv.json'), `${JSON.stringify({ width: 1400, height: Math.round(info.height * 1400 / info.width), hole }, null, 2)}\n`);
  console.log('tv', hole);
}

// ---------- Backdrop loops ----------
const LOOP_FPS = 30;
// Soft glow with sharp glints, like a shallow depth of field; grain is added live in CSS so it stays crisp.
const SOFT = 'format=gbrp,split[a][b];[a]gblur=sigma=16[bl];[b]gblur=sigma=2.5[sh];[bl][sh]blend=all_mode=lighten,format=yuv420p';
const GLOW = 'format=gbrp,split[a][b];[a]gblur=sigma=10[bl];[b]gblur=sigma=1.2[sh];[bl][sh]blend=all_mode=lighten,format=yuv420p';
const LOOPS = [
  { name: 'ribbon', seconds: 10, filter: SOFT },
  { name: 'warp', seconds: 4, filter: GLOW },
  { name: 'floaters', seconds: 16, filter: 'gblur=sigma=0.6,format=yuv420p' },
  { name: 'reel', seconds: 6, filter: GLOW },
];

for (const loop of LOOPS) {
  if (only && only !== loop.name && only !== 'loops') continue;
  for (const [orientation, width, height] of [['landscape', 1920, 1080], ['portrait', 1080, 1920]]) {
    const name = `${loop.name}-${orientation}`;
    const dir = join(tmpDir, name);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const page = await open({ mode: loop.name, w: width, h: height }, width, height);
    const total = loop.seconds * LOOP_FPS;
    for (let i = 0; i < total; i++) {
      await writeFile(join(dir, `${String(i).padStart(4, '0')}.png`), await frame(page, i / total));
    }
    await page.close();
    const input = ['-y', '-framerate', String(LOOP_FPS), '-i', join(dir, '%04d.png'), '-vf', loop.filter];
    for (const args of [
      [...input, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'slow', '-movflags', '+faststart', '-an', join(outDir, `${name}.mp4`)],
      [...input, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '38', '-row-mt', '1', '-an', join(outDir, `${name}.webm`)],
    ]) {
      const result = spawnSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      if (result.status !== 0) throw new Error(result.stderr.toString().slice(-800));
    }
    // Poster comes from the encoded loop so it matches the video's treatment.
    const poster = join(dir, 'poster.png');
    spawnSync('ffmpeg', ['-y', '-i', join(outDir, `${name}.mp4`), '-frames:v', '1', poster], { stdio: 'ignore' });
    await sharp(poster).webp({ quality: 80 }).toFile(join(outDir, `${name}-poster.webp`));
    console.log(`${name}: ${total} frames encoded`);
  }
}

await browser.close();
server.close();
