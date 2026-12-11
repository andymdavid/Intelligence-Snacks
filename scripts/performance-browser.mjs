import { chromium } from 'playwright-core';
import sharp from 'sharp';

const base = process.env.PERFORMANCE_PREVIEW_URL || 'http://127.0.0.1:8796';
const browser = await chromium.launch({
  executablePath: process.env.GRAPH_CHROMIUM_EXECUTABLE,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const results = [];
const assert = (condition, message) => { if (!condition) throw new Error(message); };
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    const response = await page.goto(base, { waitUntil: 'networkidle' });
    assert(response?.ok(), 'Homepage failed to load');
    await page.evaluate(() => document.fonts.ready);
    const featured = page.locator('.feature__visual a');
    const title = await page.locator('#latest h2').innerText();
    assert(await page.locator('.feature__visual').getByRole('link', { name: `Read ${title}`, exact: true }).count() === 1, 'Agents must be able to identify the artwork link by its target title');
    await featured.scrollIntoViewIfNeeded();
    await featured.locator('img').evaluate(image => image.decode());
    const featuredImage = await featured.locator('img').evaluate(image => ({
      src: image.currentSrc, width: image.clientWidth, pixelRatio: devicePixelRatio,
      encodedWidth: Number(new URL(image.currentSrc).pathname.match(/\.(\d+)\.webp$/)?.[1]),
    }));
    assert(featuredImage.src.includes('/media/'), 'Featured artwork must use responsive output');
    const imageResponse = await fetch(featuredImage.src);
    assert(imageResponse.ok, 'Selected responsive image must exist');
    const metadata = await sharp(Buffer.from(await imageResponse.arrayBuffer())).metadata();
    assert(metadata.width === featuredImage.encodedWidth, 'Emitted pixels must match the selected variant');
    assert(featuredImage.encodedWidth >= featuredImage.width * featuredImage.pixelRatio * .95, 'Artwork must retain enough resolution');
    assert(featuredImage.encodedWidth <= featuredImage.width * featuredImage.pixelRatio * 1.6, 'Artwork must not download grossly oversized variants');
    const rail = page.locator('[data-snack-rail]').first();
    await rail.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const rail = document.querySelector('[data-snack-rail]');
      return rail && !rail.querySelector('[data-rail-next]').disabled;
    });
    const viewport = rail.locator('[data-rail-viewport]');
    const before = await viewport.evaluate(element => element.scrollLeft);
    await rail.locator('[data-rail-next]').click();
    await page.waitForFunction(({ before }) => document.querySelector('[data-rail-viewport]').scrollLeft > before + 50, { before });
    await page.waitForFunction(() => !document.querySelector('[data-rail-previous]').disabled);
    await rail.locator('[data-rail-previous]').click();
    await page.waitForFunction(() => document.querySelector('[data-rail-viewport]').scrollLeft < 8);
    await viewport.evaluate(element => { element.scrollLeft = element.scrollWidth; });
    await page.waitForFunction(() => document.querySelector('[data-rail-next]').disabled);
    await viewport.evaluate(element => { element.scrollLeft = 0; });
    await page.waitForFunction(() => document.querySelector('[data-rail-previous]').disabled);
    assert(await page.locator('.trial-header').evaluate(header => header.classList.contains('trial-header--solid')), 'Header must become solid below the hero');
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => !document.querySelector('.trial-header').classList.contains('trial-header--solid'));
    await page.locator('[data-menu-open]').click();
    assert(await page.locator('#site-menu').evaluate(element => element.open), 'Navigation menu must open');
    await page.locator('[data-menu-close]').click();
    assert(errors.length === 0, errors.join('\n'));
    results.push({ width, featuredImage, errors, railNavigation: 'passed', namedArtwork: 'passed' });
    await page.close();
  }
  console.log(JSON.stringify({ base, results }, null, 2));
} finally {
  await browser.close();
}
