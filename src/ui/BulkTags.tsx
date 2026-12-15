import { appleWebKit } from '../core/appleWebkit';
import { useEffect, useRef, useState } from 'react';
import { aiCredentials, aiErrorMessage, suggestTags } from '../core/ai';
import { deviceReplyError } from '../core/deviceReplies';
import { suggestDeviceTags } from '../core/deviceTags';
import { normalize, searchEntries } from '../core/search';
import { entryLabel, type ID } from '../core/types';
import { t } from '../i18n';
import { useAiSettings } from './AiTools';
import { AiProviderPicker, DeviceAiUnavailable, type useAiProvider } from './AiProvider';
import { go, useData, useStore } from './hooks';

export function BulkTags({ aiProvider }: { aiProvider: ReturnType<typeof useAiProvider> }) {
  const data = useData();
  const { entries, topics } = data;
  const store = useStore();
  const [ai] = useAiSettings();
  const { provider, choose, deviceReady, recheck } = aiProvider;
  const [selected, select] = useState<ID[]>([]);
  const [tagIds, setTags] = useState<ID[]>([]);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<ReadonlyMap<ID, readonly ID[]> | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [download, setDownload] = useState<number>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const matched = searchEntries(data, query);
  const basicTags = provider === 'device' && appleWebKit(navigator.userAgent);
  const ready = provider === 'device' ? basicTags || deviceReady : ai.enabled && !!aiCredentials(ai).key;
  const toggle = (list: ID[], id: ID) => list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
  const topicNames = new Map(topics.map((tag) => [tag.id, tag.name]));
  const save = async (changes: ReadonlyMap<ID, readonly ID[]>) => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const count = await store.addTagsToEntries(changes, 'ai');
      setPending(null);
      setStatus(t('{n}件にタグを付けました', { n: count }));
    } catch { setError(t('保存できませんでした。もう一度押してください')); }
    finally { setBusy(false); }
  };
  const suggest = async () => {
    if (request.current || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setStatus('');
    setPending(null);
    setDownload(undefined);
    const chosenEntries = entries.filter(({ id }) => selected.includes(id));
    const candidates = topics.filter(({ id }) => !tagIds.length || tagIds.includes(id));
    const changes = new Map<ID, ID[]>();
    let done = 0;
    let failed = 0;
    let failure = '';
    setProgress({ done, total: chosenEntries.length });
    try {
      for (const entry of chosenEntries) {
        const available = candidates.filter(({ id }) => !entry.topics.some(({ topicId }) => topicId === id));
        const body = [entry.title, entry.text, entry.memo].filter(Boolean).join('\n').slice(0, 1200);
        try {
          if (available.length) {
            let tags: ID[];
            if (provider === 'device') {
              tags = await suggestDeviceTags(body, available, controller.signal, setDownload);
            } else {
              const suggestions = await suggestTags(aiCredentials(ai), body, { people: [], topics: available.map(({ name }) => name) }, controller.signal);
              const names = new Set(suggestions.topics.map(normalize));
              tags = available.filter(({ name }) => names.has(normalize(name))).map(({ id }) => id);
            }
            if (tags.length) changes.set(entry.id, tags);
          }
        } catch (reason) {
          if (controller.signal.aborted) break;
          const issue = reason as { name?: string; status?: number };
          failure = provider === 'device' ? deviceReplyError(reason) : aiErrorMessage(reason);
          const blocked = [401, 402, 403, 429].includes(issue?.status ?? 0)
            || ['NetworkError', 'NotAllowedError', 'NotSupportedError', 'InvalidStateError', 'OperationError', 'TimeoutError'].includes(issue?.name ?? '');
          if (blocked) {
            failed += chosenEntries.length - done;
            break;
          }
          failed++;
        }
        setProgress({ done: ++done, total: chosenEntries.length });
      }
      if (!controller.signal.aborted || controller.signal.reason === 'cancelled') {
        if (changes.size || (!failed && !controller.signal.aborted)) setPending(changes);
        if (failed) setError(t('{n}件のタグ候補を作れませんでした。', { n: failed }) + ' ' + failure);
        if (controller.signal.aborted) setStatus(t('タグ候補の作成を中止しました。'));
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted || controller.signal.reason === 'cancelled') {
        setProgress(undefined);
        setDownload(undefined);
        setBusy(false);
      }
    }
  };

  return <section className="panel form">
    {entries.length > 0 ? <>
      <label className="field">
        {t('話題を検索')}
        <input type="search" value={query} disabled={busy} placeholder={t('本文・人・タグで検索')}
          onChange={(event) => setQuery(event.target.value)} />
      </label>
      <fieldset className="choice-field" disabled={busy}>
        <legend>{t('タグ候補を出す話題を選ぶ')} · {t('{n}件', { n: selected.length })}</legend>
        <div className="consult-actions">
          <button className="link small-link" type="button" disabled={!matched.length}
            onClick={() => { select([...new Set([...selected, ...matched.map(({ id }) => id)])]); setPending(null); }}>
            {t('表示中の話題をすべて選ぶ')}
          </button>
          {selected.length > 0 && <button className="link small-link" type="button"
            onClick={() => { select([]); setPending(null); }}>{t('選択を解除')}</button>}
        </div>
        <div className="choice-options bulk-tag-choices">
          {matched.map((entry) => <label className="choice-option" key={entry.id}>
            <input type="checkbox" checked={selected.includes(entry.id)}
              onChange={() => { select(toggle(selected, entry.id)); setPending(null); }} />{entryLabel(entry)}
          </label>)}
          {matched.length === 0 && <p className="muted small">{t('見つかりませんでした')}</p>}
        </div>
      </fieldset>
    </> : <p className="muted small">{t('まだ話題がありません')}</p>}
    {topics.length === 0 && <p className="muted small">{t('タグ候補を出すには、先にタグを登録してください。')}</p>}
    {basicTags && <p className="muted small">{t('話題の本文などに名前が含まれるタグを候補に出します。')}</p>}
    {provider === 'device' && !basicTags && deviceReady === false && <DeviceAiUnavailable recheck={recheck} />}
    {provider === 'api' && (ready ? <p className="muted small">{t('選んだ話題の本文とメモを選択した提供元に送ります。')}</p> :
      <button className="link small-link" type="button" onClick={() => go('/settings/features/ai')}>{t('AIの設定を開く')}</button>)}

    <button className="btn small primary" type="button" disabled={busy || !ready || !selected.length || !topics.length}
      onClick={() => void suggest()}>{t('タグ候補を出す')}</button>
    {progress && <div className="consult-actions">
      <p className="muted small" role="status">{download !== undefined && download < 100
        ? t('端末内モデルを準備中（{n}%）', { n: download })
        : t('タグ候補を作成中（{done}/{total}件）', progress)}</p>
      <button className="link small-link" type="button"
        onClick={() => request.current?.abort('cancelled')}>{t('候補の作成を中止')}</button>
    </div>}
    {pending && (pending.size ? <section className="form">
      <h2>{t('タグ候補')}</h2>
      <ul>{[...pending].map(([id, tags]) => <li key={id}>{entryLabel(entries.find((entry) => entry.id === id) ?? { text: '' })} · {tags.map((tag) => topicNames.get(tag)).join('、')}</li>)}</ul>
      <button className="btn small primary" type="button" disabled={busy} onClick={() => void save(pending)}>{t('提案されたタグを付ける')}</button>
    </section> : <p className="muted small">{t('追加できるタグの候補はありません。')}</p>)}
    {busy && !progress && <p className="muted small" role="status">{t('処理中…')}</p>}
    {status && <p className="muted small" role="status">{status}</p>}
    {error && <p className="ai-msg error" role="alert">{error}</p>}

    <details className="entry-details">
      <summary>{t('候補にするタグ・AIの設定')}</summary>
      <div className="form">
        <AiProviderPicker verifiedInWebKit provider={provider} choose={(next) => { choose(next); setPending(null); }} disabled={busy} />
        {topics.length > 0 && <fieldset className="choice-field" disabled={busy}>
          <legend>{t('候補に使うタグを絞る')}</legend>
          <p className="muted small">{t('タグが未選択なら登録済みのタグ全体から探します。候補を確認してから追加できます。')}</p>
          {tagIds.length > 0 && <button className="link small-link" type="button"
            onClick={() => { setTags([]); setPending(null); }}>{t('選択を解除')}</button>}
          <div className="choice-options bulk-tag-choices">
            {topics.map(({ id, name }) => <label className="choice-option" key={id}>
              <input type="checkbox" checked={tagIds.includes(id)}
                onChange={() => { setTags(toggle(tagIds, id)); setPending(null); }} />{name}
            </label>)}
          </div>
        </fieldset>}
      </div>
    </details>
  </section>;
}
