// Which snack are you? The quiz flow and result sharing, shared by the quiz and result pages and
// the quiz layer inside the story.

// Count each answer towards its persona. On a tie, the most recent of the tied answers wins.
export function initQuiz(quiz: HTMLElement, onDone: (persona: string) => void) {
  const questions = [...quiz.querySelectorAll<HTMLFieldSetElement>('[data-question]')];
  const count = quiz.querySelector('[data-quiz-count]')!;
  let answers: string[] = [];

  questions.forEach((question, index) => {
    question.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-persona]');
      if (!button) return;
      answers[index] = button.dataset.persona!;
      button.classList.add('is-picked');
      window.setTimeout(() => {
        const next = questions[index + 1];
        if (next) {
          question.hidden = true;
          next.hidden = false;
          count.textContent = String(index + 2);
          next.querySelector('button')?.focus();
          return;
        }
        const tally = new Map<string, number>();
        answers.forEach((persona) => tally.set(persona, (tally.get(persona) ?? 0) + 1));
        const best = Math.max(...tally.values());
        onDone(answers.findLast((persona) => tally.get(persona) === best)!);
      }, 260);
    });
  });

  return {
    reset: () => {
      answers = [];
      questions.forEach((question, index) => { question.hidden = index > 0; });
      quiz.querySelectorAll('.is-picked').forEach((button) => button.classList.remove('is-picked'));
      count.textContent = '1';
    },
  };
}

// Share the result as an image, not a link. Phones get the system share sheet with the story card
// attached, so it goes straight to Instagram, X or WhatsApp. Computers have no social apps in their
// share sheet, so they get a panel instead: copy or download the image, or post the link to X or
// LinkedIn, where it unfurls into the post card. Safe to call more than once.
export function initResult(result: HTMLElement) {
  if (result.dataset.ready) return;
  result.dataset.ready = 'true';
  const actions = result.querySelector<HTMLElement>('[data-share-images]')!;
  const button = actions.querySelector<HTMLButtonElement>('[data-share]')!;
  const panel = result.querySelector<HTMLDialogElement>('[data-share-panel]')!;
  const toast = result.querySelector<HTMLElement>('[data-toast]')!;
  const { id, name } = actions.dataset;
  const phone = matchMedia('(pointer: coarse)').matches;

  const say = (message: string) => {
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.setTimeout(() => toast.classList.remove('is-visible'), 1800);
  };

  // Fetched up front, because Safari only allows sharing straight after the tap.
  const load = (format: string) => fetch(`/rewind/share/${id}-${format}.jpg`).then((response) => response.blob());
  let story: File | undefined;
  if (phone) void load('story').then((blob) => { story = new File([blob], `intelligence-snacks-${id}-story.jpg`, { type: 'image/jpeg' }); }).catch(() => {});

  button.addEventListener('click', async () => {
    const data = story && { files: [story], text: `I'm ${name}. Which snack are you? ${location.origin}/unwrapped/quiz/` };
    if (phone && data && navigator.canShare?.(data)) {
      try { await navigator.share(data); return; } catch (error) { if ((error as Error).name === 'AbortError') return; }
    }
    panel.showModal();
  });

  panel.querySelector('[data-close]')!.addEventListener('click', () => panel.close());
  // A click on the backdrop closes the panel.
  panel.addEventListener('click', (event) => { if (event.target === panel) panel.close(); });

  // The clipboard only takes PNG, so the card is redrawn as one. The ClipboardItem is created
  // inside the click with a pending blob, which Safari requires.
  const png = async () => {
    const bitmap = await createImageBitmap(await load('post'));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png'));
  };
  panel.querySelector('[data-copy-image]')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]);
      say('Image copied. Paste it into your post');
    } catch {
      say('Copying images isn\'t supported here. Try Download');
    }
  });
  panel.querySelector<HTMLElement>('[data-copy-link]')!.addEventListener('click', async (event) => {
    try {
      await navigator.clipboard.writeText((event.currentTarget as HTMLElement).dataset.copyLink!);
      say('Link copied');
    } catch {
      say('Couldn\'t copy the link');
    }
  });
}
