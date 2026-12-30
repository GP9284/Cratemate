// A record as a card to send to someone. Drawn here from scratch, so nothing hidden in a photo goes with it.
import { byline, colorOf } from './cover.js';
import { RATINGS, cssColor, inkOn, ratingName } from './records.js';
import { ICONS } from './ui.js';
import { formatAmount } from './value.js';
import { MARGIN, paragraph, signature, text, title, WIDTH } from './year-card.js';

const INSIDE = WIDTH - 2 * MARGIN, SCALE = 3, STAR = 26;
/** Very long notes would make a picture too tall to read. */
const NOTE_LINES = 12;

/** What can be added to a record's card, as [name, label]. All of it is left off until it's asked for. */
export function shareChoices(record) {
  return [
    record.rating && ['rating', 'My rating'],
    Number.isFinite(record.value) && ['value', 'What it’s worth'],
    record.notes?.trim() && ['notes', 'My notes'],
    record.discogsID && ['link', 'Discogs link'],
  ].filter(Boolean);
}

/** What goes on the card, and the `link` to send along with it. `chosen` holds names from `shareChoices`. */
export function shareContent(record, chosen) {
  const has = (name) => chosen.has(name) && shareChoices(record).some(([each]) => each === name);
  return {
    title: record.title,
    byline: byline(record),
    rating: has('rating') ? record.rating : null,
    value: has('value') ? `Worth about ${formatAmount(record.value, record.valueCurrency)}` : '',
    notes: has('notes') ? record.notes.trim() : '',
    link: has('link') ? `https://www.discogs.com/release/${record.discogsID}` : '',
  };
}

/** The card as sentences, for those who can't see it. */
export const shareText = ({ title: name, byline: by, rating, value, notes }) =>
  [name, by, rating && ratingName(rating), value, notes].filter(Boolean).join('. ');

/** Casts a shadow from a shape. Shadows aren't scaled with the drawing. */
function lift(context, shape) {
  context.save();
  context.shadowColor = 'rgb(0 0 0 / 35%)';
  context.shadowBlur = 28 * SCALE;
  context.shadowOffsetY = 10 * SCALE;
  context.fill(shape);
  context.restore();
}

/** All of the photo, whatever its shape. A record's vinyl is cut round. */
function photo(context, picture, isDisc) {
  const fit = INSIDE / Math.max(picture.width, picture.height);
  const width = isDisc ? INSIDE : picture.width * fit, height = isDisc ? INSIDE : picture.height * fit;
  const x = MARGIN + (INSIDE - width) / 2;
  return {
    height,
    draw(y) {
      const shape = new Path2D();
      if (isDisc) shape.arc(x + width / 2, y + height / 2, width / 2, 0, 2 * Math.PI);
      else shape.rect(x, y, width, height);
      lift(context, shape);
      context.save();
      context.clip(shape);
      context.drawImage(picture, x, y, width, height);
      context.restore();
    },
  };
}

/** As the library draws a record with no cover: its vinyl on a plain colour. */
function madeUpCover(context, color) {
  return {
    height: INSIDE,
    draw(y) {
      const ink = context.fillStyle;
      const square = new Path2D();
      square.rect(MARGIN, y, INSIDE, INSIDE);
      context.fillStyle = cssColor(color);
      lift(context, square);
      for (const [size, paint] of [[0.255, '#1d2226'], [0.106, '#469b96'], [0.028, '#f7ecd3']]) {
        context.fillStyle = paint;
        context.beginPath();
        context.arc(WIDTH / 2, y + INSIDE / 2, INSIDE * size, 0, 2 * Math.PI);
        context.fill();
      }
      context.fillStyle = ink;
    },
  };
}

function stars(context, rating) {
  const star = new Path2D(ICONS.star);
  return {
    height: STAR,
    draw(y) {
      context.save();
      context.translate(MARGIN - 2, y);
      context.scale(STAR / 24, STAR / 24);
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.strokeStyle = context.fillStyle;
      for (const each of RATINGS) {
        if (each <= rating) context.fill(star);
        context.stroke(star);
        context.translate(28, 0);
      }
      context.restore();
    },
  };
}

/** Notes keep their own lines. */
function notes(context, words) {
  const parts = [];
  let left = NOTE_LINES;
  for (const line of words.split('\n')) {
    if (left < 1) break;
    const part = paragraph(context, line, { font: text(17, 500), height: 23, most: left });
    left -= part.height / 23;
    parts.push(part);
  }
  return {
    height: parts.reduce((sum, part) => sum + part.height, 0),
    draw(y) {
      for (const part of parts) {
        part.draw(y);
        y += part.height;
      }
    },
  };
}

/** `picture` is the photo to put on the card, ready to draw, or null for a made-up cover. */
export function drawShareCard({ content, color, picture, isDisc }) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  // Each part with the space above it.
  const parts = [
    [0, picture ? photo(context, picture, isDisc) : madeUpCover(context, color)],
    [22, paragraph(context, content.title, { font: title(40), height: 40, most: 4 })],
    [4, paragraph(context, content.byline, { font: text(19), height: 26, most: 2 })],
    content.rating && [14, stars(context, content.rating)],
    content.value && [14, paragraph(context, content.value, { font: text(19), height: 26 })],
    content.notes && [14, notes(context, content.notes)],
    [20, { height: 28, draw: (y) => signature(context, 'CrateMate', MARGIN, y) }],
  ].filter(Boolean);
  const height = Math.ceil(2 * MARGIN + parts.reduce((sum, [space, part]) => sum + space + part.height, 0));
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  context.scale(SCALE, SCALE);
  context.fillStyle = cssColor(color);
  context.fillRect(0, 0, WIDTH, height);
  context.fillStyle = inkOn(color);
  context.textBaseline = 'top';
  context.imageSmoothingQuality = 'high';
  let y = MARGIN;
  for (const [space, part] of parts) {
    y += space;
    part.draw(y);
    y += part.height;
  }
  return canvas;
}
