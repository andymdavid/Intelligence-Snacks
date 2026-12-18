// Cuts a clip and bakes in the VHS look for a Rewind "statement" screen.
// Usage: node scripts/rewind/vhs-clip.mjs <source video> <name> [start seconds] [end seconds]
// Writes public/rewind/clips/<name>.mp4, .webm and -poster.webp, and prints the clip length.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [source, name, start, end] = process.argv.slice(2);
if (!source || !name) throw new Error('Usage: vhs-clip.mjs <source> <name> [start] [end]');

const root = new URL('../../', import.meta.url).pathname;
const outDir = join(root, 'public/rewind/clips');
mkdirSync(outDir, { recursive: true });

const trim = [...(start ? ['-ss', start] : []), ...(end ? ['-to', end] : [])];
// Low resolution, warm colour bleed, chroma offset, noise and soft focus, like a third-generation tape dub.
const vhs = [
  'scale=640:-2:flags=bilinear',
  'eq=saturation=1.35:contrast=1.08:gamma=0.95',
  'rgbashift=rh=-3:bh=3:rv=1',
  'gblur=sigma=0.7',
  'noise=alls=14:allf=t',
  'vignette=PI/5',
  'scale=1280:-2:flags=neighbor',
  'format=yuv420p',
].join(',');

const run = (args) => {
  const result = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${args.join(' ')}`);
};

const mp4 = join(outDir, `${name}.mp4`);
run([...trim, '-i', source, '-vf', vhs, '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', mp4]);
run(['-i', mp4, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '36', '-row-mt', '1', '-c:a', 'libopus', '-b:a', '64k', join(outDir, `${name}.webm`)]);
run(['-i', mp4, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '75', join(outDir, `${name}-poster.webp`)]);

const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]);
console.log(`${name}: ${Number(probe.stdout.toString()).toFixed(2)} s → set "seconds" on the screen in rewind-2026.json`);
