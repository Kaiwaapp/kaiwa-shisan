export interface LocalTopicDocument {
  id: string;
  text: string;
  memo?: string;
}

export type TopicSearchMode = 'natural' | 'deepen' | 'explore' | 'share';
export const DEFAULT_TOPIC_SEARCH_FIT = 50;

export function topicSearchFit(value: string | number | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : DEFAULT_TOPIC_SEARCH_FIT;
}
export type TopicSearchCount = '1' | '3' | '5';

export const topicSearchModes = {
  natural: { hint: '', cutoff: 0.045 },
  deepen: { hint: '今のテーマを掘り下げる質問や具体的なエピソード', cutoff: 0.045 },
  explore: { hint: '今の会話から自然につながる別の話題や新しい切り口', cutoff: 0.075 },
  share: { hint: '自分が話せる経験やエピソード', cutoff: 0.060 },
} as const;

export interface LocalTopicSearchRequest {
  query: string;
  documents: LocalTopicDocument[];
  mode?: TopicSearchMode;
  count?: TopicSearchCount;
  fit?: number;
}

export type LocalTopicSearchUpdate =
  | { phase: 'loading' }
  | { phase: 'indexing'; done: number; total: number }
  | { phase: 'done'; ids: string[] }
  | { phase: 'error'; reason: 'model' | 'search' };

interface TopicVector {
  id: string;
  values: number[];
  memo?: number[];
}

const similarity = (query: number[], values: number[]) =>
  values.reduce((sum, value, i) => sum + value * query[i], 0);

/** A recorded situation carries more weight for strict searches. In partial mode either the text or memo can match. */
export function closestTopics(query: number[], scenario: number[], documents: TopicVector[], fit: number, count = 3, cutoff = 0.045): string[] {
  const strictness = topicSearchFit(fit) / 100;
  const ranked = documents
    .flatMap(({ id, values, memo }) => {
      const body = similarity(query, values);
      const context = memo ? similarity(scenario, memo) : similarity(scenario, values);
      if (context < 0.50 + strictness * 0.36) return [];
      const reusable = Math.max(body, memo ? context : -1);
      const sameSituation = context * 0.75 + body * 0.25;
      const score = reusable + strictness * (sameSituation - reusable);
      return score >= 0.76 + strictness * 0.08 ? [{ id, score }] : [];
    })
    .sort((a, b) => b.score - a.score);
  const broadCutoff = Math.max(cutoff, 0.07);
  const strictCutoff = Math.min(cutoff, 0.035);
  const nearTop = (ranked[0]?.score ?? 0) - (broadCutoff + strictness * (strictCutoff - broadCutoff));
  return ranked.filter(({ score }) => score >= nearTop).slice(0, count).map(({ id }) => id);
}
