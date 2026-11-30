export const REPLY_STYLE_KEY = 'kaiwa-shisan:reply-style';
export const STYLE_EXAMPLES_LIMIT = 5;
export const STYLE_EXAMPLE_LENGTH = 250;
export const STYLE_NOTES_LENGTH = 300;

export interface ReplyStyle {
  enabled: boolean;
  examples: string[];
  notes: string;
}

export function parseReplyStyle(value: unknown): ReplyStyle | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { enabled, examples, notes } = value as Partial<ReplyStyle>;
  if (typeof enabled !== 'boolean' || !Array.isArray(examples) || examples.some((text) => typeof text !== 'string')
    || typeof notes !== 'string') return undefined;
  return {
    enabled,
    examples: examples.slice(0, STYLE_EXAMPLES_LIMIT).map((text) => text.slice(0, STYLE_EXAMPLE_LENGTH).trim()).filter(Boolean),
    notes: notes.slice(0, STYLE_NOTES_LENGTH).trim(),
  };
}

export function loadReplyStyle(): ReplyStyle {
  try {
    const style = parseReplyStyle(JSON.parse(localStorage.getItem(REPLY_STYLE_KEY) ?? 'null'));
    if (style) return style;
  } catch { /* 未設定として扱う */ }
  return { enabled: false, examples: [], notes: '' };
}
