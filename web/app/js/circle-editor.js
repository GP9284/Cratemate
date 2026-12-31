// Fits a circle around a disc by hand, on the photo as it was taken. A disc photographed at a tilt is an oval,
// so there's a dot on each of two edges to stretch it by.
import { h, openDialog } from './ui.js';

/** `start` is a disc's outline as `findDisc` gives it. Resolves with the new one, or null. */
export function editCircle(photo, start, hint) {
  return new Promise((resolve) => {
    let circle = { ...start, r2: start.r2 ?? start.r, angle: start.angle ?? 0 }, result = null, frame = null, held = null;
    const canvas = h('canvas');
    const area = h('div', { class: 'crop-area movable', tabindex: 0, role: 'application', 'aria-label': 'Circle around the vinyl. Move it with the arrow keys.' }, canvas);
    const size = h('input', {
      type: 'range', min: 0.1, max: 0.75, step: 'any', 'aria-label': 'Size of the circle',
      oninput: () => {
        const by = Number(size.value) * short() / photo.width / Math.max(circle.r, circle.r2);
        circle.r *= by;
        circle.r2 *= by;
        draw();
      },
    });
    const short = () => Math.min(photo.width, photo.height);
    const showSize = () => { size.value = Math.max(circle.r, circle.r2) * photo.width / short(); };
    showSize();

    /** Where a dot is, from the photo's top left as it's drawn. */
    function dot(i) {
      const radius = (i ? circle.r2 : circle.r) * frame.width, angle = circle.angle + i * Math.PI / 2;
      return { x: circle.x * frame.width + radius * Math.cos(angle), y: circle.y * frame.height + radius * Math.sin(angle) };
    }
    /** Puts a dot there, which sets how far out that edge is and which way it lies. */
    function stretch(i, { x, y }) {
      const across = x - circle.x * frame.width, down = y - circle.y * frame.height;
      const own = i ? 'r2' : 'r', other = circle[i ? 'r' : 'r2'], widest = 0.75 * short() / photo.width;
      // Never so narrow that it couldn't be a disc.
      circle[own] = Math.min(widest, other * 2, Math.max(other / 2, Math.hypot(across, down) / frame.width));
      circle.angle = Math.atan2(down, across) - i * Math.PI / 2;
      showSize();
      draw();
    }
    const nudges = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dots = [0, 1].map((i) => {
      const button = h('button', { class: 'corner', 'aria-label': `${i ? 'Second' : 'First'} edge of the record. Move with the arrow keys.` });
      let from = null;
      button.addEventListener('pointerdown', (event) => {
        // So that the circle isn't moved as well.
        event.stopPropagation();
        if (!event.isPrimary) return;
        from = { x: event.clientX, y: event.clientY, dot: dot(i) };
        button.setPointerCapture(event.pointerId);
      });
      button.addEventListener('pointermove', (event) => {
        if (from && event.isPrimary) stretch(i, { x: from.dot.x + event.clientX - from.x, y: from.dot.y + event.clientY - from.y });
      });
      for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, () => { from = null; });
      button.addEventListener('keydown', (event) => {
        const nudge = nudges[event.key];
        if (!nudge) return;
        event.preventDefault();
        event.stopPropagation();
        const at = dot(i);
        stretch(i, { x: at.x + nudge[0] * 0.01 * frame.width, y: at.y + nudge[1] * 0.01 * frame.width });
      });
      return button;
    });
    area.append(...dots);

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
      const nudge = nudges[event.key];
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
      outline.ellipse(frame.x + circle.x * frame.width, frame.y + circle.y * frame.height,
        circle.r * frame.width, circle.r2 * frame.width, circle.angle, 0, Math.PI * 2);
      // Dims what will be cut away.
      const outside = new Path2D(outline);
      outside.rect(0, 0, width, height);
      context.fillStyle = 'rgb(0 0 0 / 60%)';
      context.fill(outside, 'evenodd');
      context.strokeStyle = '#fff';
      context.lineWidth = 2;
      context.stroke(outline);
      // Each dot's button is 52 pixels across, about its middle.
      dots.forEach((button, i) => {
        const at = dot(i);
        button.style.transform = `translate(${frame.x + at.x - 26}px, ${frame.y + at.y - 26}px)`;
      });
    }

    const watcher = new ResizeObserver(draw);
    const dialog = openDialog('screen cropper', 'Fit the circle', [
      h('p', {}, hint), area, h('label', { class: 'circle-size' }, 'Size', size),
      h('div', { class: 'row' }, h('button', { class: 'wide dim', onclick: () => dialog.close() }, 'Cancel'),
        h('button', { class: 'wide light', onclick: () => {
        const { x, y, r, r2, angle } = circle;
        // All but round is taken as round.
        result = Math.abs(r - r2) < r * 0.01 ? { x, y, r: (r + r2) / 2 } : { x, y, r, r2, angle };
        dialog.close();
      } }, 'Crop')),
    ], {
      onClose: () => {
        watcher.disconnect();
        resolve(result);
      },
    });
    watcher.observe(area);
  });
}
