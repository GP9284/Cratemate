// Reading, shrinking and saving photos.
import { inBackground } from './background.js';
import { WHOLE, around, inset, middleSquare } from './corners.js';
import { mainColor } from './records.js';
import { loadPhoto, loadThumb, saveThumb } from './store.js';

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

/** Part of the camera's picture as it is now. `region` is in the video's own pixels. */
export function grab(video, { x, y, width, height }) {
  const scale = Math.min(1, PHOTO_PIXELS / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(video, x, y, width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The part of a photo between four corners, made square-on. */
const flattened = async (photo, ...how) => canvasFrom(await inBackground('flatten', pixels(photo), ...how));

/** The sleeve's corners, a hair inside its edges, or null if they can't be made out. */
export async function findCorners(photo) {
  const found = await inBackground('findSleeve', pixels(draw(photo, photo.width, photo.height, FINDING_PIXELS)));
  return found && inset(found, 0.008);
}

/** Where the sleeve is. When its edges can't be made out, a guess for the user to put right. */
export async function guessCorners(photo) {
  const { width, height } = photo;
  const found = await findCorners(photo);
  if (found) return { corners: found, isGuess: false };
  // A square picture is most likely a cover that's been cropped already.
  if (Math.abs(width / height - 1) < 0.02) return { corners: WHOLE, isGuess: false };
  return { corners: middleSquare(0.85, width, height), isGuess: true };
}

/** The corners of a gatefold, an insert or a page of liner notes, or null if it can't be told apart from what's around it. */
export async function findSheet(photo) {
  const small = pixels(draw(photo, photo.width, photo.height, FINDING_PIXELS));
  const found = await inBackground('findSleeve', small, { anyShape: true });
  return found && inset(found, 0.008);
}

/** Where the sheet is. All of the photo when that can't be told, which is no worse than not looking. */
export async function guessSheet(photo) {
  return { shape: await findSheet(photo) ?? WHOLE, isGuess: false };
}

/** Cuts out the sleeve, ready to save. */
export async function makeCover(photo, corners) {
  return coverFrom(await flattened(photo, corners, SLEEVE_PIXELS));
}

/** Cuts out something that needn't be square, such as a gatefold. */
export async function makeWhole(photo, corners) {
  return coverFrom(await flattened(photo, corners, PHOTO_PIXELS, { keepShape: true }));
}

/** Where the disc is, as `findDisc` gives it: a circle, or an oval if it was taken at a tilt. */
export async function guessDisc(photo) {
  const { width, height } = photo;
  const found = await inBackground('findDisc', pixels(draw(photo, width, height, 160)));
  const r = Math.min(width, height) * 0.45 / width;
  // Slightly inside the edge, so none of the table shows.
  if (!found) return { shape: { x: 0.5, y: 0.5, r }, isGuess: true };
  return { shape: { ...found, r: found.r * 0.98, ...(found.r2 && { r2: found.r2 * 0.98 }) }, isGuess: false };
}

/** Cuts out the square around the disc, rounding it if it's an oval. It's shown as a circle. */
export const makeDisc = (photo, circle) => makeCover(photo, around(circle, photo.width, photo.height));

/** Ways to look at a photo for reading its words, likeliest first: the sleeve, the middle of a disc, then all of it. */
export async function* viewsForReading(photo) {
  const { corners, isGuess } = await guessCorners(photo);
  if (!isGuess) yield await flattened(photo, corners, 1500);
  const disc = await guessDisc(photo);
  if (!disc.isGuess) {
    // The label is about a third of the way across a disc.
    const { r, r2 = r } = disc.shape;
    const label = around({ ...disc.shape, r: r * 0.42, r2: r2 * 0.42 }, photo.width, photo.height);
    const flat = await flattened(photo, label, 1200);
    // Small words are read better when they're bigger.
    yield enlarge(flat, 1200);
  }
  yield photo;
}

function canvasFrom({ data, width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

function enlarge(source, side) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, side, side);
  return canvas;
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

/** A picture's small copy, made again from the full one if it has been lost. Null if there's neither. */
export async function thumbFor(id) {
  const kept = await loadThumb(id);
  if (kept) return kept;
  const photo = await loadPhoto(id);
  if (!photo) return null;
  const full = await readPhoto(new Blob([photo], { type: 'image/jpeg' }));
  const thumb = await encode(draw(full, full.width, full.height, THUMB_PIXELS), 0.75);
  // It's still of use if it can't be kept.
  await saveThumb(id, thumb).catch(() => {});
  return thumb;
}

/** The address of a small cover. The ones used longest ago are let go. */
export function thumbURL(id) {
  const found = thumbs.get(id) ?? thumbFor(id).then((buffer) => (buffer ? imageURL(buffer) : null));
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
