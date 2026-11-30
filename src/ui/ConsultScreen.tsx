import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { aiErrorMessage, draftConsultReply } from '../core/ai';
import type { ImportDraft } from '../core/importers';
import { entryLabel, newId, today } from '../core/types';
import { t } from '../i18n';
import { useAiSettings } from './AiTools';
import { Header } from './components';
import { useFeatures } from './features';
import { go, useData } from './hooks';
import { copyText } from './interact';
import { LocalTopicSearch } from './LocalTopicSearch';
import './consult.css';

export interface Consultation {
  conversation: string;
  topicId: string | null;
  reply: string | null;
}

export default function ConsultScreen({ consultation, setConsultation, onOpenReply }: {
  consultation: Consultation;
  setConsultation: Dispatch<SetStateAction<Consultation>>;
  onOpenReply: (draft: ImportDraft) => void;
}) {
  const data = useData();
  const { copy } = useFeatures();
  const [ai] = useAiSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const { conversation, reply, topicId } = consultation;
  const topic = data.entries.find((entry) => entry.id === topicId);
  const ready = ai.enabled && !!ai.apiKey.trim();

  const generate = async () => {
    if (request.current || !ready || !conversation.trim()) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const reference = topic && { title: topic.title ?? '', text: topic.text };
      const text = await draftConsultReply(ai.apiKey, conversation.trim(), reference, controller.signal);
      if (!controller.signal.aborted) setConsultation((draft) => ({ ...draft, reply: text }));
    } catch (error) {
      if (!controller.signal.aborted) setError(aiErrorMessage(error));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const openEditor = () => {
    const text = reply?.trim();
    if (!text) return;
    onOpenReply({ key: newId(), include: true, title: '', text, speaker: 'self', talkedOn: today(), people: [], topics: [] });
  };

  return (
    <div className="screen">
      <Header title={t('相談')} />
      <div className="form">
        <label className="field">
          {t('相手のメッセージや相談したいこと')}
          <textarea className="textarea consult-text" rows={4} value={conversation} maxLength={4000} disabled={busy}
            placeholder={t('例：休みの日は、ひとりでどんなことをしますか？')}
            onChange={(event) => {
              setError('');
              setConsultation({ conversation: event.target.value, topicId: null, reply: null });
            }} />
        </label>
        <LocalTopicSearch data={data} conversation={conversation} topicId={topicId} pickingDisabled={busy}
          onPick={(id) => setConsultation((draft) => ({ ...draft, topicId: id }))} />
        <section className="panel form consult-panel">
          <h2>{t('返信を考える')}</h2>
          {topic && <div className="consult-actions">
            <p className="muted small">{t('参考にする話題：{name}', { name: entryLabel(topic) })}</p>
            <button className="link small-link" type="button" disabled={busy}
              onClick={() => setConsultation((draft) => ({ ...draft, topicId: null }))}>{t('外す')}</button>
          </div>}
          {ready ? (
            <>
              <p className="muted small">{t('入力した会話と選んだ話題をClaudeに送ります。APIの利用料がかかります。')}</p>
              <div className="consult-actions">
                <button className="btn small primary" type="button" onClick={generate}
                  disabled={busy || !conversation.trim()}>{t('返信案を作る')}</button>
                {busy && <span className="muted small" role="status">{t('返信案を作成中…')}</span>}
              </div>
            </>
          ) : (
            <>
              <p className="muted small">{t('返信案を作るには、設定でAIをオンにしてClaudeのAPIキーを入れてください。')}</p>
              <div className="consult-actions">
                <button className="link small-link" type="button" onClick={() => go('/settings/features/ai')}>{t('AIの設定を開く')}</button>
              </div>
            </>
          )}
          {error && <p className="ai-msg error" role="alert">{error}</p>}
          {reply !== null && (
            <>
              <label className="field">
                {t('返信案')}
                <textarea className="textarea consult-text" rows={4} value={reply} disabled={busy}
                  onChange={(event) => {
                    const text = event.target.value;
                    setConsultation((draft) => ({ ...draft, reply: text }));
                  }} />
              </label>
              <div className="consult-actions">
                {copy && <button className="btn small" type="button" disabled={busy || !reply.trim()}
                  onClick={(event) => copyText(reply.trim(), event.currentTarget)}>{t('本文をコピー')}</button>}
                <button className="btn small" type="button" disabled={busy || !reply.trim()} onClick={openEditor}>
                  {t('話題として保存')}
                </button>
              </div>
            </>
          )}
        </section>
        <div className="consult-actions">
          <button className="link small-link" type="button" onClick={() => go('/import/reply')}>
            {t('チャットAIへの依頼文・取り込み')}
          </button>
        </div>
      </div>
    </div>
  );
}
