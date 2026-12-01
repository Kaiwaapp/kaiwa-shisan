import { appleWebKit } from './appleWebkit';
import { env, pipeline, type TextGenerationPipeline } from '@huggingface/transformers';
import type { ModelRequest, ModelResponse } from './deviceModel';

const model = 'onnx-community/Qwen2.5-0.5B-Instruct';
const revision = '22942cb7d7ba4cc81bb4673549ca4d4614469b5e';
env.allowLocalModels = false;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

let generator: TextGenerationPipeline | undefined;
const send = (response: ModelResponse) => self.postMessage(response);

self.onmessage = async ({ data: { text, engine, maxTokens } }: MessageEvent<ModelRequest>) => {
  if (!generator) {
    if (engine === 'wasm' && env.backends.onnx.wasm) {
      // WebKit workers can import the packaged WASM factory from the app's origin.
      env.backends.onnx.wasm.wasmPaths = {
        mjs: new URL('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', import.meta.url).href,
        wasm: new URL('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', import.meta.url).href,
      };
      env.useWasmCache = false;
    }
    send({ phase: 'loading', percent: 0 });
    try {
      generator = await pipeline('text-generation', model, {
        revision, device: engine, dtype: engine === 'webgpu' ? 'q4f16' : appleWebKit(navigator.userAgent) ? 'q4' : 'q8',
        progress_callback: (event) => {
          if (event.status === 'progress' && event.file.endsWith('.onnx')) {
            send({ phase: 'loading', percent: Math.max(0, Math.min(99, Math.round(event.progress))) });
          }
        },
      });
    } catch (error) {
      const message = (error as Error)?.message ?? '';
      send({ phase: 'error', stage: /fetch|download|network|https?:\/\//i.test(message) ? 'download' : 'generation' });
      return;
    }
  }
  send({ phase: 'generating' });
  try {
    const result = await generator([{ role: 'user', content: text }], {
      max_new_tokens: maxTokens, do_sample: false, repetition_penalty: 1.12,
    });
    const generated = (result as { generated_text: string | { content: string }[] }[])[0]?.generated_text;
    const reply = (typeof generated === 'string' ? generated : generated?.at(-1)?.content)?.trim();
    if (reply) send({ phase: 'done', text: reply });
    else send({ phase: 'error', stage: 'generation' });
  } catch {
    send({ phase: 'error', stage: 'generation' });
  }
};
