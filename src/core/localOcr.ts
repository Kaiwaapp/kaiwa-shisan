import { createWorker, OEM } from 'tesseract.js';

export async function readImageOnDevice(image: Blob) {
  const worker = await createWorker(['jpn', 'eng'], OEM.LSTM_ONLY, {
    workerPath: new URL('../../node_modules/tesseract.js/dist/worker.min.js', import.meta.url).href,
    workerBlobURL: false,
  });
  try {
    const { data } = await worker.recognize(image);
    return data.text.trim();
  } finally {
    await worker.terminate();
  }
}
