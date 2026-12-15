import { LineImportHelp } from './LineImportHelp';
// 他のアプリから取り込む画面(試作)。App.tsx から遅延読み込みされるので、普段の起動には影響しない。
import { DEFAULT_TOPIC_SEARCH_FIT, topicSearchFit } from '../core/localTopicSearch';
import { CHAT_AI_LABEL } from './aiTools';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  aiToDrafts, guessSelf, guessSplit, keepKnownReplyTags, lineToDrafts, parseAiExport, parseLine, parseReplyDrafts, textToDrafts,
  type AiConversation, type ImportDraft, type LineChat, type TextSplit,
} from '../core/importers';
import { isZip, readZipText } from '../core/unzip';
import { aiCredentials, demoSuggest, isDemo, suggestReady, suggestTags, aiErrorMessage } from '../core/ai';
import { foldersOf, type ImportResult } from '../core/store';
import { normalize } from '../core/search';
import { today, type AppData } from '../core/types';
import { back, formatDate, go, useData, usePref, useStore } from './hooks';
import { TopicFitSlider } from './TopicFitSlider';
import { ChoiceField } from './ChoiceField';
import { Header, LoadMore, useIncremental } from './components';
import { folderChoices, folderHref } from './folders';
import { copyText } from './interact';
import { downloadFile, exportBackup } from './backupUi';
import { useAiSettings } from './AiTools';
import { makeReplyPrompt, SAVED_TOPICS_FILENAME } from './replyPrompt';
import { useFeatures } from './features';
import { addDict, t } from '../i18n';
import enImport from '../i18n/en-import';
import './import.css';

type Source = 'reply' | 'text' | 'line' | 'chatgpt' | 'claude';
const AI_NAME: Record<'chatgpt' | 'claude', string> = { chatgpt: 'ChatGPT', claude: 'Claude' };
const isAi = (s: Source): s is 'chatgpt' | 'claude' => s === 'chatgpt' || s === 'claude';
/** AIの返事は長いので、既定では先頭だけ残す */
const REPLY_MAX = 200;
type Step = 'source' | 'input' | 'preview' | 'done';

const AI_MAX = 30;
const splitNames = (text: string) => text.split(/[,、，]/).map((name) => name.trim()).filter(Boolean);

addDict('en', enImport);

function useImportToggle(key: string, initial = false) {
  const [value, setValue] = usePref<'on' | 'off'>(`import:${key}`, initial ? 'on' : 'off');
  return [value === 'on', (on: boolean) => setValue(on ? 'on' : 'off')] as const;
}

function savedTopicsForPrompt(data: AppData, onlyMyTopics: boolean, includeThread: boolean) {
  const people = new Map(data.people.map(({ id, name }) => [id, name]));
  const groups = new Map(data.groups.map(({ id, name }) => [id, name]));
  const tags = new Map(data.topics.map(({ id, name }) => [id, name]));
  const names = (ids: string[], lookup: ReadonlyMap<string, string>) =>
    ids.map((id) => lookup.get(id)).filter((name): name is string => name !== undefined);
  const entries = onlyMyTopics ? data.entries.filter((entry) => entry.speaker?.kind === 'self') : data.entries;
  return entries.map((entry) => ({
    ...(includeThread ? { entryId: entry.id } : {}),
    title: entry.title ?? '',
    text: entry.text,
    ...(entry.memo ? { memo: entry.memo } : {}),
    talkedOn: entry.talkedOn,
    speaker: entry.speaker?.kind === 'self' ? t('自分') : entry.speaker ? people.get(entry.speaker.id) : undefined,
    people: names(entry.personIds, people),
    groups: names(entry.groupIds ?? [], groups),
    tags: names(entry.topics.map(({ topicId }) => topicId), tags),
  }));
}

export default function ImportScreen({ directReply, linkedReply, onOpenReply, embedded = false, preparedTopics = false }: {
  directReply?: boolean;
  preparedTopics?: boolean;
  embedded?: boolean;
  linkedReply?: string | null;
  onOpenReply: (draft: ImportDraft) => void;
}) {
  const data = useData();
  const { topics, entries } = data;
  const promptId = useId();
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptSettings, setPromptSettings] = usePref<'open' | 'closed'>('import:reply:prompt-settings', 'closed');
  const [includeKnownTags, setIncludeKnownTags] = useImportToggle('reply:known-tags');
  const [includeReadings, setIncludeReadings] = useImportToggle('reply:readings');
  const [includeSituation, setIncludeSituation] = useImportToggle('reply:situation');
  const [allowNewTags, setAllowNewTags] = useImportToggle('reply:new-tags', true);
  const [includeSavedTopics, setIncludeSavedTopics] = useImportToggle('reply:saved-topics');
  const [followUp, setFollowUp] = useImportToggle('reply:follow-up', true);
  const [saveReply, setSaveReply] = useImportToggle('reply:save', true);
  const [includeThread, setIncludeThread] = useImportToggle('reply:thread');
  const [copyLink, setCopyLink] = useImportToggle('reply:copy-link', true);
  const [onlyMyTopics, setOnlyMyTopics] = useImportToggle('reply:only-my-topics');
  const [searchFit, setSearchFit] = usePref('import:reply:search-fit', String(DEFAULT_TOPIC_SEARCH_FIT));
  const [historyMethod, setHistoryMethod] = usePref<'prompt' | 'file'>('import:reply:history-method', 'prompt');
  const [step, setStep] = useState<Step>(() => {
    if (!directReply) return 'source';
    return linkedReply && parseReplyDrafts(linkedReply).length ? 'preview' : 'input';
  });
  const [source, setSource] = useState<Source>(directReply ? 'reply' : 'text');
  const [raw, setRaw] = useState(linkedReply ?? '');
  const [fileName, setFileName] = useState('');
  const [err, setErr] = useState(() => linkedReply != null && step === 'input'
    ? t('リンクから返信案を読み込めませんでした。AIが返したJSONを貼り付けてください。')
    : '');
  const [convs, setConvs] = useState<AiConversation[] | null>(null);
  const [result, setResult] = useState<{ r: ImportResult; folderId: string | null; n: number } | null>(null);

  useEffect(() => {
    if (linkedReply != null && location.hash.startsWith('#/import/reply?')) {
      // リンクの内容は画面の状態に移し、アドレス欄からは取り除く。
      history.replaceState(history.state, '', '#/import/reply');
    }
  }, [linkedReply]);

  const pick = (s: Source) => { setSource(s); setRaw(''); setConvs(null); setFileName(''); setErr(''); setStep('input'); };

  const replyDrafts = useMemo(() => source === 'reply' ? parseReplyDrafts(raw, preparedTopics) : [], [source, raw, preparedTopics]);
  const openReply = (editor: boolean) => {
    if (!replyDrafts.length) {
      setErr(t(preparedTopics ? '話題を読み取れませんでした。AIが返した話題のJSONだけを貼り付けてください。' : '返信案を読み取れませんでした。AIが返したJSONをコピーしてください。'));
      return;
    }
    if (editor && replyDrafts.length === 1) {
      const [draft] = replyDrafts;
      const knownTags = new Set(topics.map(({ name }) => normalize(name)));
      onOpenReply(allowNewTags ? draft : keepKnownReplyTags(draft, knownTags));
    } else setStep('preview');
  };

  const onBack = () => {
    if (directReply && step !== 'preview') back(preparedTopics ? '/settings/ai-preparation' : '/ai/chat');
    else if (step === 'input') setStep('source');
    else if (step === 'preview') setStep('input');
    else back('/settings');
  };

  const replyInput = step === 'input' && source === 'reply' && !preparedTopics;
  const searchTopics = useMemo(() => replyInput && includeSavedTopics
    ? savedTopicsForPrompt(data, onlyMyTopics, saveReply && includeThread) : [], [replyInput, includeSavedTopics, onlyMyTopics, saveReply, includeThread, data]);
  const savedTopics = useMemo(() => searchTopics.length ? JSON.stringify(searchTopics) : '', [searchTopics]);
  const replyPrompt = replyInput
    ? makeReplyPrompt(new URL(import.meta.env.BASE_URL, location.origin).href, topics, savedTopics, {
      consult: true, search: includeSavedTopics, searchFit: topicSearchFit(searchFit), followUp, save: saveReply, copyLink,
      includeKnownTags, includeReadings, includeSituation, includeThread, allowNewTags, attachHistory: historyMethod === 'file',
    })
    : '';
  const title = step === 'source' || step === 'done' ? t('取り込み') : source === 'reply' ? t(preparedTopics ? '話題の取り込み' : CHAT_AI_LABEL) : source === 'line' ? 'LINE' : isAi(source) ? AI_NAME[source] : t('メモ・テキスト');

  return (
    <div className={embedded ? 'ai-tool import' : 'screen import'}>
      {embedded ? step === 'preview' && <div className="ai-tool-heading">
        <button className="link small-link" type="button" onClick={onBack}>{t('入力に戻る')}</button>
      </div> : <Header title={title} left={<button className="link" onClick={onBack}>‹ {!directReply && (step === 'source' || step === 'done') ? t('設定') : t('戻る')}</button>} />}
      {step === 'source' && <SourceStep onPick={pick} />}
      {step === 'input' && isAi(source) && (
        <AiInputStep
          service={source}
          fileName={fileName}
          count={convs?.length ?? null}
          onLoaded={(c, name) => { setConvs(c); setFileName(name); }}
          onNext={() => setStep('preview')}
        />
      )}
      {step === 'input' && preparedTopics && (
        <div className="form">
          <label className="field">
            {t('AIが返した話題のJSONを貼り付け')}
            <textarea className="textarea" value={raw} onChange={(e) => { setRaw(e.target.value); setErr(''); }} />
          </label>
          {err && <p className="ai-msg error" role="alert">{err}</p>}
          <button className="btn primary block" type="button" disabled={!raw.trim()} onClick={() => openReply(false)}>{t('読み込んで確認する')}</button>
        </div>
      )}
      {replyInput && (
        <div className="form">
          <div className="reply-flow">
            <p>{t('ChatGPTなどに、保存済みの話題を探してもらう依頼文を作れます。返信を相談し、返ってきた返信案も取り込めます。')}</p>
            <button type="button" className="link small-link" onClick={() => go('/settings/examples')}>{t('活用例を見る')}</button>
          </div>
          <section className="reply-prompt-settings">
            <div className="reply-prompt-header">
              <button className="link reply-prompt-toggle" type="button" aria-expanded={promptSettings === 'open'}
                aria-controls={promptId + '-settings'} onClick={() => setPromptSettings(promptSettings === 'open' ? 'closed' : 'open')}>
                <span aria-hidden="true">▸</span>
                {t('依頼用プロンプト作成')}
              </button>
              <button className="btn small copy-line" type="button" disabled={!replyPrompt} onClick={(e) => copyText(replyPrompt, e.currentTarget)}>
                <span aria-hidden="true">⧉</span>
                {t('依頼文をコピー')}
              </button>
            </div>
            <div id={promptId + '-settings'} className="reply-prompt-options" hidden={promptSettings !== 'open'}>
              <label className="toggle">
                <input type="checkbox" checked={includeSavedTopics} onChange={(e) => setIncludeSavedTopics(e.target.checked)} />
                <span id={promptId + '-search'}>{t('保存済みの話題を探す（{n}件）', { n: entries.length })}</span>
              </label>
              {includeSavedTopics && entries.length > 0 && (
                <div className="sub-toggles" role="group" aria-labelledby={promptId + '-search'}>
                  <label className="toggle">
                    <input type="checkbox" checked={onlyMyTopics} onChange={(e) => setOnlyMyTopics(e.target.checked)} />
                    <span>{t('自分が話した話題だけを探す')}</span>
                  </label>
                  <TopicFitSlider value={searchFit} onChange={setSearchFit} />
                  <p className="muted small">{t('渡す話題：{n}件', { n: searchTopics.length })}</p>
                  {onlyMyTopics && !searchTopics.length && <p className="muted small">{t('「話した人」が「自分」の話題はまだありません。')}</p>}
                  {savedTopics && (
                    <ChoiceField label={t('話題の渡し方')} value={historyMethod} onChange={setHistoryMethod} options={[
                      { value: 'prompt', label: t('依頼文に含める') },
                      { value: 'file', label: t('ファイルを添付する') },
                    ]} />
                  )}
                  {savedTopics && (historyMethod === 'file' ? (
                    <>
                      <button className="btn small reply-history-download" type="button"
                        onClick={() => downloadFile(new File([savedTopics], SAVED_TOPICS_FILENAME, { type: 'application/json' }))}>
                        {t('話題をファイルに書き出す')}
                      </button>
                      <p className="muted small">{t('本文・メモ・相手などを含むファイルを、コピーした依頼文と一緒にチャットAIに送ります。')}</p>
                    </>
                  ) : (
                    <p className="muted small">{t('本文・メモ・相手などが依頼文に含まれます。送る内容は「依頼文を見る」から確認できます。')}</p>
                  ))}
                </div>
              )}
              {includeSavedTopics && !entries.length && <p className="muted small">{t('検索できる保存済みの話題はまだありません。')}</p>}
              <label className="toggle">
                <input type="checkbox" checked={followUp} onChange={(e) => setFollowUp(e.target.checked)} />
                <span>{t('候補がなければ追加で相談する')}</span>
              </label>
              <label className="toggle">
                <input type="checkbox" checked={saveReply} onChange={(e) => setSaveReply(e.target.checked)} />
                <span>{t('採用した返信の保存用リンクを作る')}</span>
              </label>
              {saveReply && (
                <div className="sub-toggles" role="group" aria-labelledby={promptId + '-save-options'}>
                  <h3 className="reply-save-options-title" id={promptId + '-save-options'}>{t('保存時の設定')}</h3>
                  <label className="toggle">
                    <input type="checkbox" checked={copyLink} onChange={(e) => setCopyLink(e.target.checked)} />
                    <span>{t('コピー用のリンクも出してもらう')}</span>
                  </label>
                  {topics.length > 0 && (
                    <label className="toggle">
                      <input type="checkbox" checked={includeKnownTags} onChange={(e) => setIncludeKnownTags(e.target.checked)} />
                      <span>{t('既存のタグ名を依頼文に含める')}</span>
                    </label>
                  )}
                  <label className="toggle">
                    <input type="checkbox" checked={includeReadings} onChange={(e) => setIncludeReadings(e.target.checked)} />
                    <span>{t('相手とタグの読み仮名も依頼する')}</span>
                  </label>
                  <label className="toggle">
                    <input type="checkbox" checked={includeSituation} onChange={(e) => setIncludeSituation(e.target.checked)} />
                    <span>{t('シチュエーションをメモに入れる')}</span>
                  </label>
                  <label className="toggle">
                    <input type="checkbox" checked={includeThread} onChange={(e) => setIncludeThread(e.target.checked)} />
                    <span>{t('話題の前後のつながりも保存する')}</span>
                  </label>
                  <label className="toggle">
                    <input type="checkbox" checked={allowNewTags} onChange={(e) => setAllowNewTags(e.target.checked)} />
                    <span>{t('新規タグの登録を許可する')}</span>
                  </label>
                </div>
              )}
              {!replyPrompt && <p className="muted small">{t('依頼する工程を1つ以上選んでください。')}</p>}
              <div className="reply-prompt">
                <button className="link small-link reply-prompt-preview" type="button" disabled={!replyPrompt} aria-expanded={promptOpen} aria-controls={promptId}
                  onClick={() => setPromptOpen(!promptOpen)}>
                  {promptOpen ? t('依頼文を閉じる') : t('依頼文を見る')}
                </button>
                <pre id={promptId} className="reply-prompt-text" tabIndex={0} hidden={!promptOpen || !replyPrompt} aria-label={t('コピーする依頼文')}>{replyPrompt}</pre>
              </div>
            </div>
          </section>
          <label className="field">
            {t('返信案のJSONを貼り付け')}
            <textarea className="textarea" value={raw} onChange={(e) => { setRaw(e.target.value); setErr(''); }} />
          </label>
          {err && <p className="ai-msg error" role="alert">{err}</p>}
          {replyDrafts.length <= 1 && <button className="btn primary block" disabled={!raw.trim()} onClick={() => openReply(true)}>{t('記録画面に入力')}</button>}
          <button className={`btn block${replyDrafts.length > 1 ? ' primary' : ''}`} disabled={!raw.trim()} onClick={() => openReply(false)}>{t('読み込んで確認する')}</button>
          <details className="howto">
            <summary>{t('返信案を取り込む方法')}</summary>
            <ol className="import-steps">
              <li>{t('必要なら「依頼用プロンプト作成」で設定を変え、「依頼文をコピー」でコピーしてチャットAIに送る')}</li>
              <li>{t('候補があれば返信に活かし、見つからなければ同じAIチャットで相談を続ける')}</li>
              <li>{t('使いたい返信が決まったら、AIが返した「会話のネタ帳で開く」から内容を確認して保存する')}</li>
              <li>{t('リンクが開けない場合は、AIが返したJSONを入力欄に貼り付けて「読み込んで確認する」を押す')}</li>
            </ol>
          </details>
        </div>
      )}
      {step === 'input' && source !== 'reply' && !isAi(source) && (
        <InputStep
          source={source}
          raw={raw}
          fileName={fileName}
          err={err}
          onRaw={(v, name) => { setRaw(v); setFileName(name ?? ''); setErr(''); }}
          onNext={() => {
            if (source === 'line' && parseLine(raw).messages.length === 0) {
              setErr(t('LINEのトーク履歴として読み取れませんでした。「トーク履歴を送信」で保存した.txtを選んでください'));
              return;
            }
            setStep('preview');
          }}
        />
      )}
      {replyInput && (
        <button className="link small-link" type="button" onClick={() => go('/settings/ai-preparation')}>{t('設定や登録内容を外部AIで整理する')}</button>
      )}
      {step === 'preview' && (
        <PreviewStep
          source={source}
          raw={raw}
          allowNewTags={preparedTopics || allowNewTags}
          preparedTopics={preparedTopics}
          convs={convs ?? []}
          fileName={fileName}
          onDone={(r, folderId, n) => { setResult({ r, folderId, n }); setStep('done'); }}
        />
      )}
      {step === 'done' && result && <DoneStep {...result} onAgain={() => { setResult(null); if (directReply) pick('reply'); else setStep('source'); }} />}
    </div>
  );
}

function SourceStep({ onPick }: { onPick: (s: Source) => void }) {
  const { consultTab } = useFeatures();
  return (
    <div className="form">
      <p className="muted small pad">{t('今まで使っていたアプリの内容を、話題としてまとめて取り込めます。取り込む前に内容を確認・修正できます。')}</p>
      <button className="btn block" type="button" onClick={() => consultTab ? go('/ai/chat') : onPick('reply')}>{t(CHAT_AI_LABEL)}</button>
      <div className="form">
        <button className="btn block" type="button" onClick={() => go(consultTab ? '/ai/voice' : '/import/voice')}>{t('録音の文字起こし')}</button>
        <button className="btn block" type="button" onClick={() => go('/import/people')}>{t('LINEなどから相手を取り込む')}</button>
      </div>
      <ul className="rows">
        <li className="row-item" onClick={() => onPick('text')}>
          <span className="name"><span className="src-icon">✎</span>{t('メモ・テキスト')}<span className="src-sub">{t('iPhoneのメモ、メモ帳アプリ、.txt')}</span></span>
          <span />
          <span className="chev">›</span>
        </li>
        <li className="row-item" onClick={() => onPick('line')}>
          <span className="name"><span className="src-icon line">L</span>LINE<span className="src-sub">{t('トーク履歴（.txt）から、相手ごとに')}</span></span>
          <span />
          <span className="chev">›</span>
        </li>
        <li className="row-item" onClick={() => onPick('chatgpt')}>
          <span className="name"><span className="src-icon gpt">◎</span>ChatGPT<span className="src-sub">{t('データのエクスポート（.zip）から、会話ごとに')}</span></span>
          <span />
          <span className="chev">›</span>
        </li>
        <li className="row-item" onClick={() => onPick('claude')}>
          <span className="name"><span className="src-icon claude">✳</span>Claude<span className="src-sub">{t('データのエクスポート（.zip）から、会話ごとに')}</span></span>
          <span />
          <span className="chev">›</span>
        </li>
      </ul>
      <button className="link small-link" type="button" onClick={() => go('/settings/ai-preparation')}>{t('設定や登録内容を外部AIで整理する')}</button>
      <p className="muted small pad">{t('バックアップ（会話のネタ帳の.json）の読み込みは、設定の「バックアップから読み込む」からできます。')}</p>
    </div>
  );
}

function InputStep({ source, raw, fileName, err, onRaw, onNext }: {
  source: Source; raw: string; fileName: string; err: string;
  onRaw: (v: string, name?: string) => void; onNext: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    onRaw(await f.text(), f.name);
    if (fileRef.current) fileRef.current.value = '';
  };
  return (
    <div className="form">
      {source === 'line' && <>
        <p className="muted small">{t('LINEで書き出した .txt ファイルから、会話を日ごとに話題として取り込めます。トーク1件につきファイル1つを選びます。')}</p>
        <LineImportHelp />
      </>}
      <button className="btn block" onClick={() => fileRef.current?.click()}>{t('ファイルを選ぶ（.txt）')}</button>
      <input ref={fileRef} type="file" accept=".txt,text/plain" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {fileName && <p className="muted small pad">{t('選んだファイル: {f}', { f: fileName })}</p>}

      <section className="field">
        <label>{source === 'line' ? t('またはトーク履歴を貼り付け') : t('または貼り付け')}</label>
        <textarea
          className="textarea"
          value={raw}
          onChange={(e) => onRaw(e.target.value)}
          placeholder={source === 'line' ? '[LINE] ○○とのトーク履歴\n2026/11/18(水)\n20:01\t○○\t週末なにしてた？' : t('1件目のメモ\n\n2件目のメモ（空行か === で区切る）')}
        />
      </section>
      {err && <p className="ai-msg error">{err}</p>}
      <button className="btn primary block" disabled={!raw.trim()} onClick={onNext}>{t('読み込んで確認する')}</button>
      {source !== 'line' && (
        <details className="howto">
          <summary>{t('iPhoneのメモをまとめて書き出す方法')}</summary>
          <ol className="import-steps">
            <li>{t('「ショートカット」アプリで新規ショートカットを作る')}</li>
            <li>{t('「メモを検索」を追加（フォルダで絞り込みも可）')}</li>
            <li>{t('「テキストを結合」を追加し、区切りを「カスタム」で === にする')}</li>
            <li>{t('「クリップボードにコピー」を追加して実行する')}</li>
            <li>{t('入力欄に貼り付ける（=== で1件ずつに分かれます）')}</li>
          </ol>
          <p className="muted small">{t('数件だけなら、メモを開いて全文をコピーし、そのまま貼り付けても大丈夫です。')}</p>
        </details>
      )}
    </div>
  );
}

function AiInputStep({ service, fileName, count, onLoaded, onNext }: {
  service: 'chatgpt' | 'claude'; fileName: string; count: number | null;
  onLoaded: (c: AiConversation[], name: string) => void; onNext: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [other, setOther] = useState(false);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr('');
    try {
      const buf = await f.arrayBuffer();
      let json: string | null;
      if (isZip(new Uint8Array(buf, 0, Math.min(8, buf.byteLength)))) {
        json = await readZipText(buf, 'conversations.json');
        if (json === null) throw new Error('zipの中に conversations.json が見つかりませんでした');
      } else json = new TextDecoder().decode(buf);
      const r = parseAiExport(json);
      setOther(r.service !== service);
      onLoaded(r.conversations, f.name);
    } catch (e) {
      setErr(t((e as Error).message));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  return (
    <div className="form">
      <p className="muted small pad">{t('解凍した中の conversations.json を選んでも大丈夫です。ファイルはこの端末の中だけで読み、どこにも送りません。')}</p>
      <button className="btn block" disabled={busy} onClick={() => fileRef.current?.click()}>
        {busy ? t('読み込み中…') : t('ファイルを選ぶ（.zip / .json）')}
      </button>
      <input ref={fileRef} type="file" accept=".zip,.json,application/zip,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {fileName && count !== null && <p className="muted small pad">{t('選んだファイル: {f}', { f: fileName })} · {t('会話{n}件', { n: count })}</p>}
      {other && <p className="ai-msg">{t('{s}のデータのようです。このまま取り込めます。', { s: AI_NAME[service === 'chatgpt' ? 'claude' : 'chatgpt'] })}</p>}
      {err && <p className="ai-msg error">{err}</p>}
      <button className="btn primary block" disabled={!count} onClick={onNext}>{t('読み込んで確認する')}</button>
      {service === 'chatgpt' ? (
        <details className="howto">
          <summary>{t('ChatGPTのデータを書き出す方法')}</summary>
          <ol className="import-steps">
            <li>{t('ChatGPTの「設定」→「データコントロール」→「データをエクスポートする」')}</li>
            <li>{t('届いたメールのリンクから.zipをダウンロードする')}</li>
            <li>{t('上の「ファイルを選ぶ」から、その.zipをそのまま選ぶ')}</li>
          </ol>
        </details>
      ) : (
        <details className="howto">
          <summary>{t('Claudeのデータを書き出す方法')}</summary>
          <ol className="import-steps">
            <li>{t('claude.aiの「設定」→「プライバシー」→「データをエクスポート」')}</li>
            <li>{t('届いたメールのリンクから.zipをダウンロードする')}</li>
            <li>{t('上の「ファイルを選ぶ」から、その.zipをそのまま選ぶ')}</li>
          </ol>
        </details>
      )}
    </div>
  );
}

function NameWithReading({ name, reading }: { name: string; reading?: string }) {
  return reading ? <ruby>{name}<rt>{reading}</rt></ruby> : name;
}

function PreviewStep({ source, raw, convs, fileName, allowNewTags, preparedTopics, onDone }: {
  source: Source; raw: string; convs: AiConversation[]; fileName: string; allowNewTags: boolean; preparedTopics: boolean;
  onDone: (r: ImportResult, folderId: string | null, n: number) => void;
}) {
  const store = useStore();
  const data = useData();
  const [ai] = useAiSettings();
  const { folders } = useFeatures();

  // 読み方の設定
  const chat: LineChat | null = useMemo(() => (source === 'line' ? parseLine(raw) : null), [source, raw]);
  const [self, setSelf] = useState(() => (chat ? guessSelf(chat) : ''));
  const [linePeople, setLinePeople] = useImportToggle('line:people', true);
  const [onlyMine, setOnlyMine] = useImportToggle(`${source}:only-mine`);
  const [splitChoice, setSplit] = usePref<TextSplit | 'auto'>('import:text:split', 'auto');
  const split = splitChoice === 'auto' ? guessSplit(raw) : splitChoice;
  const [peopleText, setPeopleText] = useState('');
  const people = splitNames(peopleText);

  const [shortReply, setShortReply] = useImportToggle(`${source}:short-reply`, true);
  const ai_ = isAi(source);
  const restrictTags = source === 'reply' && !allowNewTags;
  const knownTags = useMemo(() => new Set(data.topics.map(({ name }) => normalize(name))), [data.topics]);
  const base = useMemo(
    () => (source === 'reply' ? parseReplyDrafts(raw, preparedTopics).map((draft) => restrictTags ? keepKnownReplyTags(draft, knownTags) : draft) : ai_
      ? aiToDrafts(convs, { onlyMine, aiName: AI_NAME[source as 'chatgpt' | 'claude'], maxReply: shortReply ? REPLY_MAX : 0 })
      : chat ? lineToDrafts(chat, self, { onlyMine }) : textToDrafts(raw, split, [])),
    [ai_, convs, source, shortReply, chat, self, onlyMine, raw, split, restrictTags, knownTags, preparedTopics],
  );
  // 1件ずつの修正(読み方を変えると作り直す)
  const [edits, setEdits] = useState<Record<string, Partial<ImportDraft>>>({});
  const baseKey = `${self}|${onlyMine}|${split}|${shortReply}`;
  const [editsFor, setEditsFor] = useState(baseKey);
  if (editsFor !== baseKey) { setEditsFor(baseKey); setEdits({}); }
  const drafts = base.map((d) => {
    const e = { ...d, ...edits[d.key] };
    return chat ? { ...e, people: linePeople ? e.people : [] } : ai_ ? e : { ...e, people: [...new Set([...e.people, ...people])] };
  });
  const edit = (key: string, patch: Partial<ImportDraft>) => setEdits((x) => ({ ...x, [key]: { ...x[key], ...patch } }));

  const chosen = drafts.filter((d) => d.include && (source !== 'reply' || d.text.trim()));
  const allPeople = [...new Set(chosen.flatMap((d) => d.people))];
  const known = new Set(data.people.map((p) => normalize(p.name)));
  const dates = chosen.map((d) => d.talkedOn).sort();

  // 取り込み先
  const defaultName = ai_ ? AI_NAME[source as 'chatgpt' | 'claude'] : chat ? `LINE ${chat.title || allPeople[0] || ''}`.trim() : `${t('取り込み')} ${formatDate(today())}`;
  const [folderMode, setFolderMode] = usePref<'new' | 'existing'>(`import:${source}:folder-mode`, source === 'reply' ? 'existing' : 'new');
  const [folderName, setFolderName] = useState(defaultName);
  const [lastFolderId, setFolderId] = usePref<string>(`import:${source}:folder-id`, '');
  const choices = folderChoices(foldersOf(data.folders, 'entry'));
  const folderId = choices.some((choice) => choice.id === lastFolderId) ? lastFolderId : '';

  const [backup, setBackup] = useImportToggle(`${source}:backup`, source !== 'reply');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const [limit, more] = useIncremental(drafts.length);

  const runAi = async () => {
    setAiBusy(true); setMsg('');
    try {
      const knownNames = { people: data.people.map((p) => p.name), topics: data.topics.map((x) => x.name) };
      const targets = chosen.slice(0, AI_MAX);
      for (const d of targets) {
        const s = isDemo(ai) ? await demoSuggest(d.text, knownNames) : await suggestTags(aiCredentials(ai), d.text, knownNames);
        edit(d.key, { topics: s.topics });
      }
      setMsg(chosen.length > AI_MAX
        ? t('最初の{n}件にタグを付けました', { n: AI_MAX })
        : t('{n}件にタグを付けました', { n: targets.length }));
    } catch (e) {
      setMsg(aiErrorMessage(e));
    } finally {
      setAiBusy(false);
    }
  };

  const run = async () => {
    if (!chosen.length) return;
    setBusy(true); setMsg('');
    try {
      if (backup) {
        // iPhoneでは共有シートが開く。押した直後に呼ぶ必要があるので最初にやる
        const r = await exportBackup(data);
        if (r === 'cancelled') {
          setMsg(t('バックアップを保存しなかったので、取り込みをやめました。チェックを外すとバックアップなしで取り込めます'));
          return;
        }
      }
      const folder = folders && folderMode === 'new'
        ? { newName: folderName.trim() || defaultName, parentId: null }
        : { id: folders ? folderId || null : null };
      const latestTags = new Set(store.snapshot.topics.map(({ name }) => normalize(name)));
      const accepted = restrictTags ? chosen.map((draft) => keepKnownReplyTags(draft, latestTags)) : chosen;
      const r = await store.importDrafts(accepted.map((d) => ({ ...d, aiTopics: d.topics.length > 0 })), folder);
      onDone(r, 'newName' in folder ? r.folderIds[0] : folder.id, chosen.length);
    } finally {
      setBusy(false);
    }
  };

  const destination = folders && (
    <section className="panel">
      <h2>{t('取り込み先')}</h2>
      <label className="toggle">
        <input type="radio" name="folder" checked={folderMode === 'new'} onChange={() => setFolderMode('new')} />
        <span>{t('新しいフォルダを作る')}</span>
      </label>
      {folderMode === 'new' && (
        <div className="sub-toggles">
          <section className="field"><input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder={defaultName} /></section>
        </div>
      )}
      <label className="toggle">
        <input type="radio" name="folder" checked={folderMode === 'existing'} onChange={() => setFolderMode('existing')} />
        <span>{t('今あるフォルダに入れる')}</span>
      </label>
      {folderMode === 'existing' && (
        <div className="sub-toggles">
          <ChoiceField label={t('フォルダ')} value={folderId} onChange={setFolderId} options={[
            { value: '', label: t('一番上（フォルダなし）') },
            ...choices.map(({ id, label }) => ({ value: id, label })),
          ]} />
        </div>
      )}
    </section>
  );

  return (
    <div className="form">
      <div className="import-summary">
        <b>{t('{n}件', { n: chosen.length })}</b>
        <span>
          {dates.length > 0 && (dates[0] === dates[dates.length - 1] ? formatDate(dates[0]) : `${formatDate(dates[0])} 〜 ${formatDate(dates[dates.length - 1])}`)}
          {fileName && ` · ${fileName}`}
        </span>
      </div>

      {source !== 'reply' && <section className="panel">
        <h2>{t('読み方')}</h2>
        {ai_ ? (
          <>
            <label className="toggle">
              <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
              <span>{t('自分が話したことだけ残す')}</span>
            </label>
            {!onlyMine && (
              <div className="sub-toggles">
                <label className="toggle">
                  <input type="checkbox" checked={shortReply} onChange={(e) => setShortReply(e.target.checked)} />
                  <span>{t('AIの返事は先頭{n}文字だけ残す', { n: REPLY_MAX })}</span>
                </label>
              </div>
            )}
            <p className="muted small">{t('会話ごとに1件にし、会話のタイトルをそのまま使います。日付は会話を始めた日です。')}</p>
          </>
        ) : chat ? (
          <>
            <ChoiceField label={t('自分の名前（LINEでの表示名）')} value={self} onChange={setSelf}
              options={chat.senders.map((name) => ({ value: name, label: name }))} />
            <label className="toggle">
              <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
              <span>{t('自分が話したことだけ残す')}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={linePeople} onChange={(event) => setLinePeople(event.target.checked)} />
              <span>{t('会話に出てくる相手も登録して話題に付ける')}</span>
            </label>
            <p className="muted small">{t('話した日ごとに1件にします。スタンプ・写真は省きます。下の一覧で、残したい日だけにチェックを付けられます。')}</p>
          </>
        ) : (
          <>
            <ChoiceField<TextSplit> label={t('区切り方')} value={split} onChange={setSplit} options={[
              { value: 'blank', label: t('空行で1件ずつ') },
              { value: 'marker', label: t('=== や --- の行で1件ずつ') },
              { value: 'none', label: t('全部で1件') },
            ]} />
            <section className="field">
              <label>{t('話した相手（全部の話題に付ける・任意）')}</label>
              <input value={peopleText} onChange={(e) => setPeopleText(e.target.value)} placeholder={t('例: さや、もえ')} />
            </section>
            <p className="muted small">{t('先頭の行が日付（2026/11/18 など）なら、その日を「最初に話した日」にします。')}</p>
          </>
        )}
        {allPeople.length > 0 && (
          <div className="chips">
            {allPeople.map((p) => (
              <span key={p} className="chip person small">
                {p}{!known.has(normalize(p)) && <span className="n"> {t('新規')}</span>}
              </span>
            ))}
          </div>
        )}
        {suggestReady(ai) ? (
          <button className="btn small" disabled={aiBusy || !chosen.length} onClick={runAi}>
            {aiBusy ? t('考え中…') : isDemo(ai) ? t('✨ AIでタグを付ける（お試し表示）') : t('✨ AIでタグを付ける')}
          </button>
        ) : (
          <p className="muted small">{t('設定でAI機能をONにすると、タグを自動で付けられます。')}</p>
        )}
      </section>}

      {source !== 'reply' && destination}

      {restrictTags && <p className="muted small">{t('取り込みでは既存のタグだけを使います。新規タグは除外されます。')}</p>}
      {source === 'reply' && (
        <div className="form reply-review">
          {drafts.slice(0, limit).map((d, index) => (
            <section className={drafts.length > 1 ? 'panel form' : 'form'} key={d.key}>
              {drafts.length > 1 && (
                <label className="toggle">
                  <input type="checkbox" checked={d.include} onChange={(e) => edit(d.key, { include: e.target.checked })} />
                  {t(preparedTopics ? '話題{n}を取り込む' : '返信案{n}を取り込む', { n: index + 1 })}
                </label>
              )}
              <label className="field">
                {t('タイトル')}
                <input value={d.title} onChange={(e) => edit(d.key, { title: e.target.value })} placeholder={t('タイトル（なくてもOK）')} />
              </label>
              <label className="field">
                {t('本文')}
                <textarea className="textarea" rows={5} value={d.text} onChange={(e) => edit(d.key, { text: e.target.value })} />
              </label>
              <label className="field">
                {t('メモ')}
                <textarea className="textarea memo-field" rows={3} value={d.memo ?? ''} onChange={(e) => edit(d.key, { memo: e.target.value })} placeholder={t('メモ（シチュエーション）')} />
              </label>
              <div className="field">
                <label>
                  {t('話した相手')}
                  <input defaultValue={d.people.join('、')} onChange={(e) => edit(d.key, { people: splitNames(e.target.value) })} placeholder={t('読点またはカンマ区切り')} />
                </label>
                <div className="chips">
                  {d.people.filter((name) => d.personReadings?.has(normalize(name))).map((name) => (
                    <span key={name} className="chip person small">
                      <NameWithReading name={name} reading={d.personReadings?.get(normalize(name))} />
                    </span>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>
                  {t('タグ')}
                  <input defaultValue={d.topics.join('、')} onChange={(e) => edit(d.key, { topics: splitNames(e.target.value).map((name) => name.replace(/^#/, '').trim()).filter(Boolean) })} placeholder={t('読点またはカンマ区切り')} />
                </label>
                <div className="chips">
                  {d.topics.filter((name) => d.topicReadings?.has(normalize(name))).map((name) => (
                    <span key={name} className="chip topic small">
                      <NameWithReading name={'#' + name} reading={d.topicReadings?.get(normalize(name))} />
                    </span>
                  ))}
                </div>
              </div>
              {(() => {
                const previous = base[index].previous;
                if (!previous) return null;
                const target = 'draftKey' in previous
                  ? chosen.find((item) => item.key === previous.draftKey)
                  : data.entries.find(({ id }) => id === previous.entryId);
                return <label className="toggle">
                  <input type="checkbox" checked={!!target && !!d.previous} disabled={!target} onChange={(e) => edit(d.key, { previous: e.target.checked ? previous : undefined })} />
                  <span>{target ? t('前の話題：{name}', { name: target.title?.trim() || target.text.slice(0, 60) })
                    : t('前の話題が取り込み対象にないため、つながりは保存されません。')}</span>
                </label>;
              })()}
              <label className="field">
                {t('最初に話した日')}
                <input type="date" value={d.talkedOn} onChange={(e) => e.target.value && edit(d.key, { talkedOn: e.target.value })} />
              </label>
            </section>
          ))}
        </div>
      )}
      {source !== 'reply' && <>
        <div className="section-title">{t('取り込む話題（チェックを外すと除外・タイトルは任意）')}</div>
        <ul className="import-list">
          {drafts.slice(0, limit).map((d) => (
            <li key={d.key} className={`import-item ${d.include ? '' : 'off'}`}>
              <label className="import-check">
                <input type="checkbox" checked={d.include} onChange={(e) => edit(d.key, { include: e.target.checked })} />
              </label>
              <div className="import-body">
                <input
                  className="import-title"
                  value={d.title}
                  placeholder={d.text.split('\n')[0].slice(0, 40)}
                  onChange={(e) => edit(d.key, { title: e.target.value })}
                />
                <p className="import-text">{d.text}</p>
                <div className="chips">
                  <input
                    className="import-date"
                    type="date"
                    value={d.talkedOn}
                    onChange={(e) => e.target.value && edit(d.key, { talkedOn: e.target.value })}
                  />
                  {d.people.map((name) => (
                    <span key={name} className="chip person small">
                      <NameWithReading name={name} reading={d.personReadings?.get(normalize(name))} />
                    </span>
                  ))}
                  {d.topics.map((name) => (
                    <span key={name} className="chip topic small">
                      <NameWithReading name={'#' + name} reading={d.topicReadings?.get(normalize(name))} />
                    </span>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </>}
      {limit < drafts.length && <LoadMore onVisible={more} rest={drafts.length - limit} />}

      {source === 'reply' && destination}

      <div className="import-footer">
        <details className="howto">
          <summary>{backup ? t('バックアップ設定（オン）') : t('バックアップ設定')}</summary>
          <label className="toggle">
            <input type="checkbox" checked={backup} onChange={(e) => setBackup(e.target.checked)} />
            <span>{t('取り込む前にバックアップを保存')}</span>
          </label>
        </details>
        {msg && <p className="ai-msg" role="status">{msg}</p>}
        <button className="btn primary block" disabled={busy || !chosen.length} onClick={run}>
          {busy ? t('取り込み中…') : t('{n}件を取り込む', { n: chosen.length })}
        </button>
      </div>
    </div>
  );
}

function DoneStep({ r, folderId, n, onAgain }: { r: ImportResult; folderId: string | null; n: number; onAgain: () => void }) {
  const store = useStore();
  const [undone, setUndone] = useState(false);
  if (undone) {
    return (
      <div className="form">
        <p className="notice">{t('取り込みを取り消しました')}</p>
        <button className="btn block" onClick={onAgain}>{t('ほかのデータを取り込む')}</button>
      </div>
    );
  }
  return (
    <div className="form">
      <p className="notice">{t('{n}件を取り込みました', { n })}</p>
      {r.personIds.length > 0 && <p className="muted small">{t('新しく追加した人: {n}人', { n: r.personIds.length })}</p>}
      <button className="btn primary block" onClick={() => go(folderHref('entry', folderId))}>{t('取り込んだ話題を見る')}</button>
      <button className="btn block" onClick={onAgain}>{t('ほかのデータを取り込む')}</button>
      <button className="btn danger block" onClick={async () => { await store.undoImport(r); setUndone(true); }}>{t('この取り込みを取り消す')}</button>
    </div>
  );
}
