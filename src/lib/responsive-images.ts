import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep, extname, basename, dirname } from 'node:path';
import sharp from 'sharp';

// URLs include both source bytes and the encoding recipe: existing immutable assets stay valid.
const recipe = 'responsive-webp-v1-quality82';
const publicRoot = join(process.cwd(), 'public');
const metadataCache = new Map<string, Promise<ImageSet | undefined>>();
export interface ImageSet {
  filePath: string;
  width: number;
  height: number;
  variants: Array<{ width: number; url: string }>;
}
function widthsFor(source: string): number[] | undefined {
  if (!/^\/images\/[\w./-]+\.(?:webp|png|jpe?g)$/.test(source)) return;
  if (source.startsWith('/images/snacks/')) return [320, 480, 640, 960, 1280, 1536];
  if (source.startsWith('/images/episodes/')) return [320, 480, 640, 960, 1280, 1672];
  if (/-voxel\.(?:webp|png)$/.test(source)) return [48, 96, 192, 384, 720];
  if (/\/(?:intelligence-snacks-(?:logo|cassette-transparent)|other-stuff-mark-white)\.webp$/.test(source)) return [48, 96, 192, 384];
  return undefined;
}
export function responsiveImages(source: string): Promise<ImageSet | undefined> {
  let result = metadataCache.get(source);
  if (!result) {
    result = describe(source);
    metadataCache.set(source, result);
  }
  return result;
}
async function describe(source: string): Promise<ImageSet | undefined> {
  const widths = widthsFor(source);
  if (!widths) return;
  const filePath = join(publicRoot, source.slice(1));
  if (relative(publicRoot, filePath).startsWith(`..${sep}`)) throw new Error('Image outside public directory');
  const bytes = await readFile(filePath);
  const { width, height } = await sharp(bytes).metadata();
  if (!width || !height) throw new Error(`Missing image dimensions: ${source}`);
  const fingerprint = createHash('sha256').update(recipe).update(bytes).digest('hex').slice(0, 12);
  const imagePath = source.slice('/images/'.length);
  const stem = join(dirname(imagePath), basename(imagePath, extname(imagePath))).split(sep).join('/');
  const candidates = [...new Set([...widths.filter(w => w <= width), Math.min(width, widths.at(-1)!)])].sort((a,b) => a-b);
  return { filePath, width, height, variants: candidates.map(width => ({ width, url: `/media/${stem}.${fingerprint}.${width}.webp` })) };
}
export async function allResponsiveImages(): Promise<ImageSet[]> {
  const entries = await readdir(join(publicRoot, 'images'), { recursive: true, withFileTypes: true });
  const sources = entries.filter(entry => entry.isFile()).map(entry =>
    '/' + relative(publicRoot, join(entry.parentPath, entry.name)).split(sep).join('/')
  ).filter(source => widthsFor(source));
  return (await Promise.all(sources.map(responsiveImages))).filter((image): image is ImageSet => Boolean(image));
}
