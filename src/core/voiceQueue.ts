import type { Store } from './store';
import { latestVoiceRun, parseVoiceSchedule, voiceScheduleKey, type VoiceFailure, type VoiceResult, type VoiceSchedule } from './voiceTypes';

export const voiceScheduleEvent = 'kaiwa-voice-schedule';
export const voiceProgressEvent = 'kaiwa-voice-progress';
export const maxVoiceBytes = 40 * 1024 * 1024;
const sampleRate = 16_000;
const maxSeconds = 600;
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

type VoiceProgress = { id: string; phase: 'decoding' | 'model' | 'transcribing' };
let progress: VoiceProgress | null = null;
let running = false;
export const voiceProgress = () => progress;

function setProgress(value: VoiceProgress | null) {
  progress = value;
  dispatchEvent(new Event(voiceProgressEvent));
}

class VoiceError extends Error {
  constructor(readonly failure: VoiceFailure) { super(failure); }
}

async function decode(blob: Blob) {
  let buffer: AudioBuffer;
  try {
    const context = new OfflineAudioContext(1, 1, sampleRate);
    buffer = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new VoiceError('audio');
  }
  if (buffer.duration > maxSeconds) throw new VoiceError('duration');
  if (buffer.numberOfChannels === 1) return new Float32Array(buffer.getChannelData(0));
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) mono[i] += samples[i] / buffer.numberOfChannels;
  }
  return mono;
}

function transcribe(worker: Worker, samples: Float32Array<ArrayBuffer>, id: string) {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new VoiceError('recognition')), workerTimeout);
    worker.onmessage = ({ data }: MessageEvent<VoiceResult>) => {
      if (data.phase === 'model' || data.phase === 'transcribing') setProgress({ id, phase: data.phase });
      if (data.phase === 'done') { clearTimeout(timer); resolve(data.text); }
      if (data.phase === 'error') { clearTimeout(timer); reject(new VoiceError(data.failure)); }
    };
    worker.onerror = () => { clearTimeout(timer); reject(new VoiceError('model')); };
    try { worker.postMessage(samples, [samples.buffer]); }
    catch { clearTimeout(timer); reject(new VoiceError('recognition')); }
  });
}

export async function runVoiceQueue(store: Store, automatic = false) {
  if (running) return;
  const run = async () => {
    if (running) return;
    running = true;
    let worker: Worker | undefined;
    try {
      const settings = voiceSchedule();
      if (automatic && (!settings.enabled || document.hidden)) return;
      const due = automatic ? latestVoiceRun(new Date(), settings.time) : Infinity;
      const jobs = (await store.listVoiceJobs()).filter(({ audio, failure, addedAt }) => audio && !failure && addedAt <= due)
        .sort((a, b) => a.addedAt - b.addedAt);
      for (const job of jobs) {
        try {
          setProgress({ id: job.id, phase: 'decoding' });
          const samples = await decode(job.audio!);
          worker ??= new Worker(new URL('./voiceTranscribe.worker.ts', import.meta.url), { type: 'module' });
          const transcript = await transcribe(worker, samples, job.id);
          const draft = { ...job, transcript, audio: undefined, failure: undefined };
          if (await store.updateVoiceJob(draft) && automatic && voiceSchedule().autoSave) {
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
    } finally {
      worker?.terminate();
      running = false;
      setProgress(null);
    }
  };

  if ('locks' in navigator) await navigator.locks.request('kaiwa-voice-queue', { ifAvailable: true }, (lock) => lock ? run() : undefined);
  else await run();
}
