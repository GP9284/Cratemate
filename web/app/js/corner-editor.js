// Moves the corners of a crop by hand, on the photo as it was taken.
import { WHOLE, isUsable } from './corners.js';
import { h, openDialog } from './ui.js';

const NAMES = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner'];
const ROOM = 28;

/** Resolves with the chosen corners, or null if cancelled. */
export function editCorners(photo, start, hint) {
  return new Promise((resolve) => {
    let corners = start.map((c) => ({ ...c })), result = null, frame = null;
    const canvas = h('canvas');
    const handles = NAMES.map((name, i) => {
      const handle = h('button', { class: 'corner', 'aria-label': `${name}. Move with the arrow keys.` });
      let held = null;
      handle.addEventListener('pointerdown', (event) => {
        held = { x: event.clientX, y: event.clientY, from: corners[i] };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', (event) => {
        // Moved by as far as the finger has, so it can sit beside the corner.
        if (held) move(i, held.from.x + (event.clientX - held.x) / frame.width, held.from.y + (event.clientY - held.y) / frame.height);
      });
      for (const end of ['pointerup', 'pointercancel']) handle.addEventListener(end, () => { held = null; });
      handle.addEventListener('keydown', (event) => {
        const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!nudge) return;
        event.preventDefault();
        move(i, corners[i].x + nudge[0] * 0.01, corners[i].y + nudge[1] * 0.01);
      });
      return handle;
    });
    const area = h('div', { class: 'crop-area' }, canvas, handles);
    const crop = h('button', { class: 'wide light', onclick: () => { result = corners; dialog.close(); } }, 'Crop');

    function move(i, x, y) {
      const inside = (value) => Math.min(1, Math.max(0, value));
      corners[i] = { x: inside(x), y: inside(y) };
      draw();
    }

    function draw() {
      const { clientWidth: width, clientHeight: height } = area;
      if (!width || !height) return;
      // As large as fits, with room around it to get hold of the corners.
      const scale = Math.min((width - ROOM * 2) / photo.width, (height - ROOM * 2) / photo.height);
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
      const points = corners.map((c) => ({ x: frame.x + c.x * frame.width, y: frame.y + c.y * frame.height }));
      const outline = new Path2D(`M${points.map((p) => `${p.x} ${p.y}`).join('L')}Z`);
      // Dims what will be cut away.
      const outside = new Path2D(outline);
      outside.rect(frame.x, frame.y, frame.width, frame.height);
      context.fillStyle = 'rgb(0 0 0 / 60%)';
      context.fill(outside, 'evenodd');
      const isFine = isUsable(corners);
      context.strokeStyle = isFine ? '#fff' : '#ff5a4f';
      context.lineWidth = 2;
      context.stroke(outline);
      handles.forEach((handle, i) => { handle.style.transform = `translate(${points[i].x - 26}px, ${points[i].y - 26}px)`; });
      crop.disabled = !isFine;
    }

    const watcher = new ResizeObserver(draw);
    const dialog = openDialog('screen cropper', 'Set the corners', [
      h('p', {}, hint),
      area,
      h('button', { class: 'plain-button', onclick: () => { corners = WHOLE.map((c) => ({ ...c })); draw(); } }, 'Whole photo'),
      h('div', { class: 'row' }, h('button', { class: 'wide dim', onclick: () => dialog.close() }, 'Cancel'), crop),
    ], {
      onClose: () => {
        watcher.disconnect();
        resolve(result);
      },
    });
    watcher.observe(area);
  });
}
