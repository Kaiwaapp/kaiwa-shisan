import { externalVoiceMaxBytes, transcribeExternal, voiceApiKeyValue } from './voiceExternal';
import { autoPolishVoice, polishTranscript } from './voicePolish';
import { currentLang } from '../i18n';
import type { Store } from './store';
import { latestVoiceRun, parseVoiceSchedule, voiceScheduleKey, type VoiceFailure, type VoiceJob, type VoiceLanguage, type VoiceRequest, type VoiceResult, type VoiceSchedule } from './voiceTypes';

export const voiceScheduleEvent = 'kaiwa-voice-schedule';
export const voiceProgressEvent = 'kaiwa-voice-progress';
export const maxVoiceBytes = 40 * 1024 * 1024;
const sampleRate = 16_000;
export const voiceMaxSeconds = 600;
const workerTimeout = 8 * 60_000;

export function voiceSchedule(): VoiceSchedule {
  try {
    const value = parseVoiceSchedule(JSON.parse(localStorage.getItem(voiceScheduleKey) ?? 'null'));
    if (value) return value;
  } catch { /* Use the default if storage is unavailable. */ }
  return { enabled: false, time: '23:45', autoSave: false };
}

export function saveVoiceSchedule(settings: VoiceSchedule) {
  localStorage.setItem(voiceScheduleKey, JSON.stringify(settings));
  dispatchEvent(new Event(voiceScheduleEvent));
}

export type VoicePhase = { phase: 'decoding' | 'model' | 'transcribing' | 'polishing'; percent?: number };
type VoiceProgress = VoicePhase & { id: string };
let progress: VoiceProgress | null = null;
let running = false;
export const voiceProgress = () => progress;

function setProgress(value: VoiceProgress | null) {
  progress = value;
  dispatchEvent(new Event(voiceProgressEvent));
}

export class VoiceError extends Error {
  constructor(readonly failure: VoiceFailure) { super(failure); }
}

async function decode(blob: Blob) {
  const bytes = await blob.arrayBuffer();
  const AudioDecoder = window.OfflineAudioContext ??
    (window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!AudioDecoder) throw new VoiceError('audio');

  const decodeAt = (rate: number) => new Promise<AudioBuffer>((resolve, reject) => {
    const timer = setTimeout(() => reject(new VoiceError('audio')), 20_000);
    const done = (complete: () => void) => { clearTimeout(timer); complete(); };
    try {
      const context = new AudioDecoder(1, 128, rate);
      void context.decodeAudioData(bytes.slice(0),
        (decoded) => done(() => resolve(decoded)),
        (error) => done(() => reject(error)),
      )?.catch((error) => done(() => reject(error)));
    } catch (error) { done(() => reject(error)); }
  });
  let buffer: AudioBuffer;
  try { buffer = await decodeAt(sampleRate); }
  catch {
    try { buffer = await decodeAt(44_100); }
    catch { throw new VoiceError('audio'); }
  }
  if (buffer.duration > voiceMaxSeconds) throw new VoiceError('duration');

  const ratio = buffer.sampleRate / sampleRate;
  const mono = new Float32Array(Math.floor(buffer.length / ratio));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) {
      const position = i * ratio;
      const index = Math.floor(position);
      const fraction = position - index;
      const sample = samples[index] + ((samples[index + 1] ?? samples[index]) - samples[index]) * fraction;
      mono[i] += sample / buffer.numberOfChannels;
    }
  }
  return mono;
}

function makeWorker() {
  return new Worker(new URL('./voiceTranscribe.worker.ts', import.meta.url), { type: 'module' });
}

function transcribe(worker: Worker, request: VoiceRequest, onProgress: (phase: VoicePhase) => void, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const finish = (complete: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.onmessage = worker.onerror = null;
      complete();
    };
    const abort = () => finish(() => reject(signal?.reason));
    const timer = setTimeout(() => finish(() => reject(new VoiceError('recognition'))), workerTimeout);
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<VoiceResult>) => {
      if (data.phase === 'model' || data.phase === 'transcribing') onProgress(data);
      if (data.phase === 'done') finish(() => resolve(data.text));
      if (data.phase === 'error') finish(() => reject(new VoiceError(data.failure)));
    };
    worker.onerror = () => finish(() => reject(new VoiceError('model')));
    try { worker.postMessage(request, [request.samples.buffer]); }
    catch { finish(() => reject(new VoiceError('recognition'))); }
  });
}

export async function transcribeRecording(
  audio: Blob, language: VoiceLanguage, onProgress: (phase: VoicePhase) => void, signal: AbortSignal,
) {
  signal.throwIfAborted();
  onProgress({ phase: 'decoding' });
  const samples = await decode(audio);
  signal.throwIfAborted();
  const worker = makeWorker();
  try { return await transcribe(worker, { samples, language }, onProgress, signal); }
  finally { worker.terminate(); }
}

export async function runVoiceQueue(store: Store, automatic = false, retryId?: string, preferredLanguage?: VoiceLanguage, external = false) {
  if (running) return false;
  const run = async () => {
    if (running) return false;
    running = true;
    let worker: Worker | undefined;
    try {
      const settings = voiceSchedule();
      const polishAutomatically = autoPolishVoice();
      if (automatic && (!settings.enabled || document.hidden)) return false;
      const due = automatic ? latestVoiceRun(new Date(), settings.time) : Infinity;
      const jobs = (await store.listVoiceJobs()).filter(({ id, audio, failure, addedAt }) => audio && (retryId ? id === retryId : !failure && addedAt <= due))
        .sort((a, b) => a.addedAt - b.addedAt);
      const toPolish: VoiceJob[] = [];
      for (const job of jobs) {
        try {
          const audio = job.audio!;
          const language = preferredLanguage ?? job.language ?? currentLang();
          let transcript: string;
          if (external) {
            const key = voiceApiKeyValue();
            if (!key) throw new VoiceError('external-auth');
            if (audio.size > externalVoiceMaxBytes) throw new VoiceError('external-size');
            setProgress({ id: job.id, phase: 'transcribing' });
            const result = await transcribeExternal(audio, language, key, AbortSignal.timeout(workerTimeout))
              .catch(() => { throw new VoiceError('external'); });
            if (result.failure) throw new VoiceError(result.failure);
            if (!result.text) throw new VoiceError('empty');
            transcript = result.text;
          } else {
            setProgress({ id: job.id, phase: 'decoding' });
            const samples = await decode(audio);
            worker ??= makeWorker();
            transcript = await transcribe(worker, { samples, language }, (phase) => setProgress({ id: job.id, ...phase }));
          }
          const draft = { ...job, language, transcript, audio: undefined, failure: undefined };
          if (!await store.updateVoiceJob(draft)) continue;
          if (polishAutomatically) {
            toPolish.push(draft);
          } else if (automatic && voiceSchedule().autoSave) {
            try { await store.saveVoiceDraft(draft); }
            catch { await store.updateVoiceJob({ ...draft, failure: 'save' }); }
          }
        } catch (error) {
          const failure = error instanceof VoiceError ? error.failure : 'recognition';
          await store.updateVoiceJob({ ...job, failure });
          if (failure === 'model' || failure === 'recognition') {
            worker?.terminate();
            worker = undefined;
          }
          if (failure === 'model') break;
        }
      }
      // Release the recognition model before loading a second model on memory-constrained devices.
      worker?.terminate();
      worker = undefined;
      for (const draft of toPolish) {
        setProgress({ id: draft.id, phase: 'polishing' });
        let polishedTranscript: string | undefined;
        try {
          polishedTranscript = await polishTranscript(draft.transcript ?? '', AbortSignal.timeout(workerTimeout),
            (percent) => setProgress({ id: draft.id, phase: 'polishing', percent }));
        } catch { /* The original remains available for review or another attempt. */ }
        await store.updateVoiceJob({ ...draft, polishedTranscript, polishFailed: !polishedTranscript }).catch(() => {});
      }
      return jobs.length > 0;
    } finally {
      worker?.terminate();
      running = false;
      setProgress(null);
    }
  };

  if (navigator.locks) return navigator.locks.request('kaiwa-voice-queue', { ifAvailable: true }, (lock) => lock ? run() : false);
  return run();
}
