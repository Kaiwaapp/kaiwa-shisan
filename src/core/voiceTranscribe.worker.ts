import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { VoiceResult } from './voiceTypes';

const model = 'onnx-community/whisper-tiny';
const revision = 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7';
env.allowLocalModels = false;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

let transcriber: AutomaticSpeechRecognitionPipeline | undefined;
const send = (message: VoiceResult) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<Float32Array>) => {
  if (!transcriber) {
    send({ phase: 'model' });
    try {
      transcriber = await pipeline('automatic-speech-recognition', model, { revision, device: 'wasm', dtype: 'q8' });
    } catch {
      send({ phase: 'error', failure: 'model' });
      return;
    }
  }
  send({ phase: 'transcribing' });
  try {
    const result = await transcriber(data, { task: 'transcribe', chunk_length_s: 25, stride_length_s: 4 });
    const output = Array.isArray(result) ? result[0] : result;
    const text = output?.text.trim();
    if (text) send({ phase: 'done', text });
    else send({ phase: 'error', failure: 'empty' });
  } catch {
    send({ phase: 'error', failure: 'recognition' });
  }
};
