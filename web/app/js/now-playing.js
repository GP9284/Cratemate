// A record on the turntable: its sleeve standing behind, and the vinyl turning with the arm working its way in.
// The app can't hear the music, so where it's got to is timed from when the needle went down.
import { byline, colorOf, coverElement, loadCover } from './cover.js';
import { dress, openDecks } from './deck-picker.js';
import { chooseDeck, chosenDeck } from './decks.js';
import {
  ABOUT_A_SIDE, ARM, armAngle, elapsedOf, holdWatch, playingSides, releaseWatch, sideTracks, songAt, startWatch, timeline, turnTime, usualSpeed,
} from './needle.js';
import { newPlay, sidesName } from './plays.js';
import { cssColor, inkOn, photoPages, vinylPhotos } from './records.js';
import { swipeBack } from './swipe.js';
import { lengthText } from './tracks.js';
import { h, icon, openDialog } from './ui.js';
import { discBackground } from './vinyl.js';

const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (time) => new Promise((done) => setTimeout(done, isCalm() ? 0 : time));
const finished = (animation) => animation.finished.catch(() => {});

/** What was last put on, kept while the app is open, so going back to it carries on where it had got to. */
let last = null;

/**
 * `history` and `keep(record)` are the library's, `picture(id, alt)` shows a photo, and `playID` is a play already
 * noted on the record's screen, so it isn't counted twice. `closed(playID)` hears which play stands for this sitting.
 */
export function openNowPlaying(record, { history, keep, picture, playID, closed }) {
  const sides = playingSides(record), color = colorOf(record);
  const lengthOf = (side) => timeline(sideTracks(record, side))?.at(-1).end ?? ABOUT_A_SIDE;
  // Not one left long ago, even with the needle lifted: putting it on again is another play.
  const resumed = last?.recordID === record.id && Date.now() - last.watch.startedAt < lengthOf(last.side) + 30 * 60_000 ? last : null;
  let side = resumed?.side ?? sides[0], watch = resumed?.watch ?? null;
  let noted = playID ?? resumed?.playID ?? null, saving = Promise.resolve();
  let isClosed = false, isTurning = false, moves = 0, drawn = '', lock = null, isLocking = false;

  const photos = new Map(vinylPhotos(record).map((photo) => [photo.side, photo.id]));
  function cover() {
    const element = coverElement(record);
    loadCover(element, record);
    return element;
  }
  /** A photo of the side, or a drawing of it with the cover as its label. */
  const face = (which) => (photos.has(which)
    ? picture(photos.get(which), '')
    : h('div', { class: 'np-drawn', style: { 'background-image': discBackground(record.vinyl) } }, h('div', { class: 'np-label' }, cover())));

  const disc = h('div', { class: 'np-disc' }, face(side));
  const vinyl = h('div', { class: 'np-record' }, disc);
  const deck = h('div', {}, vinyl);
  dress(deck, chosenDeck());
  const change = () => openDecks({ current: chosenDeck(), vinyl: discBackground(record.vinyl), choose: (id) => {
    chooseDeck(id);
    dress(deck, id);
  } });
  // The speed switch, as on a real deck, starting at what the record likely plays at unless it's been chosen.
  const usual = usualSpeed(record.format);
  let speed = record.rpm ?? usual;
  const speeds = [...new Set([33, 45, usual, speed])].sort((a, b) => a - b);
  const speedButtons = speeds.map((each) => h('button', { 'aria-label': `${each === 33 ? '33⅓' : each} rpm`, onclick: () => setSpeed(each) }, String(each)));
  const markSpeed = () => speedButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(speeds[i] === speed)));
  markSpeed();

  const front = photoPages(record).find((page) => page.side === 'front');
  const stage = h('div', { class: 'np-stage' },
    h('div', { class: speeds.length > 2 ? 'np-head three' : 'np-head' },
      h('div', { class: 'np-sleeve', 'aria-hidden': 'true' }, front ? picture(front.id, '') : cover()),
      h('div', { class: 'np-speed', role: 'group', 'aria-label': 'Speed' }, h('span', { 'aria-hidden': 'true' }, 'rpm'), speedButtons)),
    h('div', { class: 'np-deck', 'aria-hidden': 'true' }, deck));

  // One turn at 33⅓, played faster for the other speeds.
  const turning = disc.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: turnTime(33), iterations: Infinity });
  turning.pause();
  let isSpinning = false, ramp = 0;
  /** The platter takes a moment to get going, to stop and to change speed. */
  function glide() {
    cancelAnimationFrame(ramp);
    const from = turning.playState === 'running' ? turning.playbackRate : 0, start = performance.now();
    const to = isSpinning ? turnTime(33) / turnTime(speed) : 0;
    if (isSpinning) {
      turning.playbackRate = from;
      turning.play();
    }
    const step = (now) => {
      const part = Math.min(1, (now - start) / 900);
      turning.playbackRate = from + (to - from) * part;
      if (part < 1) ramp = requestAnimationFrame(step);
      else if (!isSpinning) turning.pause();
    };
    ramp = requestAnimationFrame(step);
  }
  function spin(on) {
    if (on === isSpinning || isCalm()) return;
    isSpinning = on;
    glide();
  }

  /** Remembered for the record, unless it's the usual one, so a corrected format still counts. */
  async function setSpeed(next) {
    if (next === speed) return;
    const before = record.rpm ?? null;
    speed = next;
    record.rpm = next === usual ? null : next;
    markSpeed();
    if (isSpinning) glide();
    try {
      await keep(record);
      problem.textContent = '';
    } catch {
      record.rpm = before;
      speed = before ?? usual;
      markSpeed();
      if (isSpinning) glide();
      problem.textContent = 'The speed couldn’t be saved.';
    }
  }

  /** Keeps the screen on while a side plays, where the phone allows it. */
  async function stayAwake(on) {
    if (!on) {
      lock?.release().catch(() => {});
      lock = null;
      return;
    }
    if (isLocking || lock && !lock.released || document.visibilityState !== 'visible') return;
    isLocking = true;
    try {
      lock = await navigator.wakeLock?.request('screen') ?? null;
    } catch {
      lock = null;
    }
    isLocking = false;
    if (isClosed) stayAwake(false);
  }

  const song = h('p', { class: 'np-song', role: 'status' });
  const bar = h('i'), gone = h('span'), whole = h('span');
  const progress = h('div', { class: 'np-progress' }, h('div', {}, bar), h('p', {}, gone, whole));
  const main = h('button', { class: 'wide solid', onclick: press });
  const chips = sides.map((each) => h('button', { class: 'choice', onclick: () => turnTo(each) }, `Side ${each}`));
  const counted = h('span', { role: 'status' });
  const countButton = h('button', { class: 'text-button', onclick: () => tally(side, !isCounted()) });
  const problem = h('p', { class: 'problem', role: 'alert' });
  const listing = h('ol', { class: 'np-tracks' });
  const hint = h('p', { class: 'np-hint' }, 'Timed from when the needle went down. Tap a song if yours is ahead or behind.');

  const sitting = () => history.all().find((play) => play.id === noted);
  const isCounted = () => Boolean(sitting()?.sides.includes(side));

  /** Adds a side to this sitting's play, or takes it off. One at a time, so two quick ones don't make two plays. */
  function tally(which, isPlayed) {
    saving = saving.then(async () => {
      const play = sitting();
      if (Boolean(play?.sides.includes(which)) === isPlayed) return;
      const played = isPlayed ? [...play?.sides ?? [], which].sort() : play.sides.filter((other) => other !== which);
      try {
        if (!played.length) await history.remove(play);
        else {
          const changed = play ? { ...play, sides: played } : newPlay(record, played);
          await history.save(changed);
          noted = changed.id;
        }
        problem.textContent = '';
      } catch {
        problem.textContent = 'The play couldn’t be saved.';
      }
      if (!isClosed) draw();
    });
  }

  /** Puts the needle down `from` milliseconds into the side, and counts it as played. */
  function drop(from = 0) {
    moves += 1;
    isTurning = false;
    watch = startWatch(Date.now(), from);
    tally(side, true);
    draw();
  }

  async function turnTo(next) {
    if (next === side && watch && !isOver()) return;
    const mine = ++moves;
    isTurning = true;
    const isNew = next !== side;
    side = next;
    draw();
    await wait(600);
    if (mine !== moves || isClosed) return;
    if (isNew) {
      if (!isCalm()) await finished(vinyl.animate([{ transform: 'none' }, { transform: 'translateY(-16%) rotateY(90deg)' }], { duration: 260, easing: 'ease-in' }));
      if (mine !== moves || isClosed) return;
      disc.replaceChildren(face(next));
      if (!isCalm()) await finished(vinyl.animate([{ transform: 'translateY(-16%) rotateY(-90deg)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' }));
      if (mine !== moves || isClosed) return;
    }
    drop();
  }

  /** The first time: the vinyl comes down out of the sleeve, the platter starts and the arm swings over. */
  async function putOn() {
    const mine = ++moves;
    isTurning = true;
    draw();
    if (!isCalm()) {
      await finished(vinyl.animate([{ transform: 'translateY(-75%) scale(0.85)', opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'none' }],
        { duration: 900, delay: 250, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', fill: 'backwards' }));
    }
    if (mine !== moves || isClosed) return;
    spin(true);
    await wait(500);
    if (mine !== moves || isClosed) return;
    drop();
  }

  const isOver = () => Boolean(watch && timeline(sideTracks(record, side)) && elapsedOf(watch, Date.now()) >= lengthOf(side));

  function press() {
    const next = sides[sides.indexOf(side) + 1];
    if (isOver()) turnTo(next ?? side);
    else if (watch?.heldAt) watch = releaseWatch(watch, Date.now());
    else if (watch) watch = holdWatch(watch, Date.now());
    draw();
  }

  function listSongs(tracks, times) {
    const key = `${side} ${Boolean(times)} ${tracks.map((track) => track.title).join('\n')}`;
    if (drawn === key) return;
    drawn = key;
    listing.replaceChildren(...tracks.map((track, i) => {
      const row = [h('span', { class: 'number' }, track.number), h('span', { class: 'song' }, track.title), h('span', {}, lengthText(track.length))];
      return h('li', {}, times ? h('button', { onclick: () => drop(times[i].start) }, row) : h('div', {}, row));
    }));
  }

  function draw() {
    const tracks = sideTracks(record, side), times = timeline(tracks), length = lengthOf(side);
    const elapsed = watch && !isTurning ? elapsedOf(watch, Date.now()) : 0;
    const over = !isTurning && isOver(), lifted = Boolean(watch?.heldAt);
    const playing = Boolean(watch) && !isTurning && !over && !lifted;

    const angle = !watch || isTurning || over ? ARM.rest : armAngle(elapsed / length);
    dialog.style.setProperty('--arm', `${angle}deg`);
    dialog.classList.toggle('lifted', lifted || isTurning);
    dialog.classList.toggle('sounding', playing);
    // The platter carries on when the needle is only lifted, as a real one does.
    if (watch && !isTurning) spin(!over);
    stayAwake(playing);

    listSongs(tracks, times);
    const now = times && watch && !isTurning ? songAt(times, elapsed) : -1;
    [...listing.children].forEach((row, i) => row.toggleAttribute('data-now', i === now));
    [...listing.querySelectorAll('button')].forEach((button, i) => button.setAttribute('aria-current', String(i === now)));

    const track = tracks[now];
    const said = isTurning || !watch ? `Putting on side ${side}` : over ? (sides.at(-1) === side && sides.length > 1 ? 'That’s the whole record' : `Side ${side} has finished`)
      : lifted ? 'Needle lifted' : track ? track.title : `Side ${side} is playing`;
    // Only when it changes, so VoiceOver isn't told the same thing every second.
    if (song.textContent !== said) song.textContent = said;

    progress.hidden = !times;
    bar.style.width = `${Math.min(100, elapsed / length * 100)}%`;
    gone.textContent = lengthText(Math.min(elapsed, length)) || '0:00';
    whole.textContent = lengthText(length);

    const next = sides[sides.indexOf(side) + 1];
    main.textContent = over ? (next ? `Flip to side ${next}` : `Play side ${side} again`) : lifted ? 'Drop the needle' : 'Lift the needle';
    main.disabled = !watch || isTurning;
    chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(sides[i] === side)));

    // Nothing to say about plays until the needle's down.
    const play = sitting(), isDown = Boolean(watch) && !isTurning;
    counted.textContent = !isDown ? '' : play ? `In your plays: ${sidesName(play.sides)}` : 'Not counted as a play';
    countButton.textContent = isCounted() ? `Don’t count side ${side}` : `Count side ${side}`;
    countButton.hidden = !isDown;
    hint.hidden = !times;
  }

  const dialog = openDialog('screen playing', 'Now playing', [
    h('header', { class: 'bar' },
      h('button', { class: 'outline pill', onclick: () => dialog.close() }, icon('back'), 'Back'),
      h('h2', {}, 'Now playing'),
      h('button', { class: 'outline pill', onclick: change }, 'Turntable')),
    h('div', { class: 'scroller' }, stage,
      h('div', { class: 'np-about' }, h('h3', {}, record.title), h('p', {}, byline(record))),
      song, progress, h('div', { class: 'row' }, main),
      sides.length > 1 && h('div', { class: 'row np-sides', role: 'group', 'aria-label': 'Side on the turntable' }, chips),
      h('div', { class: 'np-counted' }, counted, countButton), problem, listing, hint),
  ], {
    onClose: () => {
      isClosed = true;
      clearInterval(ticking);
      cancelAnimationFrame(ramp);
      turning.cancel();
      stayAwake(false);
      if (watch && !isTurning) last = { recordID: record.id, side, watch, playID: noted };
      saving.then(() => closed?.(sitting()?.id ?? null));
    },
  });
  swipeBack(dialog, () => dialog.close());
  dialog.style.setProperty('--record', cssColor(color));
  dialog.style.setProperty('--on-record', inkOn(color));

  const ticking = setInterval(draw, 1000);
  if (watch) draw();
  else putOn();
}
