import { describe, expect, it, vi } from 'vitest';
import { polishTranscript, transcriptChunks } from './voicePolish';
import { promptOnDevice } from './deviceReplies';

vi.mock('./deviceReplies', () => ({ promptOnDevice: vi.fn() }));

describe('transcript polishing', () => {
  it('keeps the original language and passes the transcript as data', async () => {
    const source = '明日は駅前で待ち合わせします';
    const controller = new AbortController();
    vi.mocked(promptOnDevice).mockResolvedValueOnce(source + '。');
    await expect(polishTranscript(source, controller.signal)).resolves.toBe(source + '。');
    expect(promptOnDevice).toHaveBeenCalledWith(expect.stringContaining(JSON.stringify(source)), controller.signal, undefined, undefined, expect.any(Number));
  });

  it('adds Japanese punctuation if the model returns the words without it', async () => {
    const source = '駅前で待ち合わせしましたその後コーヒーを飲みました';
    vi.mocked(promptOnDevice).mockResolvedValueOnce(source);
    await expect(polishTranscript(source, new AbortController().signal))
      .resolves.toBe('駅前で待ち合わせしました。その後コーヒーを飲みました。');
  });

  it('keeps the source words when the model makes up a different story', async () => {
    const source = '昨日は友だちと駅前で待ち合わせをしましたその後近くの店でコーヒーを飲みました';
    vi.mocked(promptOnDevice).mockResolvedValueOnce('昨日は友だちと公園へ出かけ、池の水を飲みました。');
    await expect(polishTranscript(source, new AbortController().signal))
      .resolves.toBe('昨日は友だちと駅前で待ち合わせをしました。その後近くの店でコーヒーを飲みました。');
  });

  it('retries if the device switches to a fallback model', async () => {
    const source = 'After lunch I took the bus home.';
    vi.mocked(promptOnDevice).mockRejectedValueOnce(new DOMException('Use CPU', 'GpuFallback')).mockResolvedValueOnce(source);
    await expect(polishTranscript(source, new AbortController().signal)).resolves.toBe(source);
  });

  it('rejects over-shortened or repetitive text', async () => {
    vi.mocked(promptOnDevice).mockResolvedValueOnce('short').mockResolvedValueOnce('repeated words '.repeat(8));
    const source = 'This recording contains several sentences, each with details that should be preserved.';
    await expect(polishTranscript(source, new AbortController().signal)).rejects.toThrow();
    await expect(polishTranscript(source, new AbortController().signal)).rejects.toThrow();
  });

  it('breaks long input at a nearby sentence boundary without losing characters', () => {
    const source = 'a'.repeat(260) + '.' + 'b'.repeat(300);
    expect(transcriptChunks(source)).toEqual(['a'.repeat(260) + '.', 'b'.repeat(300)]);
  });
});
