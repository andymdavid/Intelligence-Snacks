import sharp from 'sharp';

// Keep the full composition; browsers choose a version matching 80vw at their pixel density.
const source = new URL('../public/images/hero-conversation.png', import.meta.url);
for (const width of [480, 960, 1600, 2400]) {
  const destination = new URL(`../public/images/hero-conversation-${width}.webp`, import.meta.url);
  await sharp(source.pathname).resize({ width }).webp({ quality: 82 }).toFile(destination.pathname);
}

// Match the centered 190vw phone framing while discarding its unused ambient canvas.
// This crop belongs to the current 6688×3764 original; review it when replacing the artwork.
for (const width of [480, 960, 1440]) {
  const destination = new URL(`../public/images/hero-conversation-mobile-${width}.webp`, import.meta.url);
  await sharp(source.pathname).extract({ left: 1584, top: 1400, width: 3520, height: 2364 })
    .resize({ width }).webp({ quality: 82 }).toFile(destination.pathname);
}
