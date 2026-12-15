import { appleWebKit } from '../core/appleWebkit';
import { useEffect, useId, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { aiCredentials, aiErrorMessage, draftConsultReply, transcribeImage } from '../core/ai';
import { deviceReplyError, makeConsultReplies, promptOnDeviceWithFallback, type REPLY_MODES, type REPLY_PURPOSES } from '../core/deviceReplies';
import { loadReplyStyle } from '../core/replyStyle';
import type { ImportDraft } from '../core/importers';
import { entryLabel, newId, today } from '../core/types';
import { t } from '../i18n';
import { useAiSettings } from './AiTools';
import { AiProviderPicker, DeviceAiInfo, DeviceAiUnavailable, DeviceAiVerificationNote, useAiProvider } from './AiProvider';
import { confirmLeave } from './discard';
import { ReplyStyleScreen } from './ReplyStyleScreen';
import { Header } from './components';
import { useFeatures } from './features';
import { go, useData, usePref } from './hooks';
import { copyText, toastError } from './interact';
import { LocalTopicSearch } from './LocalTopicSearch';
import { AI_TOOLS, type AiTool } from './aiTools';
import { Icon } from './icons';
import { BulkTags } from './BulkTags';
import { EntryVoiceInput } from './EntryVoiceInput';
import { ChoiceField } from './ChoiceField';
import { ConsultChoices } from './ConsultChoices';
import { PracticePanel } from './PracticeScreen';
import './consult.css';

export interface Consultation {
  conversation: string;
  topicId: string | null;
  reply: string | null;
  suggestions?: ImportDraft[];
  selected?: ImportDraft;
}

const PURPOSES: Record<keyof typeof REPLY_PURPOSES, string> = {
  none: '指定なし', continue: '会話を続ける', connect: '距離を縮める', invite: '誘う',
  plan: '日程を決める', feelings: '気持ちを伝える', decline: 'やんわり断る', apologize: '謝る', thank: 'お礼を伝える',
};

export default function ConsultScreen({ consultation, setConsultation, onOpenReply, onOpenEntryOcr, requestedTool, voiceTool, chatTool }: {
  consultation: Consultation;
  setConsultation: Dispatch<SetStateAction<Consultation>>;
  onOpenReply: (draft: ImportDraft) => void;
  onOpenEntryOcr: (text: string, file?: File) => void;
  requestedTool?: AiTool;
  voiceTool: ReactNode;
  chatTool: ReactNode;
}) {
  const data = useData();
  const { copy, voiceInput } = useFeatures();
  const [ai] = useAiSettings();
  const [ocrTarget, setOcrTarget] = usePref<'topic' | 'profile'>('ocr:target', 'topic');
  const ocrFile = useRef<HTMLInputElement>(null);
  const [imageResult, setImageResult] = useState<{ file: File; original: string; text: string }>();
  const [imageBusy, setImageBusy] = useState<'read' | 'polish'>();
  const [imagePolishStatus, setImagePolishStatus] = useState('');
  const [imageError, setImageError] = useState('');
  const [ocrPerson, setOcrPerson] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const aiProvider = useAiProvider();
  const { provider, choose, deviceReady, engine, recheck } = aiProvider;
  const panelId = useId();
  const [tool, setTool] = useState(requestedTool);
  const [opened, setOpened] = useState<AiTool[]>(requestedTool ? [requestedTool] : []);
  const triggers = useRef<Partial<Record<AiTool, HTMLButtonElement>>>({});
  useEffect(() => {
    setTool(requestedTool);
    if (requestedTool) setOpened((current) => current.includes(requestedTool) ? current : [...current, requestedTool]);
  }, [requestedTool]);

  const changeTool = (next?: AiTool) => {
    setTool(next);
    if (next) {
      setOpened((current) => current.includes(next) ? current : [...current, next]);
      requestAnimationFrame(() => triggers.current[next]?.scrollIntoView({ block: 'nearest' }));
    }
  };
  const [download, setDownload] = useState<number>();
  const [guidance, setGuidance] = useState('');
  const [styleOpened, setStyleOpened] = useState(false);
  const [mode, setMode] = usePref<keyof typeof REPLY_MODES>('consult:reply-mode', 'natural');
  const [purpose, setPurpose] = usePref<keyof typeof REPLY_PURPOSES>('consult:reply-purpose', 'none');
  const [count, setCount] = usePref<'1' | '3' | '5'>('consult:reply-count', '3');
  const [situation, setSituation] = usePref<'on' | 'off'>('consult:include-situation', 'off');
  const [newTags, setNewTags] = usePref<'on' | 'off'>('consult:allow-new-tags', 'off');
  const request = useRef<AbortController | null>(null);
  const replyInput = useRef<HTMLTextAreaElement | null>(null);
  const searchInput = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const { conversation, reply, topicId, suggestions = [], selected } = consultation;
  const topic = data.entries.find((entry) => entry.id === topicId);
  const ready = ai.enabled && !!aiCredentials(ai).key;
  const basicOcrPolish = provider === 'device' && appleWebKit(navigator.userAgent);
  const canGenerate = provider === 'device' ? deviceReady === true : ready;

  const generate = async (device: boolean) => {
    if (request.current || !(device ? deviceReady : ready) || !conversation.trim()) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setDownload(undefined);
    setError('');
    try {
      const reference = topic && { title: topic.title ?? '', text: topic.text };
      const limit = count === '5' ? 5 : count === '1' ? 1 : 3;
      const drafts = await makeConsultReplies({ conversation: conversation.trim(), guidance: guidance.trim(), topic: reference,
        knownTags: data.topics.map(({ name }) => name), includeSituation: situation === 'on', allowNewTags: newTags === 'on',
        mode, limit, purpose, style: loadReplyStyle() },
      (prompt, schema) => device ? promptOnDeviceWithFallback(prompt, controller.signal, schema, setDownload) : draftConsultReply(aiCredentials(ai), prompt, schema, controller.signal));
      if (controller.signal.aborted) return;
      setConsultation((draft) => ({ ...draft, suggestions: drafts, selected: drafts[0], reply: drafts[0].text }));
    } catch (error) {
      if (!controller.signal.aborted) setError(device ? deviceReplyError(error) : aiErrorMessage(error));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const changeConversation = (value: string) => {
    setError('');
    setConsultation({ conversation: value, topicId: null, reply: null });
  };

  const pasteConversation = async (input: HTMLTextAreaElement | null) => {
    try {
      const text = await navigator.clipboard.readText();
      if (!input || input.disabled) return;
      if (!text.trim()) {
        toastError(t('コピーした文章がありません。'));
        return;
      }
      const value = input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd);
      changeConversation(value.slice(0, input.maxLength));
    } catch {
      toastError(t('貼り付けできませんでした。入力欄を長押しして貼り付けてください。'));
    }
  };

  const openEditor = () => {
    const text = reply?.trim();
    if (!text) return;
    confirmLeave(() => onOpenReply({ key: newId(), include: true, title: '', talkedOn: today(), people: [], topics: [],
      ...selected, text, speaker: 'self' }));
  };

  const conversationField = (isReply: boolean) => <>
    <label className="field">
      {t('相手のメッセージや相談したいこと')}
      <textarea ref={isReply ? replyInput : searchInput} className="textarea consult-text" rows={4} value={conversation} maxLength={4000} disabled={busy}
        placeholder={t('例：休みの日は、ひとりでどんなことをしますか？')}
        onChange={(event) => changeConversation(event.target.value)}
        onKeyDown={(event) => {
          if (!isReply || !canGenerate || event.repeat || event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void generate(provider === 'device');
        }} />
    </label>
    {voiceInput && !busy && <EntryVoiceInput insertLabel={t('相談の入力欄に追加')} onInsert={(transcript) =>
      changeConversation([conversation, transcript].filter(Boolean).join('\n').slice(0, 4000))} />}
    <div className="consult-actions">
      <button className="link small-link" type="button" disabled={busy} onClick={() => void pasteConversation(isReply ? replyInput.current : searchInput.current)}>{t('コピーした文章を貼り付け')}</button>
      {isReply && canGenerate && <span className="muted small consult-keyboard-hint">{t('⌘ / Ctrl + Enterで返信案を作る')}</span>}
    </div>
  </>;

  const readTopicImage = async (file: File) => {
    setImageResult(undefined);
    setImageError('');
    setImagePolishStatus('');
    setImageBusy('read');
    try {
      if (!file.type.startsWith('image/')) throw new Error(t('画像を読み込めませんでした'));
      const text = (provider === 'api' ? (await transcribeImage(aiCredentials(ai), file)).text
        : await (await import('../core/localOcr')).readImageOnDevice(file)).trim();
      if (!text) throw new Error(t('文字が見つかりませんでした'));
      setImageResult({ file, original: text, text });
    } catch (err) {
      setImageError(provider === 'api' ? aiErrorMessage(err) : (err as Error).message === t('文字が見つかりませんでした')
        ? t('文字が見つかりませんでした') : t('端末内で画像の文字を読み取れませんでした。画像や通信を確認してください。'));
    } finally { setImageBusy(undefined); }
  };

  const polishTopicImage = async () => {
    if (!imageResult?.text.trim() || imageBusy) return;
    setImageError('');
    setImagePolishStatus('');
    setImageBusy('polish');
    try {
      const { polishTranscript } = await import('../core/voicePolish');
      const text = await polishTranscript(imageResult.text, AbortSignal.timeout(240000), undefined, { source: 'image', provider });
      setImageResult({ ...imageResult, text });
      setImagePolishStatus(t(text === imageResult.text ? '文章に変更はありませんでした。' : '文章を整えました。'));
    } catch {
      setImageError(t('読み取った文字を整えられませんでした。本文はそのまま残しています。'));
    } finally { setImageBusy(undefined); }
  };

  const panels: Record<AiTool, ReactNode> = {
    reply: <div className="form">
      {conversationField(true)}
      <section className="panel form consult-panel">
        <AiProviderPicker safariWarning={t('Safariでは端末内AIによる返信案の作成が不安定です')} provider={provider} choose={choose} disabled={busy} />
        <ChoiceField label={t('返信の目的')} value={purpose} onChange={setPurpose} disabled={busy}
          options={(Object.keys(PURPOSES) as (keyof typeof REPLY_PURPOSES)[]).map((value) => ({ value, label: t(PURPOSES[value]) }))} />
        <ConsultChoices mode={mode} setMode={setMode} count={count} setCount={setCount} disabled={busy} />
        {topic && <div className="consult-actions">
          <p className="muted small">{t('参考にする話題：{name}', { name: entryLabel(topic) })}</p>
          <button className="link small-link" type="button" disabled={busy}
            onClick={() => setConsultation((draft) => ({ ...draft, topicId: null }))}>{t('外す')}</button>
        </div>}
        <label className="field">
          {t('伝えたいこと・返事の雰囲気（任意）')}
          <input type="text" maxLength={500} disabled={busy} value={guidance}
            onChange={(event) => setGuidance(event.target.value)} />
        </label>
        <label className="toggle"><input type="checkbox" checked={situation === 'on'} disabled={busy}
            onChange={(event) => setSituation(event.target.checked ? 'on' : 'off')} />{t('シチュエーションをメモに入れる')}</label>
        <label className="toggle"><input type="checkbox" checked={newTags === 'on'} disabled={busy}
            onChange={(event) => setNewTags(event.target.checked ? 'on' : 'off')} />{t('新規タグの登録を許可する')}</label>
        {styleOpened ? <ReplyStyleScreen onClose={() => setStyleOpened(false)} />
          : <button className="link small-link" type="button" disabled={busy} aria-expanded={false}
            onClick={() => setStyleOpened(true)}>{t('自分の文体')}</button>}
        {provider === 'device' && (deviceReady ? <>
          <DeviceAiInfo engine={engine} />
          <div className="consult-actions"><button type="button" className="btn small primary"
            disabled={busy || !conversation.trim()} onClick={() => generate(true)}>{t('端末内で返信案を作る')}</button></div>
        </> : deviceReady === false ? <DeviceAiUnavailable recheck={recheck} /> : <p className="muted small">{t('読み込み中…')}</p>)}
        {provider === 'api' && (ready ? (
          <>
            <p className="muted small">{t('入力した会話と選んだ話題を選択した提供元に送ります。APIの利用料がかかります。')}</p>
            <div className="consult-actions">
              <button className="btn small primary" type="button" onClick={() => generate(false)}
                disabled={busy || !conversation.trim()}>{t('返信案を作る')}</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small">{t('返信案を作るには、設定でAIをオンにして外部APIのキーを入れてください。')}</p>
            <div className="consult-actions">
              <button className="link small-link" type="button" onClick={() => confirmLeave(() => go('/settings/features/ai'))}>{t('AIの設定を開く')}</button>
            </div>
          </>
        ))}
        {busy && <span className="muted small" role="status">{provider === 'device' && download !== undefined && download < 100
          ? t('端末内モデルを準備中（{n}%）', { n: download }) : t('返信案を作成中…')}</span>}
        {error && <p className="ai-msg error" role="alert">{error}</p>}
        {suggestions.length > 1 && <div className="consult-actions">
          {suggestions.map((draft, i) => <button className={selected?.key === draft.key ? 'btn small primary' : 'btn small'} type="button" key={draft.key} disabled={busy}
            aria-pressed={selected?.key === draft.key} onClick={() => {
              setConsultation((saved) => ({ ...saved, selected: draft, reply: draft.text }));
            }}>{t('返信案 {n}', { n: i + 1 })}</button>)}
        </div>}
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
    </div>,
    search: <div className="form">
      {conversationField(false)}
      <LocalTopicSearch data={data} conversation={conversation} topicId={topicId} pickingDisabled={busy}
        onPick={(id) => {
          setConsultation((draft) => ({ ...draft, topicId: id }));
          if (id) changeTool('reply');
        }} />
    </div>,
    practice: <PracticePanel initialTopicId={topicId ?? undefined} aiProvider={aiProvider} />,
    tags: <BulkTags aiProvider={aiProvider} />,
    ocr: <section className="panel form">
      <ChoiceField label={t('登録先')} value={ocrTarget} onChange={setOcrTarget} disabled={!!imageBusy}
        options={[{ value: 'topic', label: t('話題') }, { value: 'profile', label: t('プロフィール') }]} />
      {ocrTarget === 'topic' && <>
        <AiProviderPicker verifiedInWebKit provider={provider} choose={choose} disabled={!!imageBusy} />
        <button className={imageResult ? "btn small" : "btn small primary"} type="button" disabled={!!imageBusy || provider === 'api' && !ready}
          onClick={() => ocrFile.current?.click()}>{t('画像を選ぶ')}</button>
        <input ref={ocrFile} type="file" accept="image/*" hidden onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void readTopicImage(file);
        }} />
        {provider === 'api' && !ready && <p className="muted small">{t('設定で外部APIのキーを入れてください。')}</p>}
        {imageBusy && <p className="muted small" role="status">{t(imageBusy === 'read' ? '読み取り中…' : basicOcrPolish ? '処理中…' : 'AIで整えています…')}</p>}
        {imageError && <p className="ai-msg error" role="alert">{imageError}</p>}
        {imageResult && <>
          <label className="field">{t('読み取った文字')}
            <textarea className="textarea" rows={6} value={imageResult.text} disabled={!!imageBusy}
              onChange={(event) => { setImageResult({ ...imageResult, text: event.target.value }); setImagePolishStatus(''); }} />
          </label>
          {basicOcrPolish && <p className="muted small">{t('端末内で空白・改行や一部の句読点を整えます。誤変換の補正には外部APIを選べます。')}</p>}
          {provider === 'device' && !basicOcrPolish && (deviceReady === false ? <DeviceAiUnavailable recheck={recheck} /> : <DeviceAiVerificationNote />)}
          {provider === 'api' && <p className="muted small">{t('AIで整えると、読み取った文字を選択した提供元に送ります。')}</p>}
          <div className="consult-actions">
            <button className="btn small" type="button" disabled={!!imageBusy || !imageResult.text.trim() || (!basicOcrPolish && !canGenerate)}
              onClick={() => void polishTopicImage()}>{t(basicOcrPolish ? '文章を整える' : 'AIで整える')}</button>
            {imageResult.text !== imageResult.original && <button className="link small-link" type="button" disabled={!!imageBusy}
              onClick={() => { setImageResult({ ...imageResult, text: imageResult.original }); setImagePolishStatus(''); }}>{t('元の読み取り結果に戻す')}</button>}
          </div>
          {imagePolishStatus && <p className="ai-msg" role="status">{imagePolishStatus}</p>}
          <button className="btn small primary" type="button" disabled={!!imageBusy || !imageResult.text.trim()}
            onClick={() => onOpenEntryOcr(imageResult.text.trim(), ai.ocrAttach ? imageResult.file : undefined)}>{t('話題に入力')}</button>
        </>}
      </>}
      {ocrTarget === 'profile' && data.people.length > 0 && <>
        <ChoiceField label={t('プロフィールを作る相手')} value={ocrPerson} onChange={setOcrPerson}
          options={[{ value: '', label: t('未設定') }, ...data.people.map(({ id, name }) => ({ value: id, label: name }))]} />
        <button className="btn small" type="button" disabled={!ocrPerson} onClick={() => go('/people/' + encodeURIComponent(ocrPerson) + '?ocr=1')}>
          {t('画像からプロフィールを作る')}
        </button>
      </>}
      {ocrTarget === 'profile' && !data.people.length && <button className="link small-link" type="button" onClick={() => go('/people/new')}>{t('人を追加')}</button>}
    </section>,
    voice: voiceTool,
    chat: chatTool,
  };

  return (
    <div className="screen">
      <Header title={t('AI')} />
      <ul className="rows ai-menu" aria-label={t('AIの機能')}>
        {AI_TOOLS.map(({ id, label, detail, icon }) => (
          <li key={id}>
            <button ref={(element) => { if (element) triggers.current[id] = element; }}
              className="ai-menu-item" type="button" aria-expanded={tool === id} aria-controls={panelId + '-' + id}
              onClick={() => changeTool(tool === id ? undefined : id)}>
              <span className="ai-menu-icon"><Icon name={icon} /></span>
              <span className="ai-menu-copy"><strong>{t(label)}</strong><small>{t(detail)}</small></span>
              <span className="ai-menu-chevron" aria-hidden="true">⌄</span>
            </button>
            <div id={panelId + '-' + id} className="ai-menu-panel" hidden={tool !== id}>
              {opened.includes(id) && panels[id]}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
