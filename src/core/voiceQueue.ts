import { currentLang } from '../i18n';
import type { Store } from './store';
import { latestVoiceRun, parseVoiceSchedule, voiceScheduleKey, type VoiceFailure, type VoiceLanguage, type VoiceRequest, type VoiceResult, type VoiceSchedule } from './voiceTypes';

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

type VoiceProgress = { id: string; phase: 'decoding' | 'model' | 'transcribing'; percent?: number };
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
  if (buffer.duration > maxSeconds) throw new VoiceError('duration');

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

function transcribe(worker: Worker, request: VoiceRequest, id: string) {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new VoiceError('recognition')), workerTimeout);
    worker.onmessage = ({ data }: MessageEvent<VoiceResult>) => {
      if (data.phase === 'model' || data.phase === 'transcribing') setProgress({ id, phase: data.phase, percent: data.percent });
      if (data.phase === 'done') { clearTimeout(timer); resolve(data.text); }
      if (data.phase === 'error') { clearTimeout(timer); reject(new VoiceError(data.failure)); }
    };
    worker.onerror = () => { clearTimeout(timer); reject(new VoiceError('model')); };
    try { worker.postMessage(request, [request.samples.buffer]); }
    catch { clearTimeout(timer); reject(new VoiceError('recognition')); }
  });
}

export async function runVoiceQueue(store: Store, automatic = false, retryId?: string, preferredLanguage?: VoiceLanguage) {
  if (running) return false;
  const run = async () => {
    if (running) return false;
    running = true;
    let worker: Worker | undefined;
    try {
      const settings = voiceSchedule();
      if (automatic && (!settings.enabled || document.hidden)) return false;
      const due = automatic ? latestVoiceRun(new Date(), settings.time) : Infinity;
      const jobs = (await store.listVoiceJobs()).filter(({ id, audio, failure, addedAt }) => audio && (retryId ? id === retryId : !failure && addedAt <= due))
        .sort((a, b) => a.addedAt - b.addedAt);
      for (const job of jobs) {
        try {
          setProgress({ id: job.id, phase: 'decoding' });
          const samples = await decode(job.audio!);
          worker ??= new Worker(new URL('./voiceTranscribe.worker.ts', import.meta.url), { type: 'module' });
          const language = preferredLanguage ?? job.language ?? currentLang();
          const transcript = await transcribe(worker, { samples, language }, job.id);
          const draft = { ...job, language, transcript, audio: undefined, failure: undefined };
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
