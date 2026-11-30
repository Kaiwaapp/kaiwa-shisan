import { expect, it } from 'vitest';
import type { AppData } from '../core/types';
import { makePreparationPrompt } from './aiPreparation';

it('shares the field reference without private values, and omits credentials from current settings', () => {
  const stored: Record<string, string> = {
    'kaiwa-shisan:features': '{"folders":true}',
    'kaiwa-shisan:pref:consult:search-fit': '76',
    'kaiwa.ai.v1': '{"apiKey":"private-key","enabled":true}',
  };
  const storage = { getItem: (key: string) => stored[key] ?? null } as Storage;
  const basic = makePreparationPrompt('settings', '');
  expect(basic).toContain('voiceInput');
  expect(basic).not.toContain('currentSettings');

  const withSettings = makePreparationPrompt('settings', 'I want a shorter editor', storage);
  expect(withSettings).toContain('"folders": true');
  expect(withSettings).toContain('"consult:search-fit": "76"');
  expect(withSettings).not.toContain('private-key');
});

it('only includes requested categories and keeps actual conversation content out', () => {
  const data: AppData = {
    people: [{ id: 'p1', name: 'Demo Person', memo: 'Private profile', createdAt: 0, updatedAt: 0 }],
    topics: [{ id: 't1', name: 'Demo Tag', createdAt: 0, updatedAt: 0 }],
    groups: [],
    folders: [],
    entries: [{ id: 'e1', personIds: ['p1'], topics: [], text: 'Private conversation', talkedOn: '2026-11-30',
      folderId: null, createdAt: 0, updatedAt: 0 }],
  };
  const tagPrompt = makePreparationPrompt('tag', '', undefined, data);
  expect(tagPrompt).toContain('Demo Tag');
  expect(tagPrompt).not.toContain('Demo Person');

  const entryPrompt = makePreparationPrompt('entry', '', undefined, data);
  expect(entryPrompt).toContain('Demo Person');
  expect(entryPrompt).not.toContain('Private profile');
  expect(entryPrompt).not.toContain('Private conversation');
});
