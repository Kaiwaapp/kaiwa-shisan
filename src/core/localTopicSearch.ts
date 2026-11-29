export interface LocalTopicDocument {
  id: string;
  text: string;
}

export interface LocalTopicSearchRequest {
  query: string;
  documents: LocalTopicDocument[];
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
export function closestTopics(query: number[], documents: TopicVector[], minimumScore: number): string[] {
  const ranked = documents
    .map(({ id, values }) => ({ id, score: values.reduce((sum, value, i) => sum + value * query[i], 0) }))
    .filter(({ score }) => score >= minimumScore)
    .sort((a, b) => b.score - a.score);
  // 首位から大きく離れた候補は、件数を埋めるために表示しない。
  const nearTopCutoff = (ranked[0]?.score ?? 0) - 0.045;
  return ranked
    .filter(({ score }) => score >= nearTopCutoff)
    .slice(0, 3)
    .map(({ id }) => id);
}
