import { useEffect, useRef, useState } from 'react';
import { aiErrorMessage, practiceConversation, type PracticeLine } from '../core/ai';
import { normalize } from '../core/search';
import { entryLabel } from '../core/types';
import { t } from '../i18n';
import { useAiSettings } from './AiTools';
import { AiProviderPicker, useAiProvider } from './AiProvider';
import { Header } from './components';
import { back, go, useData, useStore } from './hooks';
import './practice.css';

const ROUNDS = 3;

export default function PracticeScreen({ initialTopicId, fromEditor }: { initialTopicId?: string; fromEditor: boolean }) {
  const store = useStore();
  const { entries } = useData();
  const [ai] = useAiSettings();
  const { provider, choose, deviceReady } = useAiProvider();
  const [topicId, selectTopic] = useState(initialTopicId ?? '');
  const [keyword, setKeyword] = useState('');
  const [scene, setScene] = useState('');
  const [lines, setLines] = useState<PracticeLine[]>([]);
  const [answer, setAnswer] = useState('');
  const [note, setNote] = useState('');
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const topic = entries.find(({ id }) => id === topicId);
  const term = normalize(keyword);
  const choices = entries.filter((entry) => entry.id !== topicId && normalize((entry.title ?? '') + ' ' + entry.text).includes(term)).slice(0, 40);
  const rounds = Math.floor(lines.length / 2);
  const ready = provider === 'device' ? deviceReady === true : ai.enabled && !!ai.apiKey.trim();
  const fallback = fromEditor && initialTopicId ? '/edit/' + encodeURIComponent(initialTopicId) : '/consult';

  const send = async () => {
    const text = answer.trim();
    if (!ready || !topic || request.current || finished || (lines.length > 0 && !text)) return;
    const next = lines.length ? [...lines, { role: 'user' as const, content: text }] : [];
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const model = provider === 'device' ? { kind: 'device' as const } : { kind: 'api' as const, apiKey: ai.apiKey };
      const reply = await practiceConversation(model, scene.trim() || t('初対面で雑談する'), {
        title: topic.title?.slice(0, 150) ?? '', text: topic.text.slice(0, 2500),
      }, next, controller.signal);
      if (controller.signal.aborted) return;
      setLines([...next, { role: 'assistant', content: reply }]);
      setAnswer('');
      if (rounds + Number(lines.length > 0) >= ROUNDS) setFinished(true);
    } catch (err) {
      if (!controller.signal.aborted) setError(provider === 'device' ? t('端末内AIが返事を作れませんでした。もう一度お試しください。') : aiErrorMessage(err));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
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
    <div className="screen">
      <Header title={t('会話練習')} left={<button className="link" type="button" onClick={() => back(fallback)}>{t('‹ 戻る')}</button>} />
      <div className="form">
        <section className="panel form practice-panel">
          {lines.length === 0 ? <>
            {!entries.length && <p className="muted small">{t('先に練習に使う話題を保存してください。')}</p>}
            <label className="field">
              {t('保存済みの話題を検索')}
              <input type="search" value={keyword} disabled={busy} onChange={(e) => setKeyword(e.target.value)} />
            </label>
            <label className="field">
              {t('練習に使う話題')}
              <select className="select" value={topic?.id ?? ''} disabled={busy} onChange={(e) => selectTopic(e.target.value)}>
                <option value="">{t('話題を選ぶ')}</option>
                {topic && <option value={topic.id}>{entryLabel(topic)}</option>}
                {choices.map((entry) => <option key={entry.id} value={entry.id}>{entryLabel(entry)}</option>)}
              </select>
            </label>
            <label className="field">
              {t('練習する場面')}
              <input type="text" value={scene} maxLength={150} placeholder={t('初対面で雑談する')}
                disabled={busy} onChange={(e) => setScene(e.target.value)} />
            </label>
            <AiProviderPicker provider={provider} choose={choose} disabled={busy} />
            {ready ? <>
              <p className="muted small">{provider === 'device'
                ? t('会話練習を端末内で行います。初回はブラウザがAIモデルを準備します。')
                : t('選んだ話題と練習中の発言をClaudeに送ります。APIの利用料がかかります。')}</p>
              <button className="btn primary" type="button" disabled={busy || !topic} onClick={send}>{t('練習を始める')}</button>
            </> : provider === 'device' ? <p className="muted small">{deviceReady === false
              ? t('このブラウザでは端末内AIで会話練習を始められません。') : t('読み込み中…')}</p> : <>
              <p className="muted small">{t('会話練習には、設定でAIをオンにしてClaudeのAPIキーを入れてください。')}</p>
              <button className="link small-link" type="button" onClick={() => go('/settings/features/ai')}>{t('AIの設定を開く')}</button>
            </>}
          </> : <>
            <h2>{topic ? entryLabel(topic) : t('元の話題が見つかりません。')}</h2>
            <p className="muted small">{t('{done}/{total}往復', { done: rounds, total: ROUNDS })}</p>
            <ol className="practice-lines">
              {lines.map((line, index) => (
                <li key={index} className={line.role === 'user' ? 'mine' : undefined}>
                  <span className="muted small">{line.role === 'user' ? t('自分') : t('AIの相手役')}</span>
                  <p>{line.content}</p>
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
              <div className="practice-actions">
                <button className="btn small primary" type="submit" disabled={busy || !answer.trim() || !ready || !topic}>{t('返事を送る')}</button>
                <button className="link small-link" type="button" disabled={busy || !rounds} onClick={() => { setFinished(true); setError(''); }}>{t('練習を終える')}</button>
              </div>
            </form>}
          </>}
          {busy && <p className="muted small" role="status">{t('AIが返事を考えています…')}</p>}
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
    </div>
  );
}
