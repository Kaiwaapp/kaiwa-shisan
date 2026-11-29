import { describe, expect, it } from 'vitest';
import { setLangPref } from '../i18n';
import { makeReplyPrompt, type ReplyPromptOptions } from './replyPrompt';

const base = 'https://example.test/';
const topics = [{ name: 'カフェ' }];
const history = '[{"text":"プリンを食べた"}]';
const off: ReplyPromptOptions = {
  consult: false, search: false, followUp: false, save: false, copyLink: false,
  includeKnownTags: true, includeReadings: true, includeSituation: true, allowNewTags: true, attachHistory: false,
};

describe('AI reply prompt stages', () => {
  setLangPref('ja');

  it('includes only the selected stage and data needed for it', () => {
    expect(makeReplyPrompt(base, topics, history, off)).toBe('');
    const consult = makeReplyPrompt(base, topics, history, { ...off, consult: true });
    expect(consult).toMatch(/自然な返信案/);
    expect(consult).not.toMatch(/プリン|質問してください|encoded_json/);
    const search = makeReplyPrompt(base, topics, history, { ...off, search: true });
    expect(search).toMatch(/最大3件/);
    expect(search).toContain(history);
    expect(search).not.toMatch(/質問してください|encoded_json/);
    const followUp = makeReplyPrompt(base, topics, history, { ...off, followUp: true });
    expect(followUp).toMatch(/1つ質問してください/);
    expect(followUp).not.toMatch(/プリン|encoded_json/);
  });

  it('asks for the copy-friendly output only when saving with that option', () => {
    const save = makeReplyPrompt(base, topics, history, { ...off, save: true });
    expect(save).toContain('#/import/reply?data={encoded_json}');
    expect(save).toContain('カフェ');
    expect(save).not.toMatch(/プリン|リンクをコピー/);
    expect(makeReplyPrompt(base, topics, history, { ...off, save: true, copyLink: true })).toMatch(/同じURLだけ/);
    expect(makeReplyPrompt(base, topics, history, { ...off, copyLink: true })).toBe('');
  });
});
