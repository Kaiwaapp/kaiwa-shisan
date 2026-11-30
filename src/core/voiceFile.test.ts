import { describe, expect, it } from 'vitest';
import { isVoiceFile } from './voiceFile';

const box = (name: string, ...payload: BlobPart[]) => {
  const body = new Blob(payload);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, body.size + 8);
  return new Blob([length, name, body]);
};

const track = (kind: 'soun' | 'vide') => box('trak', box('mdia', box('hdlr', new Uint8Array(8), kind)));

describe('録音のファイル判定', () => {
  it('ファイル名とMIMEが音声でも文書は外す', async () => {
    expect(await isVoiceFile(new File(['メモ'], 'memo.m4a', { type: 'audio/mp4' }))).toBe(false);
  });

  it('音声だけのM4Aを許可する', async () => {
    const file = new File([box('ftyp', 'M4A '), box('mdat', 'samples'), box('moov', track('soun'))], 'voice.m4a');
    expect(await isVoiceFile(file)).toBe(true);
  });

  it('音声付きの動画をM4Aに改名しても外す', async () => {
    const file = new File([box('ftyp', 'isom'), box('moov', track('soun'), track('vide'))], 'video.m4a', { type: 'audio/mp4' });
    expect(await isVoiceFile(file)).toBe(false);
  });
});
