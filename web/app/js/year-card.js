// Draws a card of the year in review as a picture, so what's on screen is exactly what gets shared.
import { cssColor, inkOn, plainColor } from './records.js';

export const WIDTH = 390, MARGIN = 28;
export const CARD = { width: WIDTH, height: 693 };
const GAP = 18, INSIDE = WIDTH - 2 * MARGIN;
// The icon's colours.
const COLORS = {
  totals: 0x29445d, topArtist: 0xbd4129, topGenre: 0x2b7470, oneSided: 0x5e3317, busiestMonth: 0xfdce4c,
  streak: 0xf38b2c, added: 0x469b96, unplayed: 0xf7ecd3,
};

/** Behind the card, matching the cover where there's one record on it. */
export const cardColor = (card) => COLORS[card.type] ?? card.played?.record?.coverColor ?? plainColor(card.played?.record);

export const title = (size) => `800 ${size}px "Sofia Sans Condensed", sans-serif`;
export const text = (size, weight = 700) => `${weight} ${size}px "Sofia Sans", sans-serif`;

export const loadFonts = () => Promise.all([title(40), text(20), text(20, 500)].map((font) => document.fonts.load(font))).catch(() => {});

/** Words broken into lines no wider than `width`. What doesn't fit ends in an ellipsis. */
function wrap(context, words, width, most) {
  const lines = [''];
  for (const word of words.split(/\s+/).filter(Boolean)) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (context.measureText(longer).width <= width || !lines.at(-1)) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  const shorten = (line) => {
    let short = line;
    while (short && context.measureText(`${short}…`).width > width) short = short.slice(0, -1);
    return `${short.trimEnd()}…`;
  };
  return lines.slice(0, most).map((line, i) => {
    const isCutOff = i === most - 1 && lines.length > most;
    return isCutOff || context.measureText(line).width > width ? shorten(line) : line;
  });
}

/** Lines of one size. Returns its height, and draws it when given somewhere to start. */
export function paragraph(context, words, { font, height, most = 3, x = MARGIN, width = INSIDE }) {
  context.font = font;
  const lines = wrap(context, words, width, most);
  return {
    height: lines.length * height,
    draw(y) {
      context.font = font;
      lines.forEach((line, i) => context.fillText(line, x, y + i * height));
    },
  };
}

/** The app's name, lettered as on its icon. */
export function signature(context, words, x, y) {
  context.save();
  context.font = title(24);
  context.lineJoin = 'round';
  context.lineWidth = 7;
  context.strokeStyle = '#1f3143';
  context.strokeText(words, x, y);
  context.fillStyle = '#f7ecd3';
  context.fillText(words, x, y);
  context.restore();
}

/** A square picture of a record, or its name on a plain colour when it has none. */
function sleeve(context, played, picture, x, y, side) {
  const ink = context.fillStyle;
  if (picture) {
    const least = Math.min(picture.width, picture.height);
    context.drawImage(picture, (picture.width - least) / 2, (picture.height - least) / 2, least, least, x, y, side, side);
    return;
  }
  const color = played.record?.coverColor ?? plainColor(played.record);
  context.fillStyle = cssColor(color);
  context.fillRect(x, y, side, side);
  context.fillStyle = inkOn(color);
  if (side >= 60) {
    const size = Math.max(10, side / 9);
    paragraph(context, played.title, { font: title(size), height: size * 1.05, x: x + side * 0.1, width: side * 0.8 }).draw(y + side * 0.1);
  }
  context.fillStyle = ink;
}

/** How a block is laid out: its height, and how to draw it from `y`. Pictures take what `room` there is. */
function layout(context, block, pictures, room) {
  const { kind } = block;
  if (kind === 'heading') return paragraph(context, block.text, { font: title(46), height: 46, most: 2 });
  if (kind === 'big') return paragraph(context, block.text, { font: title(54), height: 56 });
  if (kind === 'line') return paragraph(context, block.text, { font: text(22), height: 28 });
  if (kind === 'number') {
    return {
      height: 100,
      draw(y) {
        context.font = title(78);
        context.fillText(String(block.value), MARGIN, y);
        context.font = text(22);
        context.fillText(block.unit, MARGIN, y + 72);
      },
    };
  }
  if (kind === 'name') {
    const name = paragraph(context, block.title, { font: title(34), height: 36, most: 2 });
    const artist = paragraph(context, block.artist, { font: text(20, 500), height: 26, most: 2 });
    return { height: name.height + artist.height, draw(y) { name.draw(y); artist.draw(y + name.height); } };
  }
  if (kind === 'row') {
    const at = { x: MARGIN + 82, width: INSIDE - 82 };
    const name = paragraph(context, block.played.title, { ...at, font: text(19), height: 23, most: 2 });
    const detail = paragraph(context, block.detail, { ...at, font: text(16, 500), height: 21, most: 1 });
    return {
      height: 68,
      draw(y) {
        sleeve(context, block.played, pictures.get(block.played.id), MARGIN, y, 68);
        const top = y + (68 - name.height - detail.height) / 2;
        name.draw(top);
        detail.draw(top + name.height);
      },
    };
  }
  if (kind === 'cover') {
    const side = Math.min(INSIDE, room), x = MARGIN + (INSIDE - side) / 2;
    return {
      height: side,
      draw(y) {
        // Lifted off the card, which is much the same colour. Shadows aren't scaled with the drawing.
        const scale = context.getTransform().a, ink = context.fillStyle;
        context.save();
        context.shadowColor = 'rgb(0 0 0 / 35%)';
        context.shadowBlur = 26 * scale;
        context.shadowOffsetY = 8 * scale;
        context.fillRect(x, y, side, side);
        context.restore();
        context.fillStyle = ink;
        sleeve(context, block.played, pictures.get(block.played.id), x, y, side);
      },
    };
  }
  const { records, columns } = block, rows = Math.ceil(records.length / columns);
  const side = Math.max(0, Math.min((INSIDE - 8 * (columns - 1)) / columns, (room - 8 * (rows - 1)) / rows));
  return {
    height: rows * side + 8 * (rows - 1),
    draw(y) {
      records.forEach((played, i) => sleeve(context, played, pictures.get(played.id),
        MARGIN + (i % columns) * (side + 8), y + Math.floor(i / columns) * (side + 8), side));
    },
  };
}

/** `pictures` maps a record's ID to its cover, ready to draw. */
export function drawCard({ blocks, color, footer, pictures, scale = 3 }) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD.width * scale;
  canvas.height = CARD.height * scale;
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.fillStyle = cssColor(color);
  context.fillRect(0, 0, CARD.width, CARD.height);
  context.fillStyle = inkOn(color);
  context.textBaseline = 'top';
  context.imageSmoothingQuality = 'high';

  const isPicture = (block) => block.kind === 'cover' || block.kind === 'grid';
  const gap = (i) => (i === 0 ? 0 : blocks[i].kind === 'row' && blocks[i - 1].kind === 'row' ? 12 : GAP);
  // The words are measured first, and a picture gets the space they leave.
  const taken = blocks.reduce((sum, block, i) => sum + gap(i) + (isPicture(block) ? 0 : layout(context, block, pictures, 0).height), 0);
  const bottom = CARD.height - MARGIN - 20;
  const room = bottom - GAP - MARGIN - taken;
  let y = MARGIN;
  blocks.forEach((block, i) => {
    const part = layout(context, block, pictures, room);
    y += gap(i);
    part.draw(y);
    y += part.height;
  });
  signature(context, footer, MARGIN, bottom - 6);
  return canvas;
}
