// Reading, shrinking and saving photos.
import { WHOLE, flatten, middleSquare } from './corners.js';
import { findSleeve } from './find-sleeve.js';
import { mainColor } from './records.js';
import { loadThumb } from './store.js';

/** Plenty for a sleeve, and safely inside what iPhones let a web page draw. */
const PHOTO_PIXELS = 2400, SLEEVE_PIXELS = 1800, THUMB_PIXELS = 600, FINDING_PIXELS = 320;

function draw(source, width, height, maxPixels) {
  const scale = Math.min(1, maxPixels / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  // See-through pictures would otherwise turn black when saved.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const pixels = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);

/** The photo from a file, the right way up. */
export async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return draw(image, image.naturalWidth, image.naturalHeight, PHOTO_PIXELS);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Where the sleeve is. When its edges can't be made out, a guess for the user to put right. */
export function guessCorners(photo) {
  const { width, height } = photo;
  const found = findSleeve(pixels(draw(photo, width, height, FINDING_PIXELS)));
  if (found) return { corners: found, isGuess: false };
  // A square picture is most likely a cover that's been cropped already.
  if (Math.abs(width / height - 1) < 0.02) return { corners: WHOLE, isGuess: false };
  return { corners: middleSquare(0.85, width, height), isGuess: true };
}

/** Cuts out the sleeve, ready to save. */
export async function makeCover(photo, corners) {
  const flat = flatten(pixels(photo), corners, SLEEVE_PIXELS);
  const canvas = document.createElement('canvas');
  canvas.width = flat.width;
  canvas.height = flat.height;
  canvas.getContext('2d').putImageData(new ImageData(flat.data, flat.width, flat.height), 0, 0);
  return coverFrom(canvas);
}

export async function coverFrom(canvas) {
  const thumb = draw(canvas, canvas.width, canvas.height, THUMB_PIXELS);
  return {
    id: crypto.randomUUID(),
    photo: await encode(canvas, 0.85),
    thumb: await encode(thumb, 0.75),
    color: mainColor(pixels(draw(thumb, thumb.width, thumb.height, 40)).data),
  };
}

function encode(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob.arrayBuffer()) : reject(new Error('The photo couldn’t be saved.'))), 'image/jpeg', quality);
  });
}

export const imageURL = (buffer) => URL.createObjectURL(new Blob([buffer], { type: 'image/jpeg' }));

const thumbs = new Map();
const MOST_THUMBS = 300;

/** The address of a small cover. The ones used longest ago are let go. */
export function thumbURL(id) {
  const found = thumbs.get(id) ?? loadThumb(id).then((buffer) => (buffer ? imageURL(buffer) : null));
  thumbs.delete(id);
  thumbs.set(id, found);
  found.catch(() => thumbs.delete(id));
  if (thumbs.size > MOST_THUMBS) {
    const [oldest, url] = thumbs.entries().next().value;
    thumbs.delete(oldest);
    url.then((address) => address && URL.revokeObjectURL(address), () => {});
  }
  return found;
}
