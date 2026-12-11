import sharp from 'sharp';

// Keep the full composition; browsers choose a version matching 80vw at their pixel density.
const source = new URL('../public/images/hero-conversation.png', import.meta.url);
for (const width of [480, 960, 1600, 2400]) {
  const destination = new URL(`../public/images/hero-conversation-${width}.webp`, import.meta.url);
  await sharp(source.pathname).resize({ width }).webp({ quality: 82 }).toFile(destination.pathname);
}
