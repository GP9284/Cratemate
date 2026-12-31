// Reads the words on a photo of a sleeve or label. It all happens on the device.
import { chooseWords } from './choose-words.js';

const VENDOR = new URL('../vendor/tesseract-7.0.0/', import.meta.url).href;
let starting;

function start() {
  starting ??= (async () => {
    const { default: Tesseract } = await import(`${VENDOR}tesseract.esm.min.js`);
    const worker = await Tesseract.createWorker('eng', 1, {
      workerPath: `${VENDOR}worker.min.js`, corePath: `${VENDOR}tesseract-core-simd-lstm.wasm.js`, langPath: VENDOR.slice(0, -1),
      // The service worker keeps the files.
      cacheMethod: 'none', workerBlobURL: false,
    });
    // Covers have words anywhere, not in paragraphs.
    await worker.setParameters({ tessedit_pageseg_mode: '11' });
    return worker;
  })();
  starting.catch(() => { starting = undefined; });
  return starting;
}

/** Words worth searching for, and anything that looks like a catalogue number. `views` are looked at until one can be read. */
export async function readWords(views) {
  const worker = await start();
  let best = { words: [], numbers: [] };
  for await (const canvas of views) {
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    const found = chooseWords((data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((line) => line.words
      .map((word) => ({ text: word.text, confidence: word.confidence, height: word.bbox.y1 - word.bbox.y0, line: line.text }))));
    const worth = ({ words, numbers }) => words.length + numbers.length * 2;
    if (worth(found) > worth(best)) best = found;
    if (worth(best) >= 2) break;
  }
  return best;
}
