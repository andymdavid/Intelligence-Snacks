// Recomputes the Rewind figures from the YouTube Studio and podcast-platform CSV exports,
// so every number in src/data/rewind-2026.json can be checked or refreshed.
// Usage: node scripts/rewind/stats.mjs <folder containing the exports>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Pass the folder that holds the exports.');

function csv(path) {
  const text = readFileSync(path, 'utf8').replace(/^﻿/, '');
  const rows = [];
  for (const line of text.split(/\r?\n/).filter(Boolean)) {
    const cells = [];
    let cell = '', quoted = false;
    for (const char of line) {
      if (char === '"') quoted = !quoted;
      else if (char === ',' && !quoted) { cells.push(cell); cell = ''; }
      else cell += char;
    }
    cells.push(cell);
    rows.push(cells);
  }
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ''])));
}

const find = (pattern) => {
  const match = readdirSync(dir, { recursive: true }).find((name) => pattern.test(String(name)));
  if (!match) throw new Error(`No export matching ${pattern}`);
  return join(dir, String(match));
};

const num = (value) => Number(value || 0);
const year = 2026;

// ---------- YouTube ----------
const content = csv(find(/^Content [^/]*\/Table data\.csv$/));
const videos = content.slice(1).filter((video) => video['Video publish time']);
const published = (video) => new Date(video['Video publish time']);
const episodePattern = /(?:Good Stuff|Intelligence Snacks) (\d+)/;
const episodes = videos.filter((video) =>
  published(video).getFullYear() === year && num(video.Duration) >= 1800 && episodePattern.test(video['Video title']) && !/AUDIO IMPROVEMENT/i.test(video['Video title']));
const shorts = videos.filter((video) => published(video).getFullYear() === year && num(video.Duration) < 180);
const runtime = episodes.reduce((sum, video) => sum + num(video.Duration), 0);
const numbers = episodes.map((video) => Number(video['Video title'].match(episodePattern)[1])).sort((a, b) => a - b);

const daily = csv(find(/^Content [^/]*\/Totals\.csv$/)).filter((row) => row.Date.startsWith(String(year)));
const views = daily.reduce((sum, row) => sum + num(row.Views), 0);
const monthly = new Map();
for (const row of daily) monthly.set(row.Date.slice(0, 7), (monthly.get(row.Date.slice(0, 7)) ?? 0) + num(row.Views));
const half = (first) => [...monthly].filter(([month]) => (Number(month.slice(5)) <= 6) === first).reduce((sum, [, v]) => sum + v, 0);
const [bestMonth, bestMonthViews] = [...monthly].sort((a, b) => b[1] - a[1])[0];
const watchHours = num(content[0]['Watch time (hours)']);

const topByWatch = [...episodes].sort((a, b) => num(b['Watch time (hours)']) - num(a['Watch time (hours)'])).slice(0, 5);

// ---------- Podcast platforms ----------
const performance = csv(find(/Performance_.*\.csv$/));
const plays = performance.reduce((sum, row) => sum + num(row['Plays & downloads']), 0);
const countries = csv(find(/GeoLocationAllPlatforms_.*\.csv$/));
const segments = csv(find(/AudienceSegments_.*\.csv$/));
const returning = segments.reduce((sum, row) => sum + num(row.Returning), 0) / segments.reduce((sum, row) => sum + num(row.Total), 0);

const round = (value, places = 0) => Number(value.toFixed(places));
console.log(JSON.stringify({
  episodes: { count: episodes.length, from: numbers[0], to: numbers.at(-1), hours: round(runtime / 3600, 1), averageMinutes: round(runtime / episodes.length / 60) },
  // Cassette tape runs at 4.76 cm a second.
  tapeKilometres: round((runtime * 0.0476) / 1000, 1),
  shorts: shorts.length,
  plays: { youtubeViews: views, podcastPlays: plays, total: views + plays },
  youtubeWatchMinutes: round(watchHours * 60),
  growth: { firstHalf: half(true), secondHalf: half(false), percent: round((half(false) / half(true) - 1) * 100), bestMonth, bestMonthViews },
  countries: { count: countries.length, top: countries.slice(0, 3).map((row) => `${row.Geo} ${round(num(row.Percentage))}%`) },
  returningListeners: `${round(returning * 100)}%`,
  topByWatchTime: topByWatch.map((video) => ({ title: video['Video title'], minutes: round(num(video.Duration) / 60), watchHours: round(num(video['Watch time (hours)']), 1) })),
}, null, 2));
