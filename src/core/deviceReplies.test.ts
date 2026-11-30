import { afterEach, expect, it, vi } from 'vitest';
import { makeConsultReplies, promptOnDevice, supportsDeviceReplies } from './deviceReplies';

afterEach(() => vi.unstubAllGlobals());

it('uses compatible options and retries without a structured-output constraint on supported device models', async () => {
  const prompt = vi.fn()
    .mockRejectedValueOnce(new DOMException('Unsupported constraint', 'NotSupportedError'))
    .mockResolvedValueOnce('```json\n{"replies":[{"title":"","text":"散歩が好きです。","memo":"","tags":[]}]}\n```');
  const destroy = vi.fn();
  const create = vi.fn(async () => ({ prompt, destroy }));
  vi.stubGlobal('LanguageModel', {
    availability: async (options: object) => Object.keys(options).length ? 'unavailable' : 'available',
    create,
  });
  expect(await supportsDeviceReplies()).toBe(true);

  const { signal } = new AbortController();
  const replies = await makeConsultReplies({
    conversation: '休日は何をしていますか？', guidance: '', knownTags: [], includeSituation: false, allowNewTags: false,
    mode: 'natural', purpose: 'none', limit: 1,
  }, (text, schema) => promptOnDevice(text, signal, schema));

  expect(create).toHaveBeenCalledExactlyOnceWith({ signal });
  expect(prompt).toHaveBeenNthCalledWith(2, expect.stringContaining('キーは replies'), { signal });
  expect(replies.map(({ text }) => text)).toEqual(['散歩が好きです。']);
  expect(destroy).toHaveBeenCalledOnce();
});
