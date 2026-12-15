import { describe, expect, it } from 'vitest';
import { applySettings, makeSettingsBackup, readSettingsBackup } from './settingsBackup';

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    key: (index) => [...values.keys()][index] ?? null,
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

describe('settings backups', () => {
  it('restores portable settings and leaves device-specific data in place', () => {
    const source = storage();
    source.setItem('kaiwa-shisan:lang', 'ja');
    source.setItem('kaiwa-shisan:theme', 'dark');
    source.setItem('kaiwa-shisan:features', '{"images":false}');
    source.setItem('kaiwa-shisan:pref:import:reply:history-method', 'file');
    source.setItem('kaiwa-shisan:pref:import:reply:folder-id', 'local-folder');
    source.setItem('kaiwa.ai.v1', '{"enabled":true,"apiKey":"example-secret","openAiApiKey":"openai-secret","spentYen":50}');
    const file = makeSettingsBackup(source);
    expect(file).not.toMatch(/example-secret|openai-secret|spentYen|local-folder/);

    const target = storage();
    target.setItem('kaiwa.ai.v1', '{"apiKey":"local-key","openAiApiKey":"local-openai","apiProvider":"openai","spentYen":10}');
    target.setItem('kaiwa-shisan:exportManifest', 'keep');
    applySettings(target, readSettingsBackup(file), [], []);
    expect(target.getItem('kaiwa-shisan:lang')).toBe('ja');
    expect(target.getItem('kaiwa-shisan:theme')).toBe('dark');
    expect(target.getItem('kaiwa-shisan:features')).toBe('{"images":false}');
    expect(target.getItem('kaiwa-shisan:pref:import:reply:history-method')).toBe('file');
    expect(target.getItem('kaiwa.ai.v1')).toBe('{"enabled":true,"apiKey":"local-key","openAiApiKey":"local-openai","apiProvider":"openai","spentYen":10}');
    expect(target.getItem('kaiwa-shisan:exportManifest')).toBe('keep');
  });

  it('resets visible settings while retaining custom definitions for saved people', () => {
    const target = storage();
    target.setItem('kaiwa-shisan:theme', 'dark');
    target.setItem('kaiwa-shisan:pref:scheduleView', 'list');
    target.setItem('kaiwa-shisan:relations', '[{"id":"r_local","label":"同僚"}]');
    target.setItem('kaiwa-shisan:profile-fields', '[{"id":"f_local","label":"好きなお店"}]');
    applySettings(target, {}, ['friend'], ['job']);
    expect(target.getItem('kaiwa-shisan:theme')).toBeNull();
    expect(target.getItem('kaiwa-shisan:pref:scheduleView')).toBeNull();
    expect(target.getItem('kaiwa-shisan:relations')).toBe('[{"id":"friend"},{"id":"r_local","label":"同僚","hidden":true}]');
    expect(target.getItem('kaiwa-shisan:profile-fields')).toBe('[{"id":"job"},{"id":"f_local","label":"好きなお店","hidden":true}]');
  });

  it('backs up a reply goal and writing style, then clears them on reset', () => {
    const source = storage();
    const style = { enabled: false, examples: ['Sounds good!'], notes: 'Keep it short' };
    source.setItem('kaiwa-shisan:reply-style', JSON.stringify(style));
    source.setItem('kaiwa-shisan:pref:consult:reply-purpose', 'decline');
    const target = storage();
    applySettings(target, readSettingsBackup(makeSettingsBackup(source)), [], []);
    expect(JSON.parse(target.getItem('kaiwa-shisan:reply-style')!)).toEqual(style);
    expect(target.getItem('kaiwa-shisan:pref:consult:reply-purpose')).toBe('decline');
    applySettings(target, {}, [], []);
    expect(target.getItem('kaiwa-shisan:reply-style')).toBeNull();
    expect(target.getItem('kaiwa-shisan:pref:consult:reply-purpose')).toBeNull();
  });

  it('rejects unrelated JSON, unsupported versions, and invalid definitions', () => {
    expect(() => readSettingsBackup('{"entries":[]}')).toThrow();
    expect(() => readSettingsBackup('{"format":"kaiwa-shisan-settings","version":2,"settings":{}}')).toThrow();
    expect(() => readSettingsBackup('{"format":"kaiwa-shisan-settings","version":1,"settings":{"relations":[{"id":"constructor"}]}}')).toThrow();
  });
});
