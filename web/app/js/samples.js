// Made-up records with drawn covers, for trying the crate before adding any real ones.
import { coverFrom } from './images.js';
import { newRecord } from './records.js';

const SAMPLES = [
  ['Night Ferry', 'The Lamplighters', 1968, '#123a5c', '#f2c14e'], ['Orchard Songs', 'Mabel Fenn', 1971, '#d9642f', '#fbe7c6'],
  ['Slow Weather', 'Harbour Trio', 1959, '#7fb2b5', '#17333b'], ['Copper Wire', 'Static Garden', 1981, '#b5472c', '#1d1a1f'],
  ['Moth Season', 'Ida Quill', 1974, '#4b2e5c', '#e9b8c9'], ['Greenhouse', 'Palm Court Five', 1966, '#2f6b45', '#f3ecd2'],
  ['Tape Two', 'Static Garden', 1983, '#e8e2d4', '#c8372d'], ['Low Tide Radio', 'Saltmarsh', 1979, '#f0b83c', '#23405a'],
  ['The Long Corridor', 'Edwin Marsh', 1970, '#1b1b1f', '#8f8a80'], ['Pink Noise', 'Velvet Relay', 1985, '#e36a92', '#3c1240'],
  ['Paper Boats', 'Mabel Fenn', 1973, '#5a9bd0', '#ffffff'], ['Rust & Honey', 'The Lamplighters', 1972, '#8c4a21', '#f6cf73'],
  ['Late Checkout', 'Velvet Relay', 1987, '#5c3fa0', '#7ce0d3'], ['Birdsong for Engines', 'Tomas Vale', 1977, '#a9b83f', '#2b3214'],
  ['White Rooms', 'Harbour Trio', 1961, '#f5f3ee', '#2d2d33'], ['Ember Street', 'Saltmarsh', 1980, '#9c1f2e', '#f5a55a'],
];

function drawCover(index, [, , , back, front]) {
  const size = 900, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = back;
  context.fillRect(0, 0, size, size);
  context.fillStyle = context.strokeStyle = front;
  const circle = (x, y, r) => { context.beginPath(); context.arc(x, y, r, 0, Math.PI * 2); };
  switch (index % 4) {
    case 0:
      circle(size * 0.62, size * 0.6, size * 0.22);
      context.fill();
      break;
    case 1:
      context.lineWidth = 22;
      for (let r = 60; r < 330; r += 62) { circle(size / 2, size * 0.58, r); context.stroke(); }
      break;
    case 2:
      for (let i = 0; i < 6; i++) context.fillRect(110 + i * 118, 800 - i * 85, 62, i * 85 + 30);
      break;
    default:
      context.beginPath();
      context.moveTo(130, 790);
      context.lineTo(450, 330);
      context.lineTo(770, 790);
      context.fill();
  }
  return canvas;
}

/** Calls `save(record, cover)` for each one. */
export async function addSamples(save) {
  const now = Date.now();
  for (const [index, sample] of SAMPLES.entries()) {
    const cover = await coverFrom(drawCover(index, sample));
    const [title, artist, year] = sample;
    await save({
      ...newRecord(), title, artist, year, format: 'LP', dateAdded: now - index * 1000,
      coverID: cover.id, coverColor: cover.color, isSample: true,
    }, cover);
  }
}
