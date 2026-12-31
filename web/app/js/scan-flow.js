// Photographs a whole record, one part after another, with a guide over the camera's picture.
import { startCamera, stopCamera } from './camera.js';
import { WHOLE } from './corners.js';
import { GUIDE, firstMissing, framing, isNearCircle, isNearSquare, scanSteps } from './framing.js';
import { findCorners, findSheet, grab, guessDisc, imageURL, readPhoto } from './images.js';
import { KINDS } from './picture-field.js';
import { swipeBack } from './swipe.js';
import { count, h, icon, openDialog } from './ui.js';

const PROBLEMS = {
  NotAllowedError: 'CrateMate isn’t allowed to use the camera. Allow it in Settings, or choose photos instead.',
  NotFoundError: 'No camera was found. Choose photos instead.',
  NotReadableError: 'The camera is being used by another app. Close that, or choose photos instead.',
};
const UNUSABLE = 'That photo couldn’t be used. Try another one.';
/** Big enough to read a sleeve's small print, where the camera can manage it. */
const SIZE = { width: 3840, height: 2160 };

/** The outline to cut a shot from the camera by. The guide is trusted over edges found well away from it. */
async function shapeOf(kind, photo, { square, circle }) {
  // Inside can be any shape, and there's no guide to fit it to.
  if (kind === 'inside') return await findSheet(photo) ?? WHOLE;
  if (kind === 'disc') {
    const { shape, isGuess } = await guessDisc(photo);
    return !isGuess && isNearCircle(shape, circle) ? shape : circle;
  }
  const found = await findCorners(photo);
  return found && isNearSquare(found, square) ? found : square;
}

/**
 * `sides` are the vinyl's, and `have` holds the parts that already have a photo. Resolves with the photos to
 * keep, as { key, picture, from: { photo, shape } }, in the order they were taken.
 */
export function scanRecord({ sides, have = new Set() }) {
  return new Promise((resolve) => {
    const steps = scanSteps(sides);
    let at = firstMissing(steps, have), taken = [], kept = [];
    let stream = null, isStarting = false, isClosed = false, isBusy = false, shot = null, preview = '';

    const video = h('video', { playsinline: true, muted: true, autoplay: true });
    // Setting the attribute isn't enough for iPhones to play it by itself.
    video.muted = true;
    const guide = h('div', { class: 'guide' });
    const viewfinder = h('div', { class: 'viewfinder guided' }, video, guide);
    const still = h('img', { class: 'shot', alt: '' });
    const title = h('h2', {}), status = h('p', { role: 'status' }), problem = h('p', { class: 'problem', role: 'alert' });
    const chips = steps.map((step, i) => h('button', { class: 'outline pill', onclick: () => go(i) }, icon('check'), step.name));
    const strip = h('div', { class: 'scan-steps', role: 'group', 'aria-label': 'Part of the record' }, chips);

    const file = h('input', {
      type: 'file', accept: 'image/*', class: 'file',
      onchange: (event) => {
        const [chosen] = event.target.files;
        // Lets the same photo be picked again.
        event.target.value = '';
        if (chosen) read(chosen);
      },
    });
    const shutter = h('button', { class: 'shutter', 'aria-label': 'Take the photo', onclick: capture });
    const skip = h('button', { class: 'plain-button', onclick: next });
    const live = h('footer', { class: 'scan-actions' }, h('label', { class: 'plain-button file-button' }, 'Choose photo', file), shutter, skip);
    const adjust = h('button', { class: 'plain-button', onclick: reshape }, 'Adjust');
    const review = h('footer', { class: 'scan-actions' },
      h('button', { class: 'plain-button', onclick: () => go(at) }, 'Retake'), adjust,
      h('button', { class: 'wide light', onclick: use }, 'Use photo'));

    const dialog = openDialog('screen scanner scan-flow', 'Scan the record', [
      h('header', { class: 'bar' },
        h('button', { class: 'text-button', onclick: () => { if (canCancel()) dialog.close(); } }, 'Cancel'),
        title,
        h('button', { class: 'text-button', onclick: () => finish() }, 'Done')),
      strip, status, problem, viewfinder, still, live, review,
    ], {
      canClose: canCancel,
      onClose: () => {
        isClosed = true;
        stopCamera(stream);
        watcher.disconnect();
        document.removeEventListener('visibilitychange', wake);
        URL.revokeObjectURL(preview);
        resolve(kept);
      },
    });
    swipeBack(dialog, () => {
      if (!canCancel()) return false;
      dialog.close();
    });

    /** Leaving this way throws the photos away, so it asks first. "Done" keeps them. */
    function canCancel() {
      return !taken.length || confirm(`Discard the ${count(taken.length, 'photo')} taken?`);
    }

    function finish() {
      kept = taken;
      dialog.close();
    }

    const watcher = new ResizeObserver(() => {
      const side = Math.min(viewfinder.clientWidth, viewfinder.clientHeight) * GUIDE;
      if (side) guide.style.width = guide.style.height = `${side}px`;
    });
    watcher.observe(viewfinder);

    const has = (key) => have.has(key) || taken.some((each) => each.key === key);

    function show(message) {
      const step = steps[at];
      title.textContent = step.title;
      status.textContent = message ?? (shot ? 'Is this one all right?' : step.hint);
      chips.forEach((chip, i) => {
        chip.setAttribute('aria-pressed', String(i === at));
        chip.dataset.has = String(has(steps[i].key));
      });
      chips[at].scrollIntoView({ block: 'nearest', inline: 'center' });
      viewfinder.hidden = live.hidden = Boolean(shot);
      still.hidden = review.hidden = !shot;
      guide.hidden = step.kind === 'inside' || !stream;
      guide.classList.toggle('for-disc', step.kind === 'disc');
      still.classList.toggle('for-disc', step.kind === 'disc');
      shutter.disabled = !stream || isBusy;
      file.disabled = isBusy;
      skip.disabled = isBusy;
      skip.textContent = step.many && taken.some((each) => each.key === step.key) || at === steps.length - 1 ? 'Finish' : 'Skip';
      if (step.many && skip.textContent === 'Finish' && at < steps.length - 1) skip.textContent = 'Next';
    }

    function go(i) {
      if (isBusy) return;
      at = i;
      shot = null;
      problem.textContent = '';
      show();
    }

    function next() {
      if (at === steps.length - 1) finish();
      else go(at + 1);
    }

    /** Cuts out the picture for this step, ready to be looked at. */
    async function cut(photo, shape) {
      const made = await KINDS[steps[at].kind].cut(photo, shape);
      if (isClosed) return;
      shot = { picture: made, from: { photo, shape } };
      URL.revokeObjectURL(preview);
      preview = imageURL(made.thumb);
      still.src = preview;
      still.alt = `${steps[at].title}, as it was taken`;
    }

    async function work(message, job) {
      isBusy = true;
      problem.textContent = '';
      show(message);
      // Lets the message appear before the hard work starts.
      await new Promise((done) => { setTimeout(done, 30); });
      try {
        await job();
      } catch {
        problem.textContent = UNUSABLE;
      }
      isBusy = false;
      if (!isClosed) show();
    }

    async function capture() {
      if (isBusy || !stream || !video.videoWidth) return;
      const size = { width: video.videoWidth, height: video.videoHeight };
      const frame = framing(size, { width: viewfinder.clientWidth, height: viewfinder.clientHeight });
      const { kind } = steps[at];
      // Taken at once, before the camera moves. All of it for the inside.
      const photo = grab(video, kind === 'inside' ? { x: 0, y: 0, ...size } : frame.crop);
      await work('Looking at it…', async () => cut(photo, await shapeOf(kind, photo, frame)));
    }

    async function read(chosen) {
      const kind = KINDS[steps[at].kind];
      let photo = null, guessed = null;
      await work('Looking at it…', async () => {
        photo = await readPhoto(chosen);
        guessed = await kind.guess(photo);
        if (!guessed.isGuess) await cut(photo, guessed.shape);
      });
      if (!guessed?.isGuess || isClosed) return;
      const shape = await kind.edit(photo, guessed.shape, kind.unclear);
      if (shape) await work('Cutting it out…', () => cut(photo, shape));
    }

    async function reshape() {
      const kind = KINDS[steps[at].kind], { photo, shape } = shot.from;
      const chosen = await kind.edit(photo, shape, kind.hint);
      if (chosen) await work('Cutting it out…', () => cut(photo, chosen));
    }

    function use() {
      const { key, many } = steps[at];
      if (!many) taken = taken.filter((each) => each.key !== key);
      taken.push({ key, ...shot });
      shot = null;
      if (many) show('Added. Take another, or tap Next.');
      else next();
    }

    async function start() {
      if (isStarting) return;
      isStarting = true;
      show('Starting the camera…');
      try {
        const opened = await startCamera(video, SIZE);
        if (isClosed) stopCamera(opened);
        else {
          stream = opened;
          show();
        }
      } catch (error) {
        stream = null;
        if (!isClosed) {
          show();
          problem.textContent = PROBLEMS[error?.name] ?? 'The camera couldn’t start. Choose photos instead.';
        }
      }
      isStarting = false;
    }

    /** Phones stop the camera while another app is in front. */
    function wake() {
      if (document.hidden || isClosed || !stream) return;
      if (stream.getTracks().some((track) => track.readyState === 'ended')) start();
      else video.play().catch(() => {});
    }
    document.addEventListener('visibilitychange', wake);

    start();
  });
}
