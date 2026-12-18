// Recomputes the Side B figures from the episode transcripts in src/content/transcripts:
// word of the year, which episodes an idea came up in, and who did the talking.
// Usage: node scripts/rewind/transcript-stats.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../../src/content/transcripts/', import.meta.url).pathname;
// Airtime counts speaking turns (how often each host got a word in) across the episodes since we
// started filming, from 73. Episode 72's transcript has no guest label, so it's left out either way.
const AIRTIME_EXCLUDE = new Set(['072']);
const AIRTIME_FROM = 73;
const WORD = /\bagent(s|ic)?\b/gi;
const MENTIONS_FOR_EPISODE = 5;

const TS = String.raw`(\d+:\d+(?::\d+)?(?:\.\d+)?)`;
const bracketed = new RegExp(String.raw`^\[${TS}\]\s+([^:\]]{1,40}):\s*(.*)$`);
const nameThenTime = new RegExp(String.raw`^([A-Za-z][\w .'-]{0,40}?)\s+[([]${TS}[)\]]\s*$`);

// The transcripts come in several formats: "[00:01] Pete: text", "Pete Winn (00:01)" or
// "Pete Winn [00:00:01]" above the text, or a bare speaker name on its own line.
function turns(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const solo = new Map();
  for (const line of lines) if (line.split(' ').length <= 3 && /^[A-Z][\w.' -]*$/.test(line)) solo.set(line, (solo.get(line) ?? 0) + 1);
  const names = new Set([...solo].filter(([, count]) => count >= 3).map(([name]) => name));
  const out = [];
  let current;
  for (const line of lines) {
    let match = line.match(bracketed);
    if (match) { current = { speaker: match[2].trim(), text: match[3] }; out.push(current); continue; }
    match = line.match(nameThenTime);
    if (match) { current = { speaker: match[1].trim(), text: '' }; out.push(current); continue; }
    if (names.has(line)) { current = { speaker: line, text: '' }; out.push(current); continue; }
    if (current) current.text += ` ${line}`;
    else { current = { speaker: '?', text: line }; out.push(current); }
  }
  return out;
}

const host = (speaker) => {
  const name = speaker.toLowerCase();
  if (name.startsWith('pete') || name.startsWith('pw')) return 'Pete';
  if (name.startsWith('andy')) return 'Andy';
  return name === '?' ? 'Unlabelled' : 'Guest';
};

const files = readdirSync(dir).filter((name) => name.endsWith('.txt')).sort();
let wordCount = 0;
const episodes = [];
const airtime = { Pete: 0, Andy: 0 };
const andyWins = [];

for (const file of files) {
  const episode = file.match(/(\d+)/)[1];
  const all = turns(readFileSync(join(dir, file), 'utf8'));
  const text = all.map((turn) => turn.text).join(' ');
  const mentions = text.match(WORD)?.length ?? 0;
  wordCount += mentions;
  episodes.push({ episode: Number(episode), mentions, counts: mentions >= MENTIONS_FOR_EPISODE });
  if (AIRTIME_EXCLUDE.has(episode) || Number(episode) < AIRTIME_FROM) continue;
  const local = { Pete: 0, Andy: 0 };
  for (const turn of all) { const who = host(turn.speaker); if (who in local && turn.text.trim()) local[who] += 1; }
  airtime.Pete += local.Pete;
  airtime.Andy += local.Andy;
  if (local.Andy >= local.Pete) andyWins.push(Number(episode));
}

const share = (n) => Math.round((n / (airtime.Pete + airtime.Andy)) * 100);
console.log(JSON.stringify({
  transcripts: files.length,
  wordOfTheYear: { word: 'agent', times: wordCount },
  ideaEpisodes: { idea: 'agents', episodes: episodes.filter((e) => e.counts).length, of: episodes.length, list: episodes.map((e) => [e.episode, e.counts]) },
  airtime: { measure: 'speaking turns', fromEpisode: AIRTIME_FROM, pete: share(airtime.Pete), andy: share(airtime.Andy), andyMatchedOrBeatPete: andyWins },
}, null, 2));
