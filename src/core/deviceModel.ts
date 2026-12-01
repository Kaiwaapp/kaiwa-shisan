import { appleWebKit } from './appleWebkit';
export type DownloadEngine = 'webgpu' | 'wasm';
export type DeviceEngine = 'browser' | DownloadEngine;

export type ModelRequest = { text: string; engine: DownloadEngine; maxTokens: number };
export type ModelResponse =
  | { phase: 'loading'; percent: number }
  | { phase: 'generating' }
  | { phase: 'done'; text: string }
  | { phase: 'error'; stage: 'download' | 'generation' };

export const deviceEngineChanged = 'kaiwa-device-engine-changed';
let gpuFailed = false;
let available: Promise<DownloadEngine | null> | undefined;
let worker: Worker | undefined;
let workerEngine: DownloadEngine | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let busy = false;

export function downloadedEngine(): Promise<DownloadEngine | null> {
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' || typeof window === 'undefined' || !window.isSecureContext) {
    return Promise.resolve(null);
  }
  if (appleWebKit(navigator.userAgent)) return Promise.resolve('wasm');
  if (gpuFailed) return Promise.resolve('wasm');
  available ??= (async () => {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<{ features: Set<string> } | null> } }).gpu;
    try {
      const adapter = gpu && await Promise.race([gpu.requestAdapter(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))]);
      if (adapter?.features.has('shader-f16')) return 'webgpu';
    } catch { /* Use WASM on devices that cannot initialize a GPU adapter. */ }
    return 'wasm';
  })();
  return available;
}

function clearWorker() {
  worker?.terminate();
  worker = undefined;
  workerEngine = undefined;
}

export async function generateWithDownload(request: ModelRequest, signal: AbortSignal, onProgress?: (percent: number) => void): Promise<string> {
  signal.throwIfAborted();
  if (busy) throw new DOMException('Another local generation is running', 'InvalidStateError');
  clearTimeout(idle);
  if (worker && workerEngine !== request.engine) clearWorker();
  busy = true;
  try {
    worker ??= new Worker(new URL('./deviceModel.worker.ts', import.meta.url), { type: 'module' });
    workerEngine = request.engine;
    const instance = worker;
    const text = await new Promise<string>((resolve, reject) => {
      const finish = (fn: () => void) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        instance.onmessage = null;
        instance.onerror = null;
        fn();
      };
      const abort = () => finish(() => reject(signal.reason));
      const timeout = setTimeout(() => finish(() => reject(new DOMException('Download or generation timed out', 'TimeoutError'))), 10 * 60_000);
      signal.addEventListener('abort', abort, { once: true });
      instance.onmessage = ({ data }: MessageEvent<ModelResponse>) => {
        if (data.phase === 'loading') onProgress?.(data.percent);
        if (data.phase === 'generating') onProgress?.(100);
        if (data.phase === 'done') finish(() => resolve(data.text));
        if (data.phase === 'error') finish(() => reject(new DOMException('Could not run local model', data.stage === 'download' ? 'NetworkError' : 'OperationError')));
      };
      instance.onerror = () => finish(() => reject(new DOMException('Could not start model worker', 'OperationError')));
      try { instance.postMessage(request); }
      catch (error) { finish(() => reject(error)); }
    });
    idle = setTimeout(clearWorker, 120_000);
    return text;
  } catch (error) {
    clearWorker();
    if (!signal.aborted && request.engine === 'webgpu' && (error as Error)?.name === 'OperationError') {
      gpuFailed = true;
      dispatchEvent(new Event(deviceEngineChanged));
      throw new DOMException('GPU failed; retry on CPU', 'GpuFallback');
    }
    throw error;
  } finally {
    busy = false;
  }
}
