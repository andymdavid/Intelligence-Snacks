// Rewind 2026 story player. The prototype has one screen, so "next" replays its arrival.

const SCREEN_SECONDS = 6;

type Tape = { click: () => void; clunk: () => void; setHiss: (on: boolean) => void };

function createTape(): Tape {
  const context = new AudioContext();
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const burst = (frequency: number, duration: number, level: number) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 1.4;
    const gain = context.createGain();
    const now = context.currentTime;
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

  // A quiet bed of tape hiss while sound is on.
  const hiss = context.createBufferSource();
  hiss.buffer = noise;
  hiss.loop = true;
  const hissFilter = context.createBiquadFilter();
  hissFilter.type = 'highpass';
  hissFilter.frequency.value = 3500;
  const hissGain = context.createGain();
  hissGain.gain.value = 0;
  hiss.connect(hissFilter).connect(hissGain).connect(context.destination);
  hiss.start();

  return {
    click: () => burst(2600, 0.035, 0.5),
    clunk: () => { burst(1200, 0.06, 0.6); thump(); },
    setHiss: (on) => {
      void context.resume();
      hissGain.gain.setTargetAtTime(on ? 0.012 : 0, context.currentTime, 0.2);
    },
  };
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function initRewind(root: HTMLElement) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = Number(root.dataset.frames);
  const fps = Number(root.dataset.fps);
  const screenNumber = Number(root.dataset.screen);
  const total = Number(root.dataset.total);

  const video = root.querySelector<HTMLVideoElement>('[data-ribbons]')!;
  const body = root.querySelector<HTMLElement>('[data-screen-body]')!;
  const tracking = root.querySelector<HTMLElement>('.rewind-tracking')!;
  const smear = root.querySelector<SVGFEGaussianBlurElement>('[data-smear-blur]')!;
  const typed = root.querySelector<HTMLElement>('[data-typed-target]')!;
  const typedText = typed.textContent ?? '';
  const reveals = [...root.querySelectorAll<HTMLElement>('[data-reveal]')];
  const number = root.querySelector<HTMLElement>('.rewind-number')!;
  const glyphs = [...root.querySelectorAll<HTMLElement>('[data-glyph]')];
  const tape = root.querySelector<HTMLElement>('.rewind-tape')!;
  const fill = root.querySelector<HTMLElement>('[data-tape-fill]')!;
  const packs = [...root.querySelectorAll<SVGCircleElement>('[data-pack]')];
  const toast = root.querySelector<HTMLElement>('[data-toast]')!;
  const soundButton = root.querySelector<HTMLButtonElement>('[data-sound]')!;

  if (!reducedMotion) root.classList.add('is-animated');

  let sound: Tape | undefined;
  let soundOn = false;
  let run = 0;

  // ---------- Background loop ----------
  let orientation = '';
  const chooseRibbons = () => {
    const next = innerHeight > innerWidth ? 'portrait' : 'landscape';
    if (next === orientation) return;
    orientation = next;
    video.classList.remove('is-ready');
    video.poster = `/rewind/ribbon-${next}-poster.webp`;
    if (reducedMotion) { video.classList.add('is-ready'); return; }
    video.innerHTML = `<source src="/rewind/ribbon-${next}.webm" type="video/webm"><source src="/rewind/ribbon-${next}.mp4" type="video/mp4">`;
    video.load();
    void video.play().catch(() => video.classList.add('is-ready'));
  };
  video.addEventListener('playing', () => video.classList.add('is-ready'));
  chooseRibbons();
  addEventListener('resize', chooseRibbons);

  // ---------- Sprites ----------
  const setFrame = (glyph: HTMLElement, frame: number) => {
    glyph.style.backgroundPosition = `${(frame / (frames - 1)) * 100}% 0`;
  };
  glyphs.forEach((glyph) => glyph.style.setProperty('--frames', String(frames)));

  const playSprite = (glyph: HTMLElement, id: number) => new Promise<void>((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      if (id !== run) return resolve();
      const frame = Math.min(frames - 1, Math.floor(((now - start) / 1000) * fps));
      setFrame(glyph, frame);
      if (frame < frames - 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });

  // ---------- Progress tape ----------
  let progressAnimation: Animation | undefined;
  const setPacks = (p: number) => {
    // Tape winds from the left reel onto the right as the story plays.
    packs[0]!.setAttribute('r', String(9 + (1 - p) * 8));
    packs[1]!.setAttribute('r', String(9 + p * 8));
  };
  const runProgress = () => {
    const from = (screenNumber - 1) / total;
    const to = screenNumber / total;
    progressAnimation?.cancel();
    setPacks(to);
    if (reducedMotion) { fill.style.setProperty('--progress', String(to)); return; }
    tape.style.setProperty('--spin', 'running');
    progressAnimation = fill.animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], { duration: SCREEN_SECONDS * 1000, fill: 'forwards', easing: 'linear' });
    progressAnimation.onfinish = () => tape.style.setProperty('--spin', 'paused');
  };

  // ---------- Arrival ----------
  const smearIn = () => {
    // Fast-forward landing: the frame arrives smeared sideways, like tape running past the head.
    const start = performance.now();
    const duration = 620;
    body.style.filter = 'url(#rewind-smear)';
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const k = Math.pow(1 - t, 3);
      smear.setAttribute('stdDeviation', `${(k * 70).toFixed(2)} 0`);
      if (t < 1) requestAnimationFrame(step);
      else body.style.filter = '';
    };
    requestAnimationFrame(step);
    body.animate([
      { transform: 'translateX(-9vw) skewX(-8deg)', opacity: 0 },
      { transform: 'translateX(1.2vw) skewX(1deg)', opacity: 1, offset: 0.7 },
      { transform: 'none', opacity: 1 },
    ], { duration, easing: 'cubic-bezier(.2,.8,.2,1)' });
    tracking.animate([
      { opacity: 0, backgroundPosition: '0 100%, 0 0' },
      { opacity: 1, offset: 0.25 },
      { opacity: 0, backgroundPosition: '0 0%, 0 0' },
    ], { duration: 760, easing: 'ease-out' });
  };

  const typeLabel = async (id: number) => {
    for (let i = 0; i <= typedText.length; i++) {
      if (id !== run) return;
      typed.textContent = typedText.slice(0, i);
      await wait(22);
    }
  };

  const reveal = (element: HTMLElement) => element.animate([
    { opacity: 0, transform: 'translateY(0.45em)', filter: 'blur(6px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0)' },
  ], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });

  const play = async () => {
    const id = ++run;
    number.classList.remove('is-settled');
    runProgress();

    if (reducedMotion) {
      glyphs.forEach((glyph) => setFrame(glyph, frames - 1));
      typed.textContent = typedText;
      return;
    }

    reveals.forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));
    glyphs.forEach((glyph) => setFrame(glyph, 0));
    typed.textContent = '';
    if (soundOn) sound?.click();

    smearIn();
    void typeLabel(id);
    await wait(260);
    if (id !== run) return;
    reveal(reveals[0]!);

    await wait(320);
    const landings = glyphs.map(async (glyph, index) => {
      await wait(index * 170);
      if (id !== run) return;
      await playSprite(glyph, id);
      if (id === run && soundOn) sound?.clunk();
    });
    await wait(glyphs.length * 170 + 620);
    if (id !== run) return;
    reveal(reveals[1]!);
    await wait(180);
    if (id !== run) return;
    reveal(reveals[2]!);
    await Promise.all(landings);
    if (id === run) number.classList.add('is-settled');
  };

  // ---------- Controls ----------
  let toastTimer = 0;
  const say = (message: string) => {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 1800);
  };

  const next = () => { say('Prototype · replaying this screen'); void play(); };
  const prev = () => say(`Screen ${String(screenNumber - 1).padStart(2, '0')} isn't built yet`);

  root.querySelector('[data-next]')!.addEventListener('click', next);
  root.querySelector('[data-prev]')!.addEventListener('click', prev);
  root.querySelector('[data-menu]')!.addEventListener('click', () => say('Screen list comes with the full story'));
  root.querySelector('[data-share]')!.addEventListener('click', async () => {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: 'Intelligence Snacks · Rewind 2026', url });
      else { await navigator.clipboard.writeText(url); say('Link copied'); }
    } catch { /* share sheet dismissed */ }
  });

  soundButton.addEventListener('click', () => {
    soundOn = !soundOn;
    sound ??= createTape();
    sound.setHiss(soundOn);
    if (soundOn) sound.click();
    soundButton.setAttribute('aria-pressed', String(soundOn));
    soundButton.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
  });

  // Tap the right two-thirds to advance and the left third to go back, as in story formats.
  body.addEventListener('click', (event) => {
    if (event.clientX > innerWidth / 3) next();
    else prev();
  });

  addEventListener('keydown', (event: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); next(); }
    if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); prev(); }
  });

  // Wait for fonts and the first sprite sheets so nothing pops in half-loaded.
  const sheets = glyphs.map((glyph) => new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = image.onerror = () => resolve();
    image.src = getComputedStyle(glyph).getPropertyValue('--sheet').trim().replace(/^url\(["']?|["']?\)$/g, '');
  }));
  void Promise.race([Promise.all([document.fonts.ready, ...sheets]), wait(2500)]).then(play);
}
