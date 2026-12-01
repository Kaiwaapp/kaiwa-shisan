import { expect, it, vi } from 'vitest';
import { promptOnDevice } from './deviceReplies';
import { suggestDeviceTags } from './deviceTags';

vi.mock('./deviceReplies', () => ({ promptOnDevice: vi.fn() }));

it('retries compatibility fallbacks and accepts only real tag numbers', async () => {
  vi.mocked(promptOnDevice).mockClear()
    .mockRejectedValueOnce(new DOMException('Download model', 'BrowserFallback'))
    .mockRejectedValueOnce(new DOMException('Switch to CPU', 'GpuFallback'))
    .mockResolvedValueOnce('[2,99,2]');
  const tags = [{ id: 'a', name: 'Food' }, { id: 'b', name: 'Travel' }];
  await expect(suggestDeviceTags('A solo trip', tags, new AbortController().signal)).resolves.toEqual(['b']);
  expect(promptOnDevice).toHaveBeenCalledTimes(3);
});

it('tries shorter text after a quota error and can search past the first batch of tags', async () => {
  vi.mocked(promptOnDevice).mockClear()
    .mockRejectedValueOnce(new DOMException('Too long', 'QuotaExceededError'))
    .mockResolvedValueOnce('[]')
    .mockResolvedValueOnce('[1]');
  const tags = Array.from({ length: 26 }, (_, index) => ({ id: String(index + 1), name: 'Tag ' + (index + 1) }));
  await expect(suggestDeviceTags('a'.repeat(900), tags, new AbortController().signal)).resolves.toEqual(['26']);
  expect(vi.mocked(promptOnDevice).mock.calls[0][0]).toContain('a'.repeat(900));
  expect(vi.mocked(promptOnDevice).mock.calls[1][0]).not.toContain('a'.repeat(351));
});
