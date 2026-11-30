import { AutoModel, AutoTokenizer, env, FeatureExtractionPipeline } from '@huggingface/transformers';
import { closestTopics, DEFAULT_TOPIC_SEARCH_FIT, topicSearchModes, type LocalTopicSearchRequest, type LocalTopicSearchUpdate } from './localTopicSearch';

const MODEL = 'sirasagi62/ruri-v3-30m-ONNX';
const REVISION = 'cdf9391f1ff2198daa8f63f7ccf97d7b3e7415a0';
const BATCH_SIZE = 4;
const embeddingOptions = { pooling: 'mean', normalize: true } as const;
const modelOptions = { device: 'wasm', dtype: 'q8', revision: REVISION } as const;

env.allowLocalModels = false;
// ライブラリによるトークナイザーの存在確認も、同じ版のキャッシュを使う。
env.remotePathTemplate = `{model}/resolve/${REVISION}/`;
// GitHub Pagesでも使えるよう、SharedArrayBufferを必要としない設定で実行する。
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

let encoder: FeatureExtractionPipeline | undefined;
const vectors = new Map<string, { text: string; values: number[]; memo?: string; memoValues?: number[] }>();
const update = (message: LocalTopicSearchUpdate) => self.postMessage(message);

self.onmessage = async ({ data: { query, documents, mode = 'natural', count = '3', fit = DEFAULT_TOPIC_SEARCH_FIT } }: MessageEvent<LocalTopicSearchRequest>) => {
  if (!encoder) {
    update({ phase: 'loading' });
    try {
      const [model, tokenizer] = await Promise.all([
        AutoModel.from_pretrained(MODEL, modelOptions),
        AutoTokenizer.from_pretrained(MODEL, modelOptions),
      ]);
      encoder = new FeatureExtractionPipeline({ task: 'feature-extraction', model, tokenizer });
    } catch {
      update({ phase: 'error', reason: 'model' });
      return;
    }
  }

  try {
    const ids = new Set(documents.map(({ id }) => id));
    for (const id of vectors.keys()) if (!ids.has(id)) vectors.delete(id);
    const changed = documents.filter(({ id, text, memo }) => vectors.get(id)?.text !== text || vectors.get(id)?.memo !== memo);
    for (let start = 0; start < changed.length; start += BATCH_SIZE) {
      update({ phase: 'indexing', done: start, total: changed.length });
      const batch = changed.slice(start, start + BATCH_SIZE);
      const withMemo = batch.filter(({ memo }) => memo);
      const encoded = await encoder([
        ...batch.map(({ text }) => '検索文書: ' + text),
        ...withMemo.map(({ memo }) => '検索文書: ' + memo),
      ], embeddingOptions);
      const values: number[][] = encoded.tolist();
      const memoVectors = new Map(withMemo.map(({ id }, i) => [id, values[batch.length + i]]));
      batch.forEach(({ id, text, memo }, i) => vectors.set(id, { text, memo, values: values[i], memoValues: memoVectors.get(id) }));
    }
    const { hint, cutoff } = topicSearchModes[mode];
    const encoded = await encoder(['検索クエリ: ' + query, ...(hint ? ['検索クエリ: ' + query + '\n' + hint] : [])], embeddingOptions);
    const [scenario, queryVector = scenario]: number[][] = encoded.tolist();
    const candidates = documents.flatMap(({ id }) => {
      const vector = vectors.get(id);
      return vector ? [{ id, values: vector.values, memo: vector.memoValues }] : [];
    });
    update({ phase: 'done', ids: closestTopics(queryVector, scenario, candidates, fit, Number(count), cutoff) });
  } catch {
    update({ phase: 'error', reason: 'search' });
  }
};
