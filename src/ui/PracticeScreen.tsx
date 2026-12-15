import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { aiCredentials, aiErrorMessage, practiceConversation, PRACTICE_STYLES, type PracticeLine } from '../core/ai';
import { deviceReplyError } from '../core/deviceReplies';
import { searchEntries } from '../core/search';
import { entryLabel } from '../core/types';
import { t } from '../i18n';
import { useAiSettings } from './AiTools';
import { AiProviderPicker, DeviceAiInfo, DeviceAiUnavailable, useAiProvider } from './AiProvider';
import { Header, PICK_PAGE, PickerSearch, PickRow } from './components';
import { back, go, useData, usePref, useStore } from './hooks';
import { EntryVoiceInput } from './EntryVoiceInput';
import { ChoiceField } from './ChoiceField';
import './practice.css';

const ROUNDS = 3;

export default function PracticeScreen({ initialTopicId, fromEditor }: { initialTopicId?: string; fromEditor: boolean }) {
  const aiProvider = useAiProvider();
  const fallback = fromEditor && initialTopicId ? '/edit/' + encodeURIComponent(initialTopicId) : '/ai/practice';
  return <div className="screen">
    <Header title={t('会話練習')} left={<button className="link" type="button" onClick={() => back(fallback)}>{t('‹ 戻る')}</button>} />
    <PracticePanel initialTopicId={initialTopicId} aiProvider={aiProvider} />
  </div>;
}

export function PracticePanel({ initialTopicId, aiProvider }: { initialTopicId?: string; aiProvider: ReturnType<typeof useAiProvider> }) {
  const store = useStore();
  const data = useData();
  const { entries } = data;
  const [ai] = useAiSettings();
  const { provider, choose, deviceReady, engine, recheck } = aiProvider;
  const [topicId, selectTopic] = useState(initialTopicId ?? '');
  const [keyword, setKeyword] = useState('');
  const query = useDeferredValue(keyword);
  const [limit, setLimit] = useState(PICK_PAGE);
  const [modelInUse, setModelInUse] = useState<Parameters<typeof practiceConversation>[0]>();
  const [download, setDownload] = useState<number>();
  const [scene, setScene] = useState('');
  const [style, setStyle] = usePref<keyof typeof PRACTICE_STYLES>('practice:reply-style', 'natural');
  const [lines, setLines] = useState<PracticeLine[]>([]);
  const [answer, setAnswer] = useState('');
  const [note, setNote] = useState('');
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const recentMessage = useRef<HTMLLIElement>(null);
  useEffect(() => { recentMessage.current?.scrollIntoView({ block: 'nearest' }); }, [lines.length]);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const topic = entries.find(({ id }) => id === topicId);
  const choices = useMemo(() => searchEntries(data, query).filter((entry) => entry.id !== topicId && entryLabel(entry)), [data, query, topicId]);
  const rounds = Math.floor(lines.length / 2);
  const ready = !!modelInUse || (provider === 'device' ? deviceReady === true : ai.enabled && !!aiCredentials(ai).key);

  const send = async () => {
    const text = answer.trim();
    if (!ready || !topic || request.current || finished || (lines.length > 0 && !text)) return;
    const next = lines.length ? [...lines, { role: 'user' as const, content: text }] : [];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new DOMException('AI timed out', 'TimeoutError')), 8 * 60_000);
    request.current = controller;
    setBusy(true);
    setDownload(undefined);
    setError('');
    const model = modelInUse ?? (provider === 'device' ? { kind: 'device' as const } : { kind: 'api' as const, credentials: aiCredentials(ai) });
    try {
      const reply = await practiceConversation(model, scene.trim() || t('初対面で雑談する'), {
        title: topic.title?.slice(0, 150) ?? '', text: topic.text.slice(0, 2500),
      }, next, style, controller.signal, setDownload);
      if (controller.signal.aborted) return;
      setModelInUse(model);
      setLines([...next, { role: 'assistant', content: reply }]);
      setAnswer('');
      if (rounds + Number(lines.length > 0) >= ROUNDS) setFinished(true);
    } catch (err) {
      if (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError') setError(model.kind === 'device' ? deviceReplyError(err) : aiErrorMessage(err));
    } finally {
      clearTimeout(timeout);
      request.current = null;
      if (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError') setBusy(false);
    }
  };

  const saveNote = async () => {
    if (saving || !topic || !note.trim()) return;
    setSaving(true);
    setError('');
    try {
      if (!await store.appendEntryMemo(topic.id, t('会話練習のメモ') + '\n' + note.trim())) {
        setError(t('元の話題が見つかりません。'));
      } else setSaved(true);
    } catch {
      setError(t('保存できませんでした。もう一度押してください'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="form">
      <section className="panel form practice-panel">
        {lines.length === 0 ? <>
          {!entries.length && <p className="muted small">{t('先に練習に使う話題を保存してください。')}</p>}
          <div className="picker">
            <label htmlFor="practice-topic">{t('練習に使う話題')}</label>
            {topic && <div className="chips">
              <button type="button" className="chip topic on" disabled={busy} onClick={() => selectTopic('')}
                aria-label={t('「{name}」を外す', { name: entryLabel(topic) })}>{entryLabel(topic)} <span className="x">×</span></button>
            </div>}
            <PickerSearch id="practice-topic" value={keyword} disabled={busy} placeholder={t('保存済みの話題を検索')}
              onChange={(value) => { setKeyword(value); setLimit(PICK_PAGE); }} />
            {choices.length > 0 && <PickRow more={choices.length > limit} onMore={() => setLimit((n) => n + PICK_PAGE)}
              wrap={!!query.trim()} resetKey={query}>
              {choices.slice(0, limit).map((entry) => <button key={entry.id} className="chip topic" type="button" disabled={busy}
                onClick={() => { selectTopic(entry.id); setKeyword(''); setLimit(PICK_PAGE); }}>＋ {entryLabel(entry)}</button>)}
            </PickRow>}
            {!!query.trim() && choices.length === 0 && <p className="muted small pick-empty">{t('該当する話題がありません。')}</p>}
          </div>
          <label className="field">
            {t('練習する場面')}
            <input type="text" value={scene} maxLength={150} placeholder={t('初対面で雑談する')}
              disabled={busy} onChange={(e) => setScene(e.target.value)} />
          </label>
          <ChoiceField label={t('相手の返信の傾向')} value={style} onChange={setStyle} disabled={busy} options={[
            { value: 'natural', label: t('自然に返す') },
            { value: 'curious', label: t('質問で広げる') },
            { value: 'brief', label: t('短く返す') },
            { value: 'reserved', label: t('少しそっけない') },
          ]} />
          <AiProviderPicker safariWarning={t('Safariでは端末内AIによる会話練習が不安定です')} provider={provider} choose={choose} disabled={busy} />
          {ready ? <>
            {provider === 'device' ? <DeviceAiInfo engine={engine} />
              : <p className="muted small">{t('選んだ話題と練習中の発言を選択した提供元に送ります。APIの利用料がかかります。')}</p>}
            <button className="btn primary" type="button" disabled={busy || !topic} onClick={send}>{t('練習を始める')}</button>
          </> : provider === 'device' ? (deviceReady === false
            ? <DeviceAiUnavailable recheck={recheck} /> : <p className="muted small">{t('読み込み中…')}</p>) : <>
            <p className="muted small">{t('会話練習には、設定でAIをオンにして外部APIのキーを入れてください。')}</p>
            <button className="link small-link" type="button" onClick={() => go('/settings/features/ai')}>{t('AIの設定を開く')}</button>
          </>}
        </> : <>
          <h2>{topic ? entryLabel(topic) : t('元の話題が見つかりません。')}</h2>
          <p className="muted small">{t('{done}/{total}往復', { done: rounds, total: ROUNDS })}</p>
          <ol className="thread-timeline" aria-label={t('会話練習')}>
            {lines.map((line, index) => (
              <li key={index} ref={index === lines.length - 1 ? recentMessage : undefined}
                className={line.role === 'user' ? 'thread-message own' : 'thread-message'}>
                <span className="thread-speaker">{line.role === 'user' ? t('自分') : t('AIの相手役')}</span>
                <div className="thread-bubble"><p>{line.content}</p></div>
                {finished && line.role === 'user' && <button className="link small-link" type="button" disabled={saving}
                  onClick={() => { setNote(line.content); setSaved(false); }}>{t('この発言をメモに使う')}</button>}
              </li>
            ))}
          </ol>
          {!finished && <form className="form practice-panel" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <label className="field">
              {t('あなたの返事')}
              <textarea className="textarea practice-text" rows={3} maxLength={1000} value={answer} disabled={busy}
                onChange={(e) => setAnswer(e.target.value)} />
            </label>
            {!busy && <EntryVoiceInput insertLabel={t('返事の入力欄に追加')} onInsert={(transcript) =>
              setAnswer((value) => [value, transcript].filter(Boolean).join('\n').slice(0, 1000))} />}
            <div className="practice-actions">
              <button className="btn small primary" type="submit" disabled={busy || !answer.trim() || !ready || !topic}>{t('返事を送る')}</button>
              <button className="link small-link" type="button" disabled={busy || !rounds} onClick={() => { setFinished(true); setError(''); }}>{t('練習を終える')}</button>
            </div>
          </form>}
        </>}
        {busy && <p className="muted small" role="status">{download !== undefined && download < 100
          ? t('端末内モデルを準備中（{n}%）', { n: download }) : t('AIが返事を考えています…')}</p>}
        {error && <p className="ai-msg error" role="alert">{error}</p>}
      </section>
      {finished && <section className="panel form practice-panel">
        <h2>{t('会話練習のメモ')}</h2>
        <label className="field">
          {t('次に使いたい言い回し')}
          <textarea className="textarea practice-text" rows={3} value={note} disabled={saving}
            onChange={(e) => { setNote(e.target.value); setSaved(false); }} />
        </label>
        <div className="practice-actions">
          <button className="btn small primary" type="button" disabled={saving || saved || !note.trim() || !topic}
            onClick={saveNote}>{t('元の話題のメモに追加')}</button>
          {saved && <span role="status">{t('保存しました')}</span>}
        </div>
        {saved && topic && <button className="link small-link" type="button" onClick={() => go('/edit/' + encodeURIComponent(topic.id))}>{t('元の話題を開く')}</button>}
      </section>}
    </div>
  );
}
