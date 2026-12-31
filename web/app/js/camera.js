// The back camera, for reading barcodes and photographing records.

/** Starts it playing in a video element. Resolves with the stream, which is stopped with `stopCamera`. */
export async function startCamera(video, { width, height }) {
  if (!navigator.mediaDevices) throw new DOMException('', 'NotFoundError');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: width }, height: { ideal: height } },
  });
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    stopCamera(stream);
    throw error;
  }
  return stream;
}

export const stopCamera = (stream) => stream?.getTracks().forEach((track) => track.stop());
