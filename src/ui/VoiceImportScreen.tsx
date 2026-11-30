import { useEffect, useState } from 'react';
import { maxVoiceBytes, runVoiceQueue, saveVoiceSchedule, voiceProgress, voiceProgressEvent, voiceSchedule } from '../core/voiceQueue';
import { isVoiceFile, voiceFileAccept } from '../core/voiceFile';
import { repeatingTranscript } from '../core/voiceQuality';
import { newId, today } from '../core/types';
import type { VoiceFailure, VoiceJob, VoiceLanguage, VoiceSchedule } from '../core/voiceTypes';
import { currentLang, t } from '../i18n';
import { ChoiceField } from './ChoiceField';
import { Header } from './components';
import { useVoiceJobs } from './voiceJobs';
import { back, useData, usePref, useStore } from './hooks';
import { toast } from './interact';

const failures: Record<VoiceFailure, string> = {
  audio: 'この録音を読み込めません。M4A・MP3・WAVなどの音声ファイルを選んでください。',
  duration: '10分を超える録音は、短く分けてから追加してください。',
  model: '文字起こしモデルを準備できませんでした。通信やブラウザの空き容量を確認してください。',
  recognition: '文字起こしに失敗しました。短く分けるか、もう一度お試しください。',
  empty: '音声から文章を見つけられませんでした。',
  save: '話題に保存できませんでした。内容を確認して保存してください。',
  quality: '言語が合わないか、同じ文の繰り返しが多いため文字起こしを止めました。録音の言語を確認して再試行してください。',
};

export default function VoiceImportScreen({ embedded = false }: { embedded?: boolean }) {
  const store = useStore();
  const { people } = useData();
  const { jobs, error: loadError } = useVoiceJobs();
  const [language, setLanguage] = usePref<VoiceLanguage>('voice:language', currentLang());
  const [config, setConfig] = useState(voiceSchedule);
  const [progress, setProgress] = useState(voiceProgress);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const update = () => setProgress(voiceProgress());
    addEventListener(voiceProgressEvent, update);
    return () => removeEventListener(voiceProgressEvent, update);
  }, []);

  const settings = (next: VoiceSchedule) => {
    try {
      saveVoiceSchedule(next);
      setConfig(next);
      setError('');
    } catch { setError(t('設定を保存できませんでした。')); }
  };
  const add = async (files: File[]) => {
    if (!files.length || adding) return;
    setAdding(true);
    setError('');
    try {
      const now = Date.now();
      const accepted: File[] = [];
      const issues = new Set<string>();
      for (const file of files) {
        if (!file.size || file.size > maxVoiceBytes) {
          issues.add(t('空のファイルや40MBを超える録音は追加できません。'));
        } else if (!await isVoiceFile(file)) {
          issues.add(t('音声ファイルを選んでください。動画や文書は取り込めません。'));
        } else {
          accepted.push(file);
        }
      }
      if (accepted.length) await store.addVoiceJobs(accepted.map((file) => ({
        id: newId(), title: file.name.replace(/\.[^.]+$/, ''), talkedOn: today(new Date(file.lastModified || now)),
        addedAt: now, audio: file, language,
      })));
      if (issues.size) setError([...issues].join(' '));
    } catch { setError(t('録音を追加できませんでした。空き容量を確認してください。')); }
    finally { setAdding(false); }
  };
  const process = async (retryId?: string) => {
    if (starting || progress) return;
    setStarting(true);
    setError('');
    try {
      if (!await runVoiceQueue(store, false, retryId, language)) {
        setError(t('処理できる録音がありません。別のタブで処理中の場合は、終了してからお試しください。'));
      }
    } catch { setError(t('録音を処理できませんでした。もう一度お試しください。')); }
    finally { setStarting(false); }
  };
  const ready = jobs.filter(({ audio, failure }) => audio && !failure).length;


  return (
    <div className={embedded ? 'ai-tool' : 'screen'}>
      {!embedded && <Header title={t('録音の文字起こし')} left={<button className="link" onClick={() => back('/import')}>{t('‹ 戻る')}</button>} />}
      <div className="form">
        <section className="panel form">
          <h2>{t('録音を追加')}</h2>
          <label className="field">
            {t('音声ファイルを選ぶ')}
            <input type="file" className="voice-file" accept={voiceFileAccept} multiple disabled={adding}
              onChange={(event) => { void add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
          </label>
          <p className="muted small">{t('ボイスメモは「共有」から「ファイルに保存」して、ここで選びます。1件10分・40MBまでです。')}</p>
          {error && <p className="ai-msg error" role="alert">{error}</p>}
          <p className="muted small">{t('初回は文字起こしモデルを約80MBダウンロードします。音声は端末内で処理します。')}</p>
        </section>
        <section className="panel form">
          <h2>{t('読み込んだ録音')}</h2>
          <ChoiceField label={t('録音の言語')} value={language} onChange={setLanguage} disabled={starting || !!progress}
            options={[{ value: 'ja', label: t('日本語') }, { value: 'en', label: t('英語') }, { value: 'auto', label: t('自動判定') }]} />
          <button className="btn small primary" type="button" disabled={adding || starting || !!progress || !ready} onClick={() => void process()}>
            {t('今すぐ文字起こし')}
          </button>
          {loadError && <p className="ai-msg error" role="alert">{t('録音の一覧を読み込めませんでした。もう一度開いてください。')}</p>}
          {!loadError && !jobs.length && <p className="muted small">{t('録音はまだありません。')}</p>}
          {jobs.map((job) => <VoiceItem key={job.id} job={job} people={people}
            progress={progress?.id === job.id ? progress : null} busy={starting || !!progress} onRetry={() => void process(job.id)} />)}
        </section>
        <section className="panel form">
          <h2>{t('定期実行')}</h2>
          <label className="toggle"><input type="checkbox" checked={config.enabled} onChange={(event) => settings({ ...config, enabled: event.target.checked })} />{t('毎日、待機中の録音を文字起こしする')}</label>
          {config.enabled && <>
            <label className="field">
              {t('実行時刻')}
              <input className="voice-time" type="time" value={config.time} onChange={(event) => {
                if (event.target.value) settings({ ...config, time: event.target.value });
              }} />
            </label>
            <label className="toggle"><input type="checkbox" checked={config.autoSave} onChange={(event) => settings({ ...config, autoSave: event.target.checked })} />{t('定期実行で文字起こしした結果を話題に自動保存する')}</label>
            <p className="muted small">{t('アプリを表示中に実行します。時刻に閉じていた場合は、次に開いたときに待機中の録音を処理します。')}</p>
          </>}
        </section>
      </div>
    </div>
  );
}

function VoiceItem({ job, people, progress, busy, onRetry }: {
  job: VoiceJob;
  people: { id: string; name: string }[];
  progress: ReturnType<typeof voiceProgress>;
  onRetry: () => void;
  busy: boolean;
}) {
  const store = useStore();
  const [title, setTitle] = useState(job.title);
  const [day, setDay] = useState(job.talkedOn);
  const [personId, setPersonId] = useState(job.personId ?? '');
  const [edited, setEdited] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const text = edited ?? job.transcript ?? '';
  const phase = progress?.phase;
  const suspect = !!text && repeatingTranscript(text);
  const act = async (action: () => Promise<unknown>) => {
    setSaving(true);
    setError('');
    try { await action(); }
    catch { setError(t('変更を保存できませんでした。もう一度お試しください。')); }
    finally { setSaving(false); }
  };

  return <article className="form voice-item">
    <h3>{job.title || t('録音')}</h3>
    {phase && <p className="muted small" role="status">{phase === 'model' && progress?.percent !== undefined
      ? t('文字起こしモデルを取得中（{n}%）', { n: progress.percent })
      : t(phase === 'model' ? '文字起こしモデルを準備中…' : phase === 'decoding' ? '音声を読み込み中…' : '文字起こし中…')}</p>}
    {!phase && job.failure && <p className="ai-msg error" role="alert">{t(failures[job.failure])}</p>}
    {!phase && !job.failure && job.audio && <p className="muted small">{t('待機中')}</p>}
    {job.transcript && <>
      <label className="field">{t('タイトル')}<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="field">{t('本文')}<textarea className="textarea" rows={5} value={text} onChange={(event) => setEdited(event.target.value)} /></label>
      <label className="field">{t('最初に話した日')}<input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
      {people.length > 0 && <ChoiceField label={t('話した相手')} value={personId} onChange={setPersonId}
        options={[{ value: '', label: t('未設定') }, ...people.map(({ id, name }) => ({ value: id, label: name }))]} />}
      {suspect && <p className="ai-msg error" role="alert">{t('同じ文が繰り返されています。本文を直すか、元の録音を追加し直してください。')}</p>}
      <button className="btn small primary" type="button" disabled={saving || busy || !text.trim() || !day || suspect}
        onClick={() => void act(async () => {
          if (!await store.saveVoiceDraft({ ...job, title, transcript: text, talkedOn: day, personId })) throw new Error('Voice draft missing');
          toast(t('保存しました'));
        })}>{t('話題として保存')}</button>
    </>}
    {error && <p className="ai-msg error" role="alert">{error}</p>}
    <div className="voice-item-actions">
      {job.audio && job.failure && <button className="link small-link" type="button" disabled={busy || saving}
        onClick={onRetry}>{t('この録音をもう一度文字起こし')}</button>}
      <button className="link small-link danger" type="button" disabled={busy || saving}
        onClick={() => { if (confirm(t('この録音の読み込みを取り消しますか？'))) void act(() => store.deleteVoiceJob(job.id)); }}>{t('取り込みを取り消す')}</button>
    </div>
  </article>;
}
