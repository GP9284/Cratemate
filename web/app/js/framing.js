// The steps of a guided scan, and where its guide falls on the camera's picture.

/** How much of the view's shorter side the guide takes up. */
export const GUIDE = 0.86;
/** Kept around the guide, so there's some background to find the edges against. */
const MARGIN = 0.08;

/**
 * The part of the camera's picture to keep, in its own pixels, and where the guide sits on that part.
 * The picture fills the view, trimmed to fit, with the guide in the middle. Both sizes are { width, height }.
 */
export function framing(video, view) {
  const scale = Math.max(view.width / video.width, view.height / video.height);
  const side = Math.min(view.width, view.height) * GUIDE / scale;
  const wanted = side * (1 + 2 * MARGIN);
  const width = Math.min(video.width, wanted), height = Math.min(video.height, wanted);
  const x = side / width / 2, y = side / height / 2;
  return {
    crop: { x: (video.width - width) / 2, y: (video.height - height) / 2, width, height },
    square: [{ x: 0.5 - x, y: 0.5 - y }, { x: 0.5 + x, y: 0.5 - y }, { x: 0.5 + x, y: 0.5 + y }, { x: 0.5 - x, y: 0.5 + y }],
    circle: { x: 0.5, y: 0.5, r: x },
  };
}

/** Whether the edges found are about where the guide is, and not, say, those of a picture on the cover. */
export const isNearSquare = (found, square) => found.every((corner, i) => Math.abs(corner.x - square[i].x) < 0.12
  && Math.abs(corner.y - square[i].y) < 0.12);
export const isNearCircle = (found, circle) => Math.abs(found.x - circle.x) < 0.1 && Math.abs(found.y - circle.y) < 0.1
  && Math.abs(found.r / circle.r - 1) < 0.2;

/** Front, back, inside, then each side of the vinyl. `kind` is how its picture is cut out. */
export const scanSteps = (sides) => [
  { key: 'front', kind: 'sleeve', name: 'Front', title: 'Front of the sleeve', hint: 'Fit the sleeve in the square.' },
  { key: 'back', kind: 'back', name: 'Back', title: 'Back of the sleeve', hint: 'Turn it over, and fit the sleeve in the square.' },
  {
    key: 'inside', kind: 'inside', name: 'Inside', title: 'Inside', many: true,
    hint: 'A gatefold, liner notes, insert or label, on a plain surface. Take as many as you like.',
  },
  ...sides.map((side) => ({
    key: side, kind: 'disc', name: `Side ${side}`, title: `Side ${side} of the vinyl`,
    hint: 'Fit the record in the circle, on a plain surface that stands out from it.',
  })),
];

/** Where to start: the first part with no photo yet, or the beginning if they all have one. */
export const firstMissing = (steps, have) => Math.max(0, steps.findIndex((step) => !have.has(step.key)));
