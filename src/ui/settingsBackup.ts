import { parseVoiceSchedule, voiceScheduleKey, type VoiceSchedule } from '../core/voiceTypes';
import { DEFAULT_FEATURES } from './features';
import { parseReplyStyle, REPLY_STYLE_KEY, type ReplyStyle } from '../core/replyStyle';

const FORMAT = 'kaiwa-shisan-settings';
const PREFIX = 'kaiwa-shisan:';
const AI_KEY = 'kaiwa.ai.v1';
export const AI_OPTIONS = ['enabled', 'ocr', 'ocrAttach', 'suggest', 'organize', 'profile'] as const;
const ENTRY_SORTS = ['manual', 'viewed', 'newest', 'oldest', 'updated'];
const NAME_SORTS = ['manual', 'viewed', 'last', 'first', 'count', 'name'];

const TOPIC_SEARCH_FITS = Array.from({ length: 101 }, (_, value) => String(value));

export const settingsPreferenceOptions: Record<string, readonly string[]> = {
  entrySort: ENTRY_SORTS,
  detailSort: ENTRY_SORTS,
  personSort: NAME_SORTS,
  topicSort: NAME_SORTS,
  scheduleTab: ['events', 'todo'],
  scheduleView: ['calendar', 'list'],
  'person-detail-tab': ['profile', 'entries', 'schedule', 'settings'],
  'group-detail-tab': ['people', 'entries'],
  'consult:ai-provider': ['device', 'api', 'auto'],
  'consult:reply-mode': ['natural', 'deepen', 'explore', 'share'],
  'consult:reply-count': ['1', '3', '5'],
  'practice:reply-style': ['natural', 'curious', 'brief', 'reserved'],
  'voice:polish': ['manual', 'auto'],
  'voice:polish-provider': ['device', 'api'],
  'voice:language': ['ja', 'en', 'auto'],
  'consult:search-count': ['1', '3', '5'],
  'consult:search-fit': TOPIC_SEARCH_FITS,
  'import:reply:search-fit': TOPIC_SEARCH_FITS,
  'consult:search-mode': ['natural', 'deepen', 'explore', 'share'],
  'consult:reply-purpose': ['none', 'continue', 'connect', 'invite', 'plan', 'feelings', 'decline', 'apologize', 'thank'],
  'consult:include-situation': ['on', 'off'],
  'consult:allow-new-tags': ['on', 'off'],
  'import:line:people': ['on', 'off'],
  'import:text:split': ['blank', 'marker', 'none', 'auto'],
  'import:reply:prompt-settings': ['open', 'closed'],
  'import:reply:history-method': ['prompt', 'file'],
};

for (const key of ['known-tags', 'readings', 'situation', 'new-tags', 'saved-topics', 'only-my-topics', 'follow-up', 'save', 'copy-link']) {
  settingsPreferenceOptions['import:reply:' + key] = ['on', 'off'];
}
for (const source of ['reply', 'text', 'line', 'chatgpt', 'claude']) {
  settingsPreferenceOptions['import:' + source + ':backup'] = ['on', 'off'];
  settingsPreferenceOptions['import:' + source + ':folder-mode'] = ['new', 'existing'];
}
for (const source of ['text', 'line', 'chatgpt', 'claude']) {
  for (const key of ['only-mine', 'short-reply']) settingsPreferenceOptions['import:' + source + ':' + key] = ['on', 'off'];
}

type Definition = { id: string; label?: string; hidden?: boolean };
type Settings = {
  lang?: string;
  theme?: string;
  features?: Record<string, boolean>;
  ai?: Record<string, boolean>;
  relations?: Definition[];
  profileFields?: Definition[];
  replyStyle?: ReplyStyle;
  voiceSchedule?: VoiceSchedule;
  preferences?: Record<string, string>;
};

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function options(value: unknown, keys: readonly string[]) {
  if (!object(value)) return undefined;
  const result: Record<string, boolean> = {};
  for (const name of keys) if (typeof value[name] === 'boolean') result[name] = value[name];
  return result;
}

function definitions(value: unknown): Definition[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = new Set<string>();
  const result: Definition[] = [];
  for (const item of value) {
    if (!object(item) || typeof item.id !== 'string' || !/^[a-z][a-zA-Z0-9_]*$/.test(item.id) ||
      Object.hasOwn(Object.prototype, item.id) || ids.has(item.id) ||
      (item.label !== undefined && typeof item.label !== 'string') ||
      (item.hidden !== undefined && typeof item.hidden !== 'boolean')) return undefined;
    ids.add(item.id);
    result.push({ id: item.id, label: item.label as string | undefined, hidden: item.hidden as boolean | undefined });
  }
  return result;
}

function choice(value: unknown, allowed: readonly string[]) {
  return typeof value === 'string' && allowed.includes(value) ? value : undefined;
}

function sanitize(value: Record<string, unknown>): Settings {
  const saved = object(value.preferences) ? value.preferences : {};
  const selected: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(settingsPreferenceOptions)) {
    const setting = choice(saved[key], allowed);
    if (setting !== undefined) selected[key] = setting;
  }
  return {
    lang: choice(value.lang, ['auto', 'ja', 'en']),
    theme: choice(value.theme, ['auto', 'light', 'dark']),
    features: options(value.features, Object.keys(DEFAULT_FEATURES)),
    ai: options(value.ai, AI_OPTIONS),
    relations: definitions(value.relations),
    profileFields: definitions(value.profileFields),
    replyStyle: parseReplyStyle(value.replyStyle),
    voiceSchedule: parseVoiceSchedule(value.voiceSchedule),
    preferences: selected,
  };
}

function readJson(storage: Storage, key: string): unknown {
  const raw = storage.getItem(key);
  if (raw === null) return undefined;
  try { return JSON.parse(raw); } catch { return undefined; }
}

export function makeSettingsBackup(storage: Storage) {
  const settings = sanitize({
    lang: storage.getItem(PREFIX + 'lang'),
    theme: storage.getItem(PREFIX + 'theme'),
    features: readJson(storage, PREFIX + 'features'),
    ai: readJson(storage, AI_KEY),
    relations: readJson(storage, PREFIX + 'relations'),
    profileFields: readJson(storage, PREFIX + 'profile-fields'),
    replyStyle: readJson(storage, REPLY_STYLE_KEY),
    voiceSchedule: readJson(storage, voiceScheduleKey),
    preferences: Object.fromEntries(Object.keys(settingsPreferenceOptions).map((key) => [key, storage.getItem(PREFIX + 'pref:' + key)])),
  });
  return JSON.stringify({ format: FORMAT, version: 1, settings }, null, 2);
}

export function readSettingsBackup(text: string): Settings {
  const file: unknown = JSON.parse(text);
  if (!object(file) || file.format !== FORMAT || file.version !== 1 || !object(file.settings)) {
    throw new Error('Invalid settings backup');
  }
  const settings = sanitize(file.settings);
  for (const key of ['lang', 'theme', 'features', 'ai', 'relations', 'profileFields', 'replyStyle', 'voiceSchedule'] as const) {
    if (Object.hasOwn(file.settings, key) && settings[key] === undefined) throw new Error('Invalid settings backup');
  }
  if (Object.hasOwn(file.settings, 'preferences') && !object(file.settings.preferences)) throw new Error('Invalid settings backup');
  return settings;
}

/** A missing custom definition may still be used by a saved person. Keep it hidden. */
function restoreDefinitions(storage: Storage, key: string, incoming: Definition[] | undefined, builtins: readonly string[]) {
  const existing = definitions(readJson(storage, key)) ?? [];
  const saved = incoming ?? builtins.map((id) => ({ id }));
  const retained = existing.filter(({ id }) => !builtins.includes(id) && !saved.some((item) => item.id === id));
  return [...saved, ...retained.map((item) => ({ ...item, hidden: true }))];
}

export function applySettings(storage: Storage, settings: Settings, relationIds: readonly string[], fieldIds: readonly string[]) {
  const currentAi = readJson(storage, AI_KEY);
  const apiKey = object(currentAi) && typeof currentAi.apiKey === 'string' ? currentAi.apiKey : '';
  const openAiApiKey = object(currentAi) && typeof currentAi.openAiApiKey === 'string' ? currentAi.openAiApiKey : undefined;
  const apiProvider = object(currentAi) && (currentAi.apiProvider === 'openai' || currentAi.apiProvider === 'claude') ? currentAi.apiProvider : undefined;
  const spentYen = object(currentAi) && typeof currentAi.spentYen === 'number' ? currentAi.spentYen : 0;
  const changes = new Map<string, string | undefined>([
    [PREFIX + 'lang', settings.lang],
    [PREFIX + 'theme', settings.theme],
    [PREFIX + 'features', JSON.stringify(settings.features)],
    [PREFIX + 'relations', JSON.stringify(restoreDefinitions(storage, PREFIX + 'relations', settings.relations, relationIds))],
    [PREFIX + 'profile-fields', JSON.stringify(restoreDefinitions(storage, PREFIX + 'profile-fields', settings.profileFields, fieldIds))],
    [REPLY_STYLE_KEY, JSON.stringify(settings.replyStyle)],
    [voiceScheduleKey, JSON.stringify(settings.voiceSchedule)],
    [AI_KEY, JSON.stringify({ ...settings.ai, apiKey, openAiApiKey, apiProvider, spentYen })],
    ...Object.keys(settingsPreferenceOptions).map((key): [string, string | undefined] => [PREFIX + 'pref:' + key, settings.preferences?.[key]]),
  ]);
  const previous = new Map([...changes.keys()].map((key) => [key, storage.getItem(key)]));
  const changed: string[] = [];
  try {
    for (const [key, value] of changes) {
      if (value === undefined) storage.removeItem(key);
      else storage.setItem(key, value);
      changed.push(key);
    }
  } catch (error) {
    for (const key of changed.reverse()) {
      const saved = previous.get(key);
      if (saved == null) storage.removeItem(key);
      else storage.setItem(key, saved);
    }
    throw error;
  }
}
