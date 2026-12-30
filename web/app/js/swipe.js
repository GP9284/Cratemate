// Swiping right across a screen goes back, so the button at the top needn't be reached for.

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
