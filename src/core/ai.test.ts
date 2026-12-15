import { afterEach, vi, describe, it, expect } from 'vitest';
import { generateApi, demoSuggest } from './ai';

describe('お試し表示の提案', () => {
  it('既存の名前・話者・カタカナ語を拾う', async () => {
    const r = await demoSuggest('田中: 来月キャンプに行く\n自分: いいね。旅行の話も聞いた', { people: ['佐藤'], topics: ['旅行'] });
    expect(r.people).toEqual(['田中']);
    expect(r.topics).toEqual(['旅行', 'キャンプ']);
  });
});

describe('お試し表示の提案(括弧)', () => {
  it('括弧で始まる行は話者にしない', async () => {
    const r = await demoSuggest('(お試し表示: サンプル)\n田中: こんにちは', { people: [], topics: [] });
    expect(r.people).toEqual(['田中']);
  });
});

describe('お試し表示のフォルダ振り分け', () => {
  it('フォルダ名が含まれればそこへ、なければ最初のタグへ', async () => {
    const { demoFolders } = await import('./ai');
    const r = await demoFolders(
      [{ text: '仕事の締め切りの話', hints: [] }, { text: 'キャンプ', hints: ['趣味'] }, { text: 'x', hints: [] }],
      ['仕事', '家族 / 子ども'],
    );
    expect(r.assignments).toEqual([{ index: 0, folder: '仕事' }, { index: 1, folder: '趣味' }]);
  });
});

afterEach(() => vi.unstubAllGlobals());

it('sends text, images and the requested JSON schema to OpenAI', async () => {
  const fetchApi = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ message: { content: '{"result":"ok"}' }, finish_reason: 'stop' }],
  })));
  vi.stubGlobal('fetch', fetchApi);
  const schema = { type: 'object', properties: { result: { type: 'string' } }, required: ['result'], additionalProperties: false };
  const result = await generateApi({ provider: 'openai', key: 'test-key' }, {
    model: 'claude-haiku-5-5', max_tokens: 60, system: 'Read the image.',
    output_config: { format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AA==' } }] }],
  });
  expect(result.text).toBe('{"result":"ok"}');
  expect(fetchApi.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
  expect(fetchApi.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
  expect(JSON.parse(String(fetchApi.mock.calls[0][1]?.body))).toMatchObject({
    model: 'gpt-4.1-mini', store: false, max_completion_tokens: 60,
    messages: [{ role: 'system', content: 'Read the image.' },
      { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AA==' } }] }],
    response_format: { type: 'json_schema', json_schema: { strict: true, schema } },
  });
});
