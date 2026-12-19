// Unwrapped 2026 story player: navigation, backdrops, arrival choreography, progress and sound.
// Screens mark their parts with data-in (how it arrives) and data-at (ms after the screen lands).

// Pacing: data-at times are stretched by TEMPO, and each screen then holds long enough to read.
const TEMPO = 1.4;
const READ_MS_PER_WORD = 400;
const MIN_READ_MS = 6000;
const MAX_READ_MS = 10000;
const GLYPH_STAGGER = 240;
// Voxel arrivals play a little slower than they were rendered.
const SPRITE_SPEED = 0.8;
const TYPE_MS = 30;
const LOOPS = ['ribbon', 'warp', 'floaters', 'reel'];

import { initQuiz, initResult } from './rewind-quiz';

type Tape = { context: AudioContext; click: () => void; clunk: () => void; whoosh: () => void };

function createTape(): Tape {
  const context = new AudioContext();
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const burst = (frequency: number, duration: number, level: number, sweepTo?: number) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    const gain = context.createGain();
    const now = context.currentTime;
    filter.frequency.setValueAtTime(frequency, now);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, now + duration);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start(now, Math.random() * 0.5, duration);
  };

  const thump = () => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.09);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain).connect(context.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  };

  return {
    context,
    click: () => burst(2600, 0.035, 0.5),
    clunk: () => { burst(1200, 0.06, 0.6); thump(); },
    // Fast-forward: noise sweeping up, like tape winding past the head.
    whoosh: () => burst(500, 0.32, 0.25, 4200),
  };
}

// The show's theme ("Podcast Power-Up") under the whole story: the full track, intro to final hit,
// then it starts again from the top.
const THEME = { url: '/rewind/audio/theme.m4a' };
const MUSIC_LEVEL = 0.34;
const DUCKED_LEVEL = 0.05;

type Music = { setLevel: (level: number, seconds?: number) => void };

function createMusic(context: AudioContext, file: Promise<ArrayBuffer>): Music {
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.connect(context.destination);
  let target = 0;
  void file.then((bytes) => context.decodeAudioData(bytes.slice(0))).then((buffer) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    gain.gain.setTargetAtTime(target, context.currentTime, 0.4);
  }).catch(() => {});
  return {
    setLevel: (level, seconds = 0.6) => {
      target = level;
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setTargetAtTime(level, context.currentTime, seconds / 3);
    },
  };
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const ease = 'cubic-bezier(.2,.8,.2,1)';

export function initRewind(root: HTMLElement) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = Number(root.dataset.frames);
  const fps = Number(root.dataset.fps);
  const total = Number(root.dataset.total);
  const labels = JSON.parse(root.dataset.labels ?? '[]') as string[];

  const screens = [...root.querySelectorAll<HTMLElement>('[data-screen]')];
  const screensLayer = root.querySelector<HTMLElement>('[data-screens]')!;
  const videos = new Map([...root.querySelectorAll<HTMLVideoElement>('[data-loop]')].map((video) => [video.dataset.loop!, video]));
  const tracking = root.querySelector<HTMLElement>('.rw-tracking')!;
  const smear = root.querySelector<SVGFEGaussianBlurElement>('[data-smear-blur]')!;
  const track = root.querySelector<HTMLElement>('[data-track]')!;
  const tape = root.querySelector<HTMLElement>('.rw-tape')!;
  const fill = root.querySelector<HTMLElement>('[data-tape-fill]')!;
  const packs = [...root.querySelectorAll<SVGCircleElement>('[data-pack]')];
  const toast = root.querySelector<HTMLElement>('[data-toast]')!;
  const soundButton = root.querySelector<HTMLButtonElement>('[data-sound]')!;
  const prevButton = root.querySelector<HTMLButtonElement>('[data-prev]')!;

  if (!reducedMotion) root.classList.add('is-animated');
  root.querySelectorAll<HTMLElement>('[data-glyph]').forEach((glyph) => glyph.style.setProperty('--frames', String(frames)));
  root.querySelectorAll<HTMLElement>('[data-in="type"]').forEach((element) => { element.dataset.text = element.textContent ?? ''; });

  // How long each screen stays up: its last arrival, plus reading time for every word on it.
  const durations = screens.map((screen) => {
    const lastArrival = Math.max(0, ...[...screen.querySelectorAll<HTMLElement>('[data-in]')].map((element) => Number(element.dataset.at ?? 0))) * TEMPO;
    // Count the words people read, skipping screen-reader duplicates.
    const walker = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
    let words = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('.rw-sr')) continue;
      words += (node.textContent ?? '').split(/\s+/).filter(Boolean).length;
    }
    // A clip screen holds for the clip itself, plus a beat after.
    const tv = screen.querySelector<HTMLElement>('[data-in="tv"]');
    if (tv) return Number(tv.dataset.at) * TEMPO + Number(tv.dataset.seconds) * 1000 + 1500;
    return lastArrival + 1000 + Math.min(MAX_READ_MS, Math.max(MIN_READ_MS, words * READ_MS_PER_WORD));
  });

  let index = Number(root.dataset.start) - 1;
  let run = 0;
  let sound: Tape | undefined;
  let music: Music | undefined;
  let soundOn = false;
  // Set once the viewer turns sound off themselves, so a later tap doesn't turn it back on.
  let userMuted = false;
  // Fetched up front so the theme is ready the moment sound comes on.
  const themeFile = fetch(THEME.url).then((response) => response.arrayBuffer());
  let paused = false;
  let liveClip: HTMLVideoElement | undefined;

  // ---------- Sound ----------
  // The theme sits under everything and ducks while a clip plays; it fades out when the tape stops.
  const clipPlaying = () => Boolean(liveClip && !liveClip.paused && !liveClip.ended && !liveClip.muted);
  const updateMusic = () => {
    if (!music) return;
    if (!soundOn || root.classList.contains('is-ended')) music.setLevel(0);
    else music.setLevel(clipPlaying() ? DUCKED_LEVEL : MUSIC_LEVEL);
  };
  root.querySelectorAll<HTMLVideoElement>('[data-clip]').forEach((video) => {
    for (const type of ['play', 'pause', 'ended', 'volumechange']) video.addEventListener(type, updateMusic);
  });

  // Phones only let a video play with sound if it was started from a tap, so the tap that turns
  // sound on also starts and stops each clip silently, which unlocks it for later.
  let primed = false;
  const primeClips = () => {
    if (primed) return;
    primed = true;
    root.querySelectorAll<HTMLVideoElement>('[data-clip]').forEach((video) => {
      if (video === liveClip) return;
      // Pausing straight away keeps it silent; the play() call inside the tap is what counts.
      video.muted = false;
      void video.play().catch(() => {});
      video.pause();
    });
  };

  // Called from a tap or key press, so the audio context and clips are allowed to start.
  const setSound = (on: boolean) => {
    soundOn = on;
    sound ??= createTape();
    music ??= createMusic(sound.context, themeFile);
    if (on) { void sound.context.resume(); primeClips(); sound.click(); }
    if (liveClip) {
      liveClip.muted = !on;
      if (on) liveClip.closest('[data-in="tv"]')?.classList.remove('is-muted-fallback');
    }
    root.classList.toggle('is-sound-on', on);
    soundButton.setAttribute('aria-pressed', String(on));
    soundButton.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
    updateMusic();
  };

  // ---------- Backdrops ----------
  const orientation = () => (innerHeight > innerWidth ? 'portrait' : 'landscape');
  let loadedOrientation = orientation();
  const sheetUrl = (glyph: HTMLElement) => glyph.style.getPropertyValue('--sheet').trim().replace(/^url\(["']?|["']?\)$/g, '');

  const loadLoop = (loop: string) => {
    const video = videos.get(loop);
    if (!video || video.dataset.loaded === loadedOrientation) return;
    video.dataset.loaded = loadedOrientation;
    const name = `${loop}-${loadedOrientation}`;
    video.poster = `/rewind/${name}-poster.webp`;
    if (reducedMotion) return;
    video.innerHTML = `<source src="/rewind/${name}.webm" type="video/webm"><source src="/rewind/${name}.mp4" type="video/mp4">`;
    video.preload = 'auto';
    video.load();
  };

  const setBackdrop = (backdrop: string) => {
    root.dataset.backdrop = backdrop;
    for (const [loop, video] of videos) {
      if (loop === backdrop) {
        loadLoop(loop);
        if (!reducedMotion) void video.play().catch(() => {});
      } else if (!video.paused) {
        // Let the cross-fade finish before pausing.
        setTimeout(() => { if (root.dataset.backdrop !== loop) video.pause(); }, 800);
      }
    }
  };

  addEventListener('resize', () => {
    if (orientation() === loadedOrientation) return;
    loadedOrientation = orientation();
    for (const [loop, video] of videos) {
      if (!video.dataset.loaded) continue;
      loadLoop(loop);
      if (loop === root.dataset.backdrop && !reducedMotion) void video.play().catch(() => {});
    }
  });

  const preload = (screen: HTMLElement | undefined) => {
    if (!screen) return;
    const backdrop = screen.dataset.backdrop!;
    if (LOOPS.includes(backdrop)) loadLoop(backdrop);
    screen.querySelectorAll<HTMLElement>('[data-glyph]').forEach((glyph) => { new Image().src = sheetUrl(glyph); });
    screen.querySelectorAll<HTMLVideoElement>('[data-clip]').forEach((video) => { video.preload = 'auto'; });
  };

  // ---------- Arrival pieces ----------
  const setFrame = (glyph: HTMLElement, frame: number) => {
    glyph.style.backgroundPosition = `${(frame / (frames - 1)) * 100}% 0`;
  };

  const playSprite = (glyph: HTMLElement, id: number) => new Promise<void>((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      if (id !== run) return resolve();
      const frame = Math.min(frames - 1, Math.floor(((now - start) / 1000) * fps * SPRITE_SPEED));
      setFrame(glyph, frame);
      if (frame < frames - 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });

  const typeInto = async (element: HTMLElement, text: string, id: number, speed = 22) => {
    for (let i = 0; i <= text.length; i++) {
      if (id !== run) return;
      element.textContent = text.slice(0, i);
      await wait(speed);
    }
  };

  const animateIn = (element: HTMLElement, keyframes: Keyframe[], duration = 520) =>
    element.animate(keyframes, { duration, easing: ease, fill: 'both' });

  const arrive: Record<string, (element: HTMLElement, id: number) => void> = {
    rise: (element) => animateIn(element, [
      { opacity: 0, transform: 'translateY(0.45em)', filter: 'blur(6px)' },
      { opacity: 1, transform: 'none', filter: 'blur(0)' },
    ], 750),
    pop: (element) => animateIn(element, [
      { opacity: 0, transform: 'scale(.6)' },
      { opacity: 1, transform: 'scale(1.06)', offset: 0.7 },
      { opacity: 1, transform: 'none' },
    ], 480),
    // A voxel snack drops in from above, squashes on landing and settles.
    bounce: (element) => {
      element.animate([
        { opacity: 0, transform: 'translateY(-70vh)', easing: 'cubic-bezier(.5,0,.9,.5)' },
        { opacity: 1, transform: 'translateY(0) scale(1.15, .8)', offset: 0.55, easing: 'cubic-bezier(.2,.6,.4,1)' },
        { opacity: 1, transform: 'translateY(-14%) scale(.95, 1.06)', offset: 0.78, easing: 'cubic-bezier(.5,0,.8,.5)' },
        { opacity: 1, transform: 'none' },
      ], { duration: 900, fill: 'both' });
    },
    slot: (element) => animateIn(element, [
      { opacity: 0, transform: 'translateX(-2.5rem)', filter: 'blur(4px)' },
      { opacity: 1, transform: 'none', filter: 'blur(0)' },
    ], 650),
    // A receipt line printing: revealed top to bottom with a small drop.
    print: (element) => animateIn(element, [
      { opacity: 1, clipPath: 'inset(0 0 100% 0)', transform: 'translateY(-4px)' },
      { opacity: 1, clipPath: 'inset(0 0 0% 0)', transform: 'none' },
    ], 380),
    feed: (element) => animateIn(element, [
      { opacity: 0, transform: 'translateY(-60px)' },
      { opacity: 1, transform: 'none' },
    ], 900),
    type: (element, id) => {
      element.style.opacity = '1';
      void typeInto(element, element.dataset.text ?? '', id, TYPE_MS);
    },
    // A card dealt onto the table: flies up from below with a spin and settles.
    deal: (element) => {
      animateIn(element, [
        { opacity: 0, transform: 'translateY(60vh) rotate(-25deg) scale(.8)' },
        { opacity: 1, transform: 'translateY(-2%) rotate(2deg) scale(1.02)', offset: 0.75 },
        { opacity: 1, transform: 'none' },
      ], 700);
    },
    bar: (element) => animateIn(element, [{ opacity: 1, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(1)' }], 900),
    // A rubber stamp: drops in big and lands.
    stamp: (element) => {
      animateIn(element, [{ opacity: 0, transform: 'scale(2.4) rotate(6deg)' }, { opacity: 1, transform: 'scale(.94)', offset: 0.7 }, { opacity: 1, transform: 'none' }], 320);
    },
    // The word wall fills in row by row behind the number.
    wall: (element) => {
      element.style.opacity = '1';
      [...element.children].forEach((row, i) => (row as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: i * 140, fill: 'both' }));
    },
    // Episodes light up one at a time; the ones where the idea came up flash orange.
    fill: (element, id) => {
      animateIn(element, [{ opacity: 0 }, { opacity: 1 }], 300);
      [...element.children].forEach((cell, i) => setTimeout(() => {
        if (id !== run) return;
        cell.classList.add('is-lit');
      }, 200 + i * 55));
    },
    // VU meters bounce like live audio, then settle on each host's share.
    meters: (element, id) => {
      animateIn(element, [{ opacity: 0, transform: 'translateY(1rem)' }, { opacity: 1, transform: 'none' }], 500);
      const hosts = [...element.querySelectorAll<HTMLElement>('[data-airtime]')];
      const start = performance.now();
      const BOUNCE_MS = 1900;
      const tick = (now: number) => {
        if (id !== run) return;
        const t = now - start;
        for (const host of hosts) {
          const share = Number(host.dataset.airtime);
          const settle = Math.min(1, t / BOUNCE_MS);
          const live = 0.35 + Math.random() * 0.6;
          const level = (1 - settle) * live + settle * (share / 100);
          host.querySelectorAll('i').forEach((cell, i) => cell.classList.toggle('is-lit', i < Math.round(level * 20)));
          host.querySelector<HTMLElement>('[data-share-value]')!.textContent = String(Math.round(settle < 1 ? level * 100 : share));
        }
        if (t < BOUNCE_MS) setTimeout(() => requestAnimationFrame(tick), 70);
      };
      requestAnimationFrame(tick);
    },
    // Cut to the clip: a flicker on, then the tape plays with captions and the counter running.
    tv: (element, id) => {
      animateIn(element, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0.25, offset: 0.35 }, { opacity: 1 }], 420);
      const video = element.querySelector<HTMLVideoElement>('[data-clip]');
      const osd = element.querySelector<HTMLElement>('[data-osd]');
      const caption = element.querySelector<HTMLElement>('[data-caption]');
      const captions = JSON.parse(element.dataset.captions ?? '[]') as { at: number; text: string }[];
      if (video) {
        liveClip = video;
        video.muted = !soundOn;
        video.currentTime = 0;
        // If the browser won't play it with sound, play it muted and offer the sound button instead.
        if (!paused) void video.play().catch(() => {
          video.muted = true;
          element.classList.add('is-muted-fallback');
          void video.play().catch(() => {});
        });
        updateMusic();
      }
      const start = performance.now();
      const tick = () => {
        if (id !== run) return;
        const t = video ? video.currentTime : (performance.now() - start) / 1000;
        if (osd) osd.textContent = `0:00:${String(Math.floor(t)).padStart(2, '0')}`;
        if (caption) caption.textContent = [...captions].reverse().find((line) => t >= line.at)?.text ?? '';
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    voxels: (element, id) => {
      const glyphs = [...element.querySelectorAll<HTMLElement>('[data-glyph]')];
      const landings = glyphs.map(async (glyph, i) => {
        await wait(i * GLYPH_STAGGER);
        if (id !== run) return;
        await playSprite(glyph, id);
      });
      void Promise.all(landings).then(() => { if (id === run) element.classList.add('is-settled'); });
    },
  };

  const reset = (screen: HTMLElement) => {
    screen.querySelectorAll<HTMLElement>('[data-in]').forEach((element) => {
      element.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
      element.style.opacity = '';
      if (element.dataset.in === 'type') element.textContent = reducedMotion ? element.dataset.text ?? '' : '';
      if (element.dataset.in === 'voxels') element.classList.remove('is-settled');
    });
    screen.querySelectorAll<HTMLElement>('[data-glyph]').forEach((glyph) => setFrame(glyph, reducedMotion ? frames - 1 : 0));
    screen.querySelectorAll<HTMLVideoElement>('[data-clip]').forEach((video) => { video.pause(); video.currentTime = 0; });
    screen.querySelectorAll<HTMLElement>('[data-caption]').forEach((caption) => { caption.textContent = ''; });
    screen.querySelectorAll('.is-lit').forEach((cell) => cell.classList.remove('is-lit'));
  };

  const choreograph = (screen: HTMLElement, id: number) => {
    if (reducedMotion) return;
    screen.querySelectorAll<HTMLElement>('[data-in]').forEach((element) => {
      const at = Number(element.dataset.at ?? 0);
      setTimeout(() => { if (id === run) arrive[element.dataset.in!]?.(element, id); }, at * TEMPO);
    });
  };

  // Fast-forward landing: the frame arrives smeared sideways, like tape running past the head.
  const smearIn = (screen: HTMLElement, direction: number) => {
    const start = performance.now();
    const duration = 620;
    screen.style.filter = 'url(#rw-smear)';
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      smear.setAttribute('stdDeviation', `${(Math.pow(1 - t, 3) * 70).toFixed(2)} 0`);
      if (t < 1) requestAnimationFrame(step);
      else screen.style.filter = '';
    };
    requestAnimationFrame(step);
    screen.animate([
      { transform: `translateX(${-9 * direction}vw) skewX(${-8 * direction}deg)`, opacity: 0 },
      { transform: `translateX(${1.2 * direction}vw) skewX(${direction}deg)`, opacity: 1, offset: 0.7 },
      { transform: 'none', opacity: 1 },
    ], { duration, easing: ease });
    tracking.animate([
      { opacity: 0, backgroundPosition: '0 100%, 0 0' },
      { opacity: 1, offset: 0.25 },
      { opacity: 0, backgroundPosition: '0 0%, 0 0' },
    ], { duration: 760, easing: 'ease-out' });
  };

  const smearOut = (screen: HTMLElement, direction: number) => screen.animate([
    { transform: 'none', opacity: 1, filter: 'blur(0)' },
    { transform: `translateX(${7 * direction}vw) skewX(${6 * direction}deg)`, opacity: 0, filter: 'blur(14px)' },
  ], { duration: 220, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' }).finished;

  // ---------- Progress tape ----------
  let progress: Animation | undefined;

  const setPacks = (p: number) => {
    // Tape winds from the left reel onto the right as the story plays.
    packs[0]!.setAttribute('r', String(9 + (1 - p) * 8));
    packs[1]!.setAttribute('r', String(9 + p * 8));
  };

  const runProgress = (screen: HTMLElement) => {
    const from = index / total;
    const to = (index + 1) / total;
    progress?.cancel();
    progress = undefined;
    setPacks(to);
    tape.setAttribute('aria-valuenow', String(index + 1));
    // The intro waits for Press play; with reduced motion nothing auto-advances.
    const waitsForPlay = screen.dataset.id === 'press-play';
    if (waitsForPlay || reducedMotion) {
      fill.style.transform = `scaleX(${waitsForPlay ? from : to})`;
      tape.style.setProperty('--spin', 'paused');
      return;
    }
    tape.style.setProperty('--spin', paused ? 'paused' : 'running');
    const mine = fill.animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], { duration: durations[index] ?? MIN_READ_MS, fill: 'forwards', easing: 'linear' });
    progress = mine;
    if (paused) mine.pause();
    mine.finished.then(() => {
      if (progress !== mine) return;
      tape.style.setProperty('--spin', 'paused');
      if (index + 1 < screens.length) { void go(index + 1); return; }
      // The last screen runs out: the tape clicks to a stop and the studio lights go down.
      root.classList.add('is-ended');
      music?.setLevel(0, 4);
      if (soundOn) sound?.clunk();
    }).catch(() => {});
  };

  const setPaused = (value: boolean) => {
    paused = value;
    root.classList.toggle('is-paused', paused);
    if (liveClip && !liveClip.ended) { if (paused) liveClip.pause(); else void liveClip.play().catch(() => {}); }
    if (!progress) return;
    if (paused) { progress.pause(); tape.style.setProperty('--spin', 'paused'); }
    else if (progress.playState === 'paused') { progress.play(); tape.style.setProperty('--spin', 'running'); }
  };

  // ---------- Navigation ----------
  let toastTimer = 0;
  const say = (message: string) => {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 1800);
  };

  const show = (screen: HTMLElement, direction: number) => {
    const id = ++run;
    // Moving on always resumes play.
    paused = false;
    root.classList.remove('is-paused', 'is-ended');
    updateMusic();
    screens.forEach((other) => { if (other !== screen) other.hidden = true; });
    reset(screen);
    screen.hidden = false;
    setBackdrop(screen.dataset.backdrop!);
    prevButton.disabled = index === 0;
    history.replaceState(null, '', `/unwrapped/${index + 1}/`);
    void typeInto(track, labels[index] ?? '', id, 16);
    runProgress(screen);
    preload(screens[index + 1]);
    if (soundOn) { if (direction) sound?.whoosh(); else sound?.click(); }
    if (!reducedMotion) smearIn(screen, direction || 1);
    choreograph(screen, id);
  };

  let leaving = false;
  async function go(target: number) {
    if (leaving || target === index || target < 0) return;
    if (target >= screens.length) {
      say("That's the end of the tape");
      return;
    }
    const direction = target > index ? 1 : -1;
    const current = screens[index]!;
    leaving = true;
    run++;
    progress?.cancel();
    if (!reducedMotion) await smearOut(current, direction);
    current.getAnimations().forEach((animation) => animation.cancel());
    current.querySelectorAll<HTMLVideoElement>('[data-clip]').forEach((video) => video.pause());
    liveClip = undefined;
    updateMusic();
    index = target;
    leaving = false;
    show(screens[index]!, direction);
  }

  const next = () => void go(index + 1);
  const prev = () => void go(index - 1);

  root.querySelector('[data-next]')!.addEventListener('click', next);
  prevButton.addEventListener('click', prev);
  root.querySelectorAll('[data-play]').forEach((button) => button.addEventListener('click', next));
  // The clip screen offers sound inline, since the joke lands better heard.
  root.querySelectorAll('[data-sound-nudge]').forEach((button) => button.addEventListener('click', () => {
    if (!soundOn) setSound(true);
    if (!liveClip) return;
    liveClip.muted = false;
    void liveClip.play().catch(() => {});
    liveClip.closest('[data-in="tv"]')?.classList.remove('is-muted-fallback');
  }));
  // The tracklist: pauses the story while open, and jumps to any screen.
  const menu = root.querySelector<HTMLDialogElement>('[data-menu-panel]')!;
  let pausedBeforeMenu = false;
  root.querySelector('[data-menu]')!.addEventListener('click', () => {
    pausedBeforeMenu = paused;
    setPaused(true);
    menu.querySelectorAll('[data-go]').forEach((item) => item.toggleAttribute('aria-current', Number((item as HTMLElement).dataset.go) === index));
    menu.showModal();
    menu.querySelector<HTMLElement>('[aria-current]')?.focus();
  });
  menu.querySelector('[data-menu-close]')!.addEventListener('click', () => menu.close());
  menu.addEventListener('click', (event) => {
    if (event.target === menu) { menu.close(); return; }
    const item = (event.target as HTMLElement).closest<HTMLElement>('[data-go]');
    if (!item) return;
    const target = Number(item.dataset.go);
    menu.close();
    if (target === index) return;
    pausedBeforeMenu = false;
    void go(target);
  });
  menu.addEventListener('close', () => { if (!pausedBeforeMenu && !leaving) setPaused(false); });

  // ---------- Quiz layer ----------
  // Take the quiz opens it over the story, so the music carries on. The address bar follows along
  // (/unwrapped/quiz/, then the snack's own page) so a result can still be copied and shared.
  const quizLayer = root.querySelector<HTMLDialogElement>('[data-quiz-layer]')!;
  const quizSteps = quizLayer.querySelector<HTMLElement>('[data-quiz]')!;
  const results = [...quizLayer.querySelectorAll<HTMLElement>('[data-result]')];
  const outroIndex = screens.findIndex((screen) => screen.dataset.id === 'tape-stops');
  let pausedBeforeQuiz = false;
  const quizFlow = initQuiz(quizSteps, (persona) => {
    quizSteps.hidden = true;
    for (const result of results) {
      result.hidden = result.dataset.result !== persona;
      if (!result.hidden) initResult(result);
    }
    quizLayer.scrollTop = 0;
    history.replaceState(null, '', `/unwrapped/snack/${persona}/`);
  });
  const showQuestions = () => {
    quizFlow.reset();
    quizSteps.hidden = false;
    results.forEach((result) => { result.hidden = true; });
    quizLayer.scrollTop = 0;
    history.replaceState(null, '', '/unwrapped/quiz/');
  };
  const openQuiz = () => {
    pausedBeforeQuiz = paused;
    setPaused(true);
    quizLayer.showModal();
    showQuestions();
  };
  root.querySelectorAll<HTMLAnchorElement>('.rw-screen a[href="/unwrapped/quiz/"]').forEach((link) => link.addEventListener('click', (event) => {
    event.preventDefault();
    openQuiz();
  }));
  quizLayer.querySelector('[data-quiz-close]')!.addEventListener('click', () => quizLayer.close());
  quizLayer.querySelectorAll('[data-quiz-again]').forEach((button) => button.addEventListener('click', showQuestions));
  quizLayer.querySelectorAll('[data-quiz-back]').forEach((button) => button.addEventListener('click', () => {
    pausedBeforeQuiz = false;
    quizLayer.close();
    if (outroIndex >= 0 && outroIndex !== index) void go(outroIndex);
  }));
  quizLayer.addEventListener('close', () => {
    history.replaceState(null, '', `/unwrapped/${index + 1}/`);
    if (!pausedBeforeQuiz && !leaving) setPaused(false);
  });
  root.querySelector('[data-share]')!.addEventListener('click', async () => {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: 'Intelligence Snacks · Unwrapped 2026', url });
      else { await navigator.clipboard.writeText(url); say('Link copied'); }
    } catch { /* share sheet dismissed */ }
  });

  soundButton.addEventListener('click', () => {
    setSound(!soundOn);
    userMuted = !soundOn;
  });
  // Browsers only allow sound after a tap, so the first one (usually Press play) turns it on.
  // On the opening screen only Press play (or next) does it; anyone who lands deeper in gets it from their first tap.
  const onHome = () => screens[index]?.dataset.id === 'press-play';
  const firstTouch = (event: Event) => {
    const target = event.target as HTMLElement;
    if (soundOn || userMuted || target.closest?.('[data-sound]')) return;
    if (onHome() && !target.closest?.('[data-play], [data-next]') && !['ArrowDown', 'ArrowRight', 'PageDown', 'Enter'].includes((event as KeyboardEvent).key)) return;
    setSound(true);
  };
  addEventListener('click', firstTouch, true);
  addEventListener('keydown', firstTouch, true);
  document.addEventListener('visibilitychange', () => {
    if (!sound) return;
    if (document.hidden) void sound.context.suspend();
    else if (soundOn) void sound.context.resume();
  });

  // Tap the right two-thirds to advance, the left third to go back, swipe up or down, hold to pause.
  // On a clip, tapping the picture pauses and resumes it like any video.
  let pointer: { x: number; y: number; held: boolean; timer: number; onClip: boolean } | undefined;
  screensLayer.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, a')) return;
    const state = { x: event.clientX, y: event.clientY, held: false, timer: 0, onClip: Boolean(target.closest('[data-in="tv"]')) };
    state.timer = window.setTimeout(() => { state.held = true; setPaused(true); }, 220);
    pointer = state;
  });
  addEventListener('pointerup', (event: PointerEvent) => {
    if (!pointer) return;
    const { x, y, held, timer, onClip } = pointer;
    pointer = undefined;
    clearTimeout(timer);
    const dy = event.clientY - y;
    if (held) setPaused(false);
    if (Math.abs(dy) > 50) { if (dy < 0) next(); else prev(); return; }
    if (held || Math.abs(event.clientX - x) > 30) return;
    if (onClip) { setPaused(!paused); return; }
    // The opening screen waits for Press play rather than advancing on any tap.
    if (screens[index]?.dataset.id === 'press-play') return;
    if (x < innerWidth / 3) prev(); else next();
  });
  addEventListener('pointercancel', () => {
    if (!pointer) return;
    clearTimeout(pointer.timer);
    pointer = undefined;
    setPaused(false);
  });

  let wheelLock = 0;
  addEventListener('wheel', (event: WheelEvent) => {
    if (menu.open || quizLayer.open || Math.abs(event.deltaY) < 24 || performance.now() < wheelLock) return;
    wheelLock = performance.now() + 900;
    if (event.deltaY > 0) next(); else prev();
  }, { passive: true });

  addEventListener('keydown', (event: KeyboardEvent) => {
    if (menu.open || quizLayer.open) return;
    if ((event.target as HTMLElement).closest('button, a') && (event.key === ' ' || event.key === 'Enter')) return;
    if (['ArrowDown', 'ArrowRight', 'PageDown'].includes(event.key)) { event.preventDefault(); next(); }
    else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); prev(); }
    else if (event.key === ' ') { event.preventDefault(); setPaused(!paused); say(paused ? 'Paused' : 'Playing'); }
  });

  // Wait for fonts and the first sheets so nothing pops in half-loaded.
  const first = screens[index]!;
  const sheets = [...first.querySelectorAll<HTMLElement>('[data-glyph]')].map((glyph) => new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = image.onerror = () => resolve();
    image.src = sheetUrl(glyph);
  }));
  setBackdrop(first.dataset.backdrop!);
  void Promise.race([Promise.all([document.fonts.ready, ...sheets]), wait(2500)]).then(() => show(first, 0));
}
