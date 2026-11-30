import type { VoiceLanguage } from './voiceTypes';

const compact = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function repeatingTranscript(text: string) {
  // Japanese does not reliably separate phrases with whitespace or punctuation.
  return /(.{6,96}?)\1{4}/u.test(compact(text));
}

export function matchesVoiceLanguage(text: string, language: VoiceLanguage) {
  if (language !== 'ja' || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return true;
  return (text.match(/[a-z]+/gi)?.length ?? 0) < 12;
}

export function hasVoiceSignal(samples: Float32Array) {
  const window = 1600;
  for (let start = 0; start < samples.length; start += window) {
    const length = Math.min(window, samples.length - start);
    let sum = 0;
    let energy = 0;
    for (let i = start; i < start + length; i++) {
      sum += samples[i];
      energy += samples[i] ** 2;
    }
    if (energy / length - (sum / length) ** 2 >= 0.001 ** 2) return true;
  }
  return false;
}
