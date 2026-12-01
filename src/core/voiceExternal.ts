import type { VoiceLanguage } from './voiceTypes';

export const voiceApiKey = 'kaiwa-shisan:voice-openai-key';
export const externalVoiceMaxBytes = 25_000_000;

export function voiceApiKeyValue() {
  try { return localStorage.getItem(voiceApiKey)?.trim() ?? ''; }
  catch { return ''; }
}

export async function transcribeExternal(audio: Blob, language: VoiceLanguage, apiKey: string, signal: AbortSignal) {
  const form = new FormData();
  const extension: Record<string, string> = { 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac' };
  const mime = audio.type.split(';')[0];
  form.append('file', audio, audio instanceof File ? audio.name : 'recording.' + (extension[mime] ?? 'm4a'));
  form.append('model', 'gpt-4o-mini-transcribe');
  if (language !== 'auto') form.append('language', language);
  const result = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + apiKey }, body: form, signal,
  });
  if (!result.ok) return { failure: (result.status === 401 || result.status === 403 ? 'external-auth' : 'external') as 'external-auth' | 'external' };
  const data: { text?: unknown } = await result.json();
  return { text: typeof data.text === 'string' ? data.text.trim() : '' };
}
