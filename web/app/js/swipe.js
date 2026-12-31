// Swiping right across a screen goes back, so the button at the top needn't be reached for. Swiping
// sideways in the library turns to the next crate.

/** How far goes back, as a share of the width. A quick flick needn't go as far. */
const FAR = 0.3, FLICK = 40;
/** In pixels a millisecond. */
const QUICK = 0.5;
/** Dragging in these moves the text's cursor. */
const NOT_FROM = 'input, textarea, select';

export const isSwipeBack = (across, time, width) => across > width * FAR || across > FLICK && across / time > QUICK;

/** A screen of cards swiped sideways goes back with a swipe right on the first one. */
export function swipeBackFirst(pager, back) {
  let start = null;
  pager.addEventListener('touchstart', (event) => {
    const [touch] = event.touches;
    start = event.touches.length === 1 && pager.scrollLeft <= 0 ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null;
  }, { passive: true });
  pager.addEventListener('touchmove', (event) => {
    if (event.touches.length !== 1) start = null;
  }, { passive: true });
  pager.addEventListener('touchend', (event) => {
    if (!start) return;
    const [touch] = event.changedTouches, across = touch.clientX - start.x;
    if (across > 2 * Math.abs(touch.clientY - start.y) && isSwipeBack(across, event.timeStamp - start.time, pager.clientWidth)) back();
    start = null;
  }, { passive: true });
}

/** `back()` is what the screen's back button does. It returns false if the screen is staying after all. */
export function swipeBack(dialog, back) {
  let start = null;
  dialog.classList.add('swipes');
  const move = (across) => {
    dialog.classList.toggle('swiping', across > 0);
    dialog.style.setProperty('--swiped', `${across}px`);
  };

  dialog.addEventListener('pointerdown', (event) => {
    // A second finger means something else is going on.
    start = event.pointerType === 'mouse' || !event.isPrimary || event.target.closest(NOT_FROM) ? null
      : { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, isSwipe: false };
  });
  dialog.addEventListener('pointermove', (event) => {
    if (start?.id !== event.pointerId) return;
    const across = event.clientX - start.x, down = event.clientY - start.y;
    if (!start.isSwipe) {
      if (Math.hypot(across, down) < 10) return;
      // Only a drag that's clearly to the right. Anything else is left to scroll.
      if (across < Math.abs(down) * 1.5) {
        start = null;
        return;
      }
      start.isSwipe = true;
    }
    move(Math.max(0, across));
  });
  dialog.addEventListener('pointerup', (event) => {
    if (start?.id !== event.pointerId) return;
    const { isSwipe, x, time } = start;
    start = null;
    if (!isSwipe) return;
    // The screen stays where the finger left it, so a cover flies home from there.
    if (!isSwipeBack(event.clientX - x, event.timeStamp - time, dialog.clientWidth) || back() === false) move(0);
  });
  dialog.addEventListener('pointercancel', () => {
    if (start?.isSwipe) move(0);
    start = null;
  });
}

/**
 * Swiping sideways across `area` turns to what's on either side, with `panel()` sliding along under the finger.
 * A swipe starts on something matching `from`. `has(by)` says whether there's anything that way, `by` being
 * 1 for onwards and -1 for back, and `go(by)` shows it. `isOn()` says whether swiping does anything just now.
 */
export function swipeAcross(area, { from, panel, isOn, has, go }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let start = null, isSliding = false;
  /** Puts the panel back where it was, from `shown` pixels away. */
  const settle = (shown) => {
    const element = panel();
    element.style.translate = '';
    if (shown && !calm.matches) element.animate([{ translate: `${shown}px 0` }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' });
  };

  area.addEventListener('pointerdown', (event) => {
    // A second finger means something else is going on.
    start = !event.isPrimary || event.button !== 0 || isSliding || !isOn() || !event.target.closest(from) || event.target.closest(NOT_FROM) ? null
      : { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, isSwipe: false, shown: 0 };
  });
  area.addEventListener('pointermove', (event) => {
    if (start?.id !== event.pointerId) return;
    const across = event.clientX - start.x, down = event.clientY - start.y;
    if (!start.isSwipe) {
      if (Math.hypot(across, down) < 10) return;
      // Only a drag that's clearly sideways. Anything else is left to scroll.
      if (Math.abs(across) < Math.abs(down) * 1.5) {
        start = null;
        return;
      }
      start.isSwipe = true;
    }
    // With nothing that way, it only gives a little.
    start.shown = has(across < 0 ? 1 : -1) ? across : across / 4;
    panel().style.translate = `${start.shown}px 0`;
  });
  area.addEventListener('pointerup', (event) => {
    if (start?.id !== event.pointerId) return;
    const { isSwipe, shown, x, time } = start;
    start = null;
    if (!isSwipe) return;
    // A mouse would otherwise click whatever the swipe started on.
    const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
    area.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => area.removeEventListener('click', swallow, { capture: true }));

    const across = event.clientX - x, by = across < 0 ? 1 : -1, width = area.clientWidth;
    // On a wide screen it needn't go so far: no further than on a small one held sideways.
    if (!isSwipeBack(Math.abs(across), event.timeStamp - time, Math.min(width, 500)) || !has(by)) {
      settle(shown);
    } else if (calm.matches) {
      panel().style.translate = '';
      go(by);
    } else {
      // Off one side, and the next comes on from the other.
      isSliding = true;
      const turn = () => {
        isSliding = false;
        go(by);
        panel().animate([{ translate: `${by * width}px 0` }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' });
      };
      // Turned even if the slide is cut short.
      panel().animate([{ translate: `${shown}px 0` }, { translate: `${-by * width}px 0` }], { duration: 140, easing: 'ease-in', fill: 'forwards' })
        .finished.then(turn, turn);
    }
  });
  area.addEventListener('pointercancel', () => {
    if (start?.isSwipe) settle(start.shown);
    start = null;
  });
}

