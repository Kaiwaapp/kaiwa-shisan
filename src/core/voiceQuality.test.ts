import { expect, it } from 'vitest';
import { hasVoiceSignal, matchesVoiceLanguage, repeatingTranscript } from './voiceQuality';

it('flags a model that keeps repeating the same English or Japanese phrase', () => {
  expect(repeatingTranscript("It's not possible to use this. ".repeat(8))).toBe(true);
  expect(repeatingTranscript('ちょっと難しいかもしれません。'.repeat(6))).toBe(true);
  expect(repeatingTranscript('はい、はい。公園で散歩をして、それからコーヒーを買いました。')).toBe(false);
});

it('allows occasional English terms in a Japanese recording but catches long English-only output', () => {
  const english = 'I think this is the first time I have seen the screen in the video.';
  expect(matchesVoiceLanguage(english, 'ja')).toBe(false);
  expect(matchesVoiceLanguage(english, 'auto')).toBe(true);
  expect(matchesVoiceLanguage('AIとAPIの違いを話しました。', 'ja')).toBe(true);
});

it('rejects silence and a constant offset but accepts a quiet signal', () => {
  expect(hasVoiceSignal(new Float32Array(3200))).toBe(false);
  expect(hasVoiceSignal(new Float32Array(3200).fill(0.03))).toBe(false);
  expect(hasVoiceSignal(Float32Array.from({ length: 3200 }, (_, i) => 0.005 * Math.sin(i / 15)))).toBe(true);
});
