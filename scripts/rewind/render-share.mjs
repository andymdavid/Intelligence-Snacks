// Screenshots the quiz share cards (/unwrapped/card/<persona>-<post|story>/) and the story's link preview
// (/unwrapped/card/og/), plus wide previews for the quiz and each result (/unwrapped/card/og-<name>/),
// into public/rewind/share/
// as JPEGs, ready to share as files. Run with the site served: `node scripts/rewind/render-share.mjs [base url]`.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import sharp from 'sharp';
import rewind from '../../src/data/rewind-2026.json' with { type: 'json' };

const base = process.argv[2] ?? 'http://localhost:4322';
const outDir = join(new URL('../../', import.meta.url).pathname, 'public/rewind/share');
const FORMATS = { post: [1080, 1350], story: [1080, 1920] };

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.REWIND_CHROMIUM ?? join(homedir(), 'Library/Caches/ms-playwright/chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
});
for (const persona of rewind.quiz.personas) {
  for (const [format, [width, height]] of Object.entries(FORMATS)) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${base}/unwrapped/card/${persona.id}-${format}/`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const png = await page.locator('[data-share-card]').screenshot();
    await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toFile(join(outDir, `${persona.id}-${format}.jpg`));
    await page.close();
    console.log(`${persona.id}-${format}.jpg`);
  }
}
// The story's link preview.
{
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`${base}/unwrapped/card/og/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await sharp(await page.locator('[data-share-card]').screenshot()).jpeg({ quality: 90, mozjpeg: true }).toFile(join(outDir, 'og.jpg'));
  await page.close();
  console.log('og.jpg');
}
// Wide previews for the quiz and each result.
for (const name of ['quiz', ...rewind.quiz.personas.map((persona) => persona.id)]) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`${base}/unwrapped/card/og-${name}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await sharp(await page.locator('[data-share-card]').screenshot()).jpeg({ quality: 88, mozjpeg: true }).toFile(join(outDir, `og-${name}.jpg`));
  await page.close();
  console.log(`og-${name}.jpg`);
}
await browser.close();
