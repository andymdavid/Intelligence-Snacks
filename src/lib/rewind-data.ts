// Typed view of src/data/rewind-2026.json, the single source of truth for every Rewind output.
import raw from '@/data/rewind-2026.json';
import glyphManifest from '../../public/rewind/glyphs/manifest.json';

export type Backdrop = 'ribbon' | 'warp' | 'floaters' | 'reel' | 'studio' | 'studio-close' | 'paper' | 'tv' | 'none';

interface ScreenBase { id: string; act: string; label: string; backdrop: Backdrop; period?: string }

export interface IntroScreen extends ScreenBase { kind: 'intro'; eyebrow: string; lead: string; value: string; cta: string }
export interface StatScreen extends ScreenBase { kind: 'stat'; lead: string; value: string; trail: string; note?: string; source: string }
export interface ListScreen extends ScreenBase { kind: 'list'; lead: string; items: { rank: number; episode: number; title: string; guest?: string }[]; source: string }
export interface LabelScreen extends ScreenBase { kind: 'label'; title: string; subtitle: string; servings: [string, string][]; rows: [string, string][]; footnote: string }
export interface FlipScreen extends ScreenBase { kind: 'flip'; lead: string; eyebrow: string; value: string; trail: string }

export interface PostcardScreen extends ScreenBase { kind: 'postcard'; lead: string; to: string; message: string[]; signoff: string; avatars: string[]; postmark: string; source: string }
export interface NumberOneScreen extends ScreenBase {
  kind: 'number-one'; eyebrow: string; value: string; lead: string; title: string; episode: number; guest?: string;
  thumbnail: string; clip: string; seconds: number; captions: { at: number; text: string }[]; source: string;
}

// A real clip in a VHS frame. `clip` is the name passed to scripts/rewind/vhs-clip.mjs; null shows No Signal.
export interface ClipScreen extends ScreenBase {
  kind: 'clip'; intro: string; kicker: string; ticker: string; clip: string | null; seconds: number;
  captions: { at: number; text: string }[]; credit: string;
}

export interface WordScreen extends ScreenBase { kind: 'word'; word: string; lead: string; value: string; trail: string; note?: string; source: string }
export interface CompoundScreen extends ScreenBase { kind: 'compound'; lead: string; value: string; trail: string; episodes: { episode: number; on: boolean }[]; source: string }
export interface TakesScreen extends ScreenBase { kind: 'takes'; lead: string; takes: { quote: string; speaker: string; avatar: string; episode: number }[]; source: string }
export interface TopicsScreen extends ScreenBase { kind: 'topics'; lead: string; topics: { name: string; colour: string; ideas: number }[]; note?: string; source: string }
export interface GuestsScreen extends ScreenBase { kind: 'guests'; lead: string; trail: string; guests: string[]; source: string }
export interface GuestScreen extends ScreenBase { kind: 'guest'; rank: number; guest: string; lead: string; source: string }
export interface Guest { id: string; name: string; role: string; episode: number; title: string; avatar: string; stats: { label: string; value: string }[] }

export interface VersusScreen extends ScreenBase { kind: 'versus'; lead: string; hosts: { name: string; share: number; avatar: string }[]; trail?: string; note?: string; source: string }
export interface QuoteScreen extends ScreenBase { kind: 'quote'; lead: string; quote: string; speaker: string; avatar: string; episode: number; title: string; source: string }

export interface PredictionsScreen extends ScreenBase { kind: 'predictions'; lead: string; items: { text: string; who: string; avatar: string; hit: boolean; proof?: string }[]; source: string }
export interface QuizScreen extends ScreenBase { kind: 'quiz'; lead: string; title: string; trail: string; cta: string; href: string }
export interface OutroScreen extends ScreenBase { kind: 'outro'; eyebrow: string; lead: string; value: string; trail?: string; links: { label: string; href: string }[] }
export interface CommentScreen extends ScreenBase { kind: 'comment'; lead: string; comment: string; author: string; video: string; source: string }

export type RewindScreen = IntroScreen | StatScreen | ListScreen | LabelScreen | FlipScreen | PostcardScreen | NumberOneScreen | ClipScreen
  | WordScreen | CompoundScreen | VersusScreen | QuoteScreen | PredictionsScreen | CommentScreen
  | TakesScreen | TopicsScreen | GuestsScreen | GuestScreen | QuizScreen | OutroScreen;

// Which snack are you? Each answer counts towards one persona; the most counted wins.
export interface Persona { id: string; name: string; roast: string; episode: number }
export interface Quiz { personas: Persona[]; questions: { question: string; answers: [string, string][] }[] }

export interface RewindData { draft: boolean; period: string; screens: RewindScreen[]; guests: Guest[]; quiz: Quiz }

export const rewind = raw as RewindData;

export const guestById = (id: string) => {
  const guest = rewind.guests.find((item) => item.id === id);
  if (!guest) throw new Error(`No guest "${id}" in rewind-2026.json`);
  return guest;
};

export const pad = (n: number) => String(n).padStart(2, '0');

export const trackLabel = (screen: RewindScreen, number: number) =>
  screen.act.startsWith('Side') ? `${screen.act} · Track ${pad(number)} · ${screen.label}` : `${screen.act} · ${screen.label}`;

export interface Glyph { char: string; file: string; still: string; width: number }

const glyphs = glyphManifest.glyphs as Record<string, Omit<Glyph, 'char'>>;
export const glyphHeight = glyphManifest.height;
export const glyphFrames = glyphManifest.frames;
export const glyphFps = glyphManifest.fps;

export function glyphsFor(value: string): Glyph[] {
  return [...value].map((char) => {
    const glyph = glyphs[char];
    if (!glyph) throw new Error(`No voxel glyph for "${char}" in "${value}"`);
    return { char, ...glyph };
  });
}
