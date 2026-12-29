// Fits a circle around a disc by hand, on the photo as it was taken.
import { h, openDialog } from './ui.js';

/** `start` is { x, y, r }: fractions of the photo's width, height and width. Resolves with the new one, or null. */
export function editCircle(photo, start, hint) {
  return new Promise((resolve) => {
    let circle = { ...start }, result = null, frame = null, held = null;
    const canvas = h('canvas');
    const area = h('div', { class: 'crop-area movable', tabindex: 0, role: 'application', 'aria-label': 'Circle around the vinyl. Move it with the arrow keys.' }, canvas);
    const size = h('input', {
      type: 'range', min: 0.1, max: 0.75, step: 'any', 'aria-label': 'Size of the circle',
      oninput: () => { circle.r = Number(size.value) * short() / photo.width; draw(); },
    });
    const short = () => Math.min(photo.width, photo.height);
    size.value = circle.r * photo.width / short();

    function move(x, y) {
      const inside = (value) => Math.min(1, Math.max(0, value));
      circle.x = inside(x);
      circle.y = inside(y);
      draw();
    }
    area.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary) return;
      held = { x: event.clientX, y: event.clientY, from: { ...circle } };
      area.setPointerCapture(event.pointerId);
    });
    area.addEventListener('pointermove', (event) => {
      if (held && event.isPrimary) move(held.from.x + (event.clientX - held.x) / frame.width, held.from.y + (event.clientY - held.y) / frame.height);
    });
    for (const end of ['pointerup', 'pointercancel']) area.addEventListener(end, () => { held = null; });
    area.addEventListener('keydown', (event) => {
      const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!nudge) return;
      event.preventDefault();
      move(circle.x + nudge[0] * 0.01, circle.y + nudge[1] * 0.01);
    });

    function draw() {
      const { clientWidth: width, clientHeight: height } = area;
      if (!width || !height) return;
      const scale = Math.min((width - 24) / photo.width, (height - 24) / photo.height);
      frame = { width: photo.width * scale, height: photo.height * scale };
      frame.x = (width - frame.width) / 2;
      frame.y = (height - frame.height) / 2;
      const sharp = devicePixelRatio;
      if (canvas.width !== Math.round(width * sharp) || canvas.height !== Math.round(height * sharp)) {
        canvas.width = Math.round(width * sharp);
        canvas.height = Math.round(height * sharp);
      }
      const context = canvas.getContext('2d');
      context.setTransform(sharp, 0, 0, sharp, 0, 0);
      context.clearRect(0, 0, width, height);
      context.drawImage(photo, frame.x, frame.y, frame.width, frame.height);
      const outline = new Path2D();
      outline.arc(frame.x + circle.x * frame.width, frame.y + circle.y * frame.height, circle.r * frame.width, 0, Math.PI * 2);
      // Dims what will be cut away.
      const outside = new Path2D(outline);
      outside.rect(0, 0, width, height);
      context.fillStyle = 'rgb(0 0 0 / 60%)';
      context.fill(outside, 'evenodd');
      context.strokeStyle = '#fff';
      context.lineWidth = 2;
      context.stroke(outline);
    }

    const watcher = new ResizeObserver(draw);
    const dialog = openDialog('screen cropper', 'Fit the circle', [
      h('p', {}, hint), area, h('label', { class: 'circle-size' }, 'Size', size),
      h('div', { class: 'row' }, h('button', { class: 'wide dim', onclick: () => dialog.close() }, 'Cancel'),
        h('button', { class: 'wide light', onclick: () => { result = circle; dialog.close(); } }, 'Crop')),
    ], {
      onClose: () => {
        watcher.disconnect();
        resolve(result);
      },
    });
    watcher.observe(area);
  });
}
