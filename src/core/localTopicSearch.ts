export interface LocalTopicDocument {
  id: string;
  text: string;
}

export type TopicSearchMode = 'natural' | 'deepen' | 'explore' | 'share';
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
}

export type LocalTopicSearchUpdate =
  | { phase: 'loading' }
  | { phase: 'indexing'; done: number; total: number }
  | { phase: 'done'; ids: string[] }
  | { phase: 'error'; reason: 'model' | 'search' };

interface TopicVector {
  id: string;
  values: number[];
}

/** Ruriの正規化済みベクトル同士の内積がコサイン類似度になる。 */
export function closestTopics(query: number[], documents: TopicVector[], minimumScore: number, count = 3, relativeCutoff = 0.045): string[] {
  const ranked = documents
    .map(({ id, values }) => ({ id, score: values.reduce((sum, value, i) => sum + value * query[i], 0) }))
    .filter(({ score }) => score >= minimumScore)
    .sort((a, b) => b.score - a.score);
  // 首位から大きく離れた候補は、件数を埋めるために表示しない。
  const nearTopCutoff = (ranked[0]?.score ?? 0) - relativeCutoff;
  return ranked
    .filter(({ score }) => score >= nearTopCutoff)
    .slice(0, count)
    .map(({ id }) => id);
}
