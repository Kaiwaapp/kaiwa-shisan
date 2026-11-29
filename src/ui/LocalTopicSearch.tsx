import { useEffect, useRef, useState } from 'react';
import type { LocalTopicSearchRequest, LocalTopicSearchUpdate } from '../core/localTopicSearch';
import { entryPreview, type AppData } from '../core/types';
import { t } from '../i18n';
import { go, usePref } from './hooks';
import { copyText } from './interact';

const QUERY_LIMIT = 600;

export function LocalTopicSearch({ data }: { data: AppData }) {
  const [open, setOpen] = usePref<'open' | 'closed'>('import:reply:local-search', 'closed');
  const [query, setQuery] = useState('');
  const [update, setUpdate] = useState<LocalTopicSearchUpdate | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const busy = update?.phase === 'loading' || update?.phase === 'indexing';
  const candidates = update?.phase === 'done' ? update.ids.flatMap((id) => {
    const entry = data.entries.find((entry) => entry.id === id);
    return entry ? [entry] : [];
  }) : [];

  const cancel = () => {
    worker.current?.terminate();
    worker.current = null;
    setUpdate(null);
  };

  const search = () => {
    if (busy || !query.trim() || !data.entries.length) return;
    const tags = new Map(data.topics.map(({ id, name }) => [id, name]));
    const documents = data.entries.flatMap((entry) => {
      const tagNames = entry.topics.map(({ topicId }) => tags.get(topicId)).filter(Boolean).join('、');
      const text = [entry.title?.slice(0, 120), tagNames.slice(0, 120), entry.text.slice(0, 480), entry.memo?.slice(0, 180)]
        .filter(Boolean).join('\n').trim();
      return text ? [{ id: entry.id, text }] : [];
    });
    if (!documents.length) {
      setUpdate({ phase: 'done', ids: [] });
      return;
    }

    setUpdate({ phase: 'loading' });
    try {
      if (!worker.current) {
        const instance = new Worker(new URL('../core/localTopicSearch.worker.ts', import.meta.url), { type: 'module' });
        worker.current = instance;
        instance.onmessage = (event: MessageEvent<LocalTopicSearchUpdate>) => {
          if (worker.current === instance) setUpdate(event.data);
        };
        instance.onerror = () => {
          if (worker.current !== instance) return;
          cancel();
          setUpdate({ phase: 'error', reason: 'model' });
        };
      }
      const request: LocalTopicSearchRequest = { query: query.trim(), documents };
      worker.current.postMessage(request);
    } catch {
      cancel();
      setUpdate({ phase: 'error', reason: 'model' });
    }
  };

  return (
    <details className="howto local-topic-search" open={open === 'open'}
      onToggle={(event) => setOpen(event.currentTarget.open ? 'open' : 'closed')}>
      <summary>{t('端末内で話題を探す（試作）')}</summary>
      <form className="form local-topic-form" onSubmit={(event) => { event.preventDefault(); search(); }}>
        <p className="muted small">
          {t('日本語のやり取りから、意味が近い話題を探します。会話と話題は端末の中で処理します。初回は検索用データを約60〜75MBダウンロードします。')}
        </p>
        <label className="field">
          {t('相手のメッセージや会話の一部')}
          <textarea className="textarea" rows={3} value={query} maxLength={QUERY_LIMIT} disabled={busy}
            placeholder={t('例：休みの日は、ひとりでどんなことをしますか？')}
            onChange={(event) => { setQuery(event.target.value); setUpdate(null); }} />
        </label>
        <div className="local-topic-actions">
          <button className="btn small" type="submit" disabled={busy || !query.trim() || !data.entries.length}>{t('話題を探す')}</button>
          {busy && <button className="link small-link" type="button" onClick={cancel}>{t('検索を中止')}</button>}
        </div>
        <div className="muted small" role="status">
          {!data.entries.length && t('検索できる保存済みの話題はまだありません。')}
          {update?.phase === 'loading' && t('検索の準備中… 初回は時間がかかることがあります。')}
          {update?.phase === 'indexing' && t('話題を読み取り中（{done}/{total}件）', { done: update.done, total: update.total })}
          {update?.phase === 'done' && (candidates.length
            ? t('近い話題が{n}件見つかりました。', { n: candidates.length })
            : t('近い話題は見つかりませんでした。'))}
        </div>
        {update?.phase === 'error' && <p className="ai-msg error" role="alert">{update.reason === 'model'
          ? t('検索を準備できませんでした。通信を確認して再試行してください。続く場合はブラウザが対応していない可能性があります。')
          : t('話題を検索できませんでした。もう一度お試しください。')}</p>}
        {candidates.length > 0 && <ul className="rows local-topic-results">
          {candidates.map((entry) => {
            const { head, rest } = entryPreview(entry);
            return <li key={entry.id}>
              <button className="link" type="button" onClick={() => go('/edit/' + encodeURIComponent(entry.id))}>
                <strong>{head || t('（本文なし）')}</strong>
                {rest && <span className="muted small">{rest}</span>}
              </button>
              {entry.text.trim() && <button className="btn small" type="button" onClick={(event) => copyText(entry.text, event.currentTarget)}>
                {t('本文をコピー')}
              </button>}
            </li>;
          })}
        </ul>}
      </form>
    </details>
  );
}
