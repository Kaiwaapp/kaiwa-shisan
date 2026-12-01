export type VoiceFailure = 'external' | 'external-auth' | 'external-size' | 'audio' | 'duration' | 'model' | 'recognition' | 'empty' | 'save' | 'quality';

export type VoiceLanguage = 'ja' | 'en' | 'auto';

export interface VoiceRequest {
  samples: Float32Array<ArrayBuffer>;
  language: VoiceLanguage;
}

export interface VoiceJob {
  id: string;
  title: string;
  talkedOn: string;
  addedAt: number;
  personId?: string;
  language?: VoiceLanguage;
  audio?: Blob;
  transcript?: string;
  polishedTranscript?: string;
  polishFailed?: boolean;
  failure?: VoiceFailure;
}

export type VoiceResult =
  | { phase: 'model' | 'transcribing'; percent?: number }
  | { phase: 'done'; text: string }
  | { phase: 'error'; failure: VoiceFailure };

export const voiceScheduleKey = 'kaiwa-shisan:voice-schedule';

export interface VoiceSchedule {
  enabled: boolean;
  time: string;
  autoSave: boolean;
}

export function parseVoiceSchedule(value: unknown): VoiceSchedule | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { enabled, time, autoSave } = value as Partial<VoiceSchedule>;
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
  return { enabled: enabled === true, time, autoSave: autoSave === true };
}

export function latestVoiceRun(now: Date, time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  const due = new Date(now);
  due.setHours(hours, minutes, 0, 0);
  if (due > now) due.setDate(due.getDate() - 1);
  return due.valueOf();
}
