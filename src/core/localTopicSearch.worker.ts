import { AutoModel, AutoTokenizer, env, FeatureExtractionPipeline } from '@huggingface/transformers';
import { closestTopics, topicSearchModes, type LocalTopicSearchRequest, type LocalTopicSearchUpdate } from './localTopicSearch';

const MODEL = 'sirasagi62/ruri-v3-30m-ONNX';
const REVISION = 'cdf9391f1ff2198daa8f63f7ccf97d7b3e7415a0';
const BATCH_SIZE = 4;
const MINIMUM_SCORE = 0.80;
const embeddingOptions = { pooling: 'mean', normalize: true } as const;
const modelOptions = { device: 'wasm', dtype: 'q8', revision: REVISION } as const;

env.allowLocalModels = false;
// ライブラリによるトークナイザーの存在確認も、同じ版のキャッシュを使う。
env.remotePathTemplate = `{model}/resolve/${REVISION}/`;
// GitHub Pagesでも使えるよう、SharedArrayBufferを必要としない設定で実行する。
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

let encoder: FeatureExtractionPipeline | undefined;
const vectors = new Map<string, { text: string; values: number[] }>();
const update = (message: LocalTopicSearchUpdate) => self.postMessage(message);

self.onmessage = async ({ data: { query, documents, mode = 'natural', count = '3' } }: MessageEvent<LocalTopicSearchRequest>) => {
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
    const changed = documents.filter(({ id, text }) => vectors.get(id)?.text !== text);
    for (let start = 0; start < changed.length; start += BATCH_SIZE) {
      update({ phase: 'indexing', done: start, total: changed.length });
      const batch = changed.slice(start, start + BATCH_SIZE);
      const encoded = await encoder(batch.map(({ text }) => '検索文書: ' + text), embeddingOptions);
      const values: number[][] = encoded.tolist();
      batch.forEach(({ id, text }, i) => vectors.set(id, { text, values: values[i] }));
    }
    const { hint, cutoff } = topicSearchModes[mode];
    const encoded = await encoder(['検索クエリ: ' + (hint ? query + '\n' + hint : query)], embeddingOptions);
    const [queryVector]: number[][] = encoded.tolist();
    const candidates = documents.flatMap(({ id }) => {
      const vector = vectors.get(id);
      return vector ? [{ id, values: vector.values }] : [];
    });
    update({ phase: 'done', ids: closestTopics(queryVector, candidates, MINIMUM_SCORE, Number(count), cutoff) });
  } catch {
    update({ phase: 'error', reason: 'search' });
  }
};
