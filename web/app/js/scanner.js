// Reads a barcode with the camera. Safari has no reader of its own, so one comes with the app.
import { isBarcode } from './barcode.js';
import { h, openDialog } from './ui.js';

const LIBRARY = '../vendor/zxing-wasm-3.1.9/reader/';
let loading;

function loadReader() {
  loading ??= import(`${LIBRARY}index.js`).then(async ({ prepareZXingModule, readBarcodes }) => {
    const address = new URL(`${LIBRARY}zxing_reader.wasm`, import.meta.url).href;
    await prepareZXingModule({ overrides: { locateFile: () => address }, fireImmediately: true });
    return (image) => readBarcodes(image, { formats: ['EAN13', 'EAN8', 'UPCA'], maxNumberOfSymbols: 1 });
  });
  loading.catch(() => { loading = undefined; });
  return loading;
}

const PROBLEMS = {
  NotAllowedError: 'CrateMate isn’t allowed to use the camera. Allow it in Settings, or type the number instead.',
  NotFoundError: 'No camera was found. Type the number instead.',
  NotReadableError: 'The camera is being used by another app. Close that and try again.',
};

/** Resolves with the number, or null if cancelled. */
export function scanBarcode() {
  return new Promise((resolve) => {
    let stream = null, isClosed = false, result = null, last = null;
    const video = h('video', { playsinline: true, muted: true, autoplay: true });
    // Setting the attribute isn't enough for iPhones to play it by itself.
    video.muted = true;
    const hint = h('p', { role: 'status' }, 'Starting the camera…');
    const canvas = document.createElement('canvas');
    const dialog = openDialog('screen scanner', 'Scan a barcode', [
      hint, h('div', { class: 'viewfinder' }, video),
      h('div', { class: 'row' }, h('button', { class: 'wide dim', onclick: () => dialog.close() }, 'Cancel')),
    ], {
      onClose: () => {
        isClosed = true;
        stream?.getTracks().forEach((track) => track.stop());
        resolve(result);
      },
    });

    async function look(read) {
      while (!isClosed) {
        if (video.videoWidth && !document.hidden) {
          // The strip across the middle, which is where the frame is.
          const width = video.videoWidth, height = Math.min(video.videoHeight, Math.round(Math.max(width, video.videoHeight) * 0.45));
          const scale = Math.min(1, 1280 / width);
          canvas.width = Math.round(width * scale);
          canvas.height = Math.round(height * scale);
          const context = canvas.getContext('2d', { willReadFrequently: true });
          context.drawImage(video, 0, (video.videoHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
          const [found] = await read(context.getImageData(0, 0, canvas.width, canvas.height));
          if (isClosed) return;
          const code = found && isBarcode(found.text) ? found.text : null;
          // The same number twice running, as a blurred one can be misread.
          if (code && code === last) {
            result = code;
            dialog.close();
            return;
          }
          last = code ?? last;
        }
        await new Promise((done) => { setTimeout(done, 90); });
      }
    }

    (async () => {
      try {
        if (!navigator.mediaDevices) throw new DOMException('', 'NotFoundError');
        const reader = loadReader();
        // It's waited for below. Until then, a failure isn't a surprise.
        reader.catch(() => {});
        const opened = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (isClosed) {
          opened.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = opened;
        video.srcObject = stream;
        await video.play();
        const read = await reader;
        hint.textContent = 'Hold the barcode inside the frame, about a hand’s length away.';
        await look(read);
      } catch (error) {
        if (!isClosed) hint.textContent = PROBLEMS[error?.name] ?? 'The scanner couldn’t start. Type the number instead.';
      }
    })();
  });
}
