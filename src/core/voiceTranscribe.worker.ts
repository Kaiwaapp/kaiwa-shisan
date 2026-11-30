import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { hasVoiceSignal, matchesVoiceLanguage, repeatingTranscript } from './voiceQuality';
import type { VoiceRequest, VoiceResult } from './voiceTypes';

const model = 'onnx-community/whisper-base';
const revision = '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c';
env.allowLocalModels = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', import.meta.url).href,
    wasm: new URL('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', import.meta.url).href,
  };
}
// A same-origin factory can be imported directly by the worker, including in WebKit.
env.useWasmCache = false;

let transcriber: AutomaticSpeechRecognitionPipeline | undefined;
const send = (message: VoiceResult) => self.postMessage(message);

self.onmessage = async ({ data: { samples, language } }: MessageEvent<VoiceRequest>) => {
  if (!hasVoiceSignal(samples)) {
    send({ phase: 'error', failure: 'empty' });
    return;
  }
  if (!transcriber) {
    send({ phase: 'model' });
    try {
      transcriber = await pipeline('automatic-speech-recognition', model, { revision, device: 'wasm', dtype: 'q8',
        progress_callback: (event) => {
          if (event.status === 'progress' && event.total > 0 && event.file.endsWith('.onnx')) {
            send({ phase: 'model', percent: Math.round(event.progress) });
          }
        },
      });
    } catch {
      send({ phase: 'error', failure: 'model' });
      return;
    }
  }
  send({ phase: 'transcribing' });
  try {
    const result = await transcriber(samples, {
      task: 'transcribe', language: language === 'auto' ? undefined : language,
      chunk_length_s: 25, stride_length_s: 4, no_repeat_ngram_size: 5,
      max_new_tokens: Math.max(40, Math.ceil(Math.min(samples.length / 16_000, 25) * 10)),
    });
    const output = Array.isArray(result) ? result[0] : result;
    const text = output?.text.trim();
    if (!text) send({ phase: 'error', failure: 'empty' });
    else if (repeatingTranscript(text) || !matchesVoiceLanguage(text, language)) send({ phase: 'error', failure: 'quality' });
    else send({ phase: 'done', text });
  } catch {
    send({ phase: 'error', failure: 'recognition' });
  }
};
