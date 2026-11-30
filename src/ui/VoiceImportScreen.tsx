import { useEffect, useState } from 'react';
import { maxVoiceBytes, runVoiceQueue, saveVoiceSchedule, voiceProgress, voiceProgressEvent, voiceSchedule } from '../core/voiceQueue';
import { newId, today } from '../core/types';
import type { VoiceFailure, VoiceJob, VoiceSchedule } from '../core/voiceTypes';
import { t } from '../i18n';
import { ChoiceField } from './ChoiceField';
import { Header } from './components';
import { useVoiceJobs } from './voiceJobs';
import { back, go, useData, useStore } from './hooks';
import { toast } from './interact';

const failures: Record<VoiceFailure, string> = {
  audio: 'この録音を読み込めません。M4A・MP3・WAVなどの音声ファイルを選んでください。',
  duration: '10分を超える録音は、短く分けてから追加してください。',
  model: '文字起こしモデルを準備できませんでした。通信やブラウザの空き容量を確認してください。',
  recognition: '文字起こしに失敗しました。短く分けるか、もう一度お試しください。',
  empty: '音声から文章を見つけられませんでした。',
  save: '話題に保存できませんでした。内容を確認して保存してください。',
};

export default function VoiceImportScreen({ embedded = false }: { embedded?: boolean }) {
  const store = useStore();
  const { people } = useData();
  const { jobs, error: loadError } = useVoiceJobs();
  const [config, setConfig] = useState(voiceSchedule);
  const [progress, setProgress] = useState(voiceProgress);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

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
      const accepted = files.filter((file) => file.size > 0 && file.size <= maxVoiceBytes);
      await store.addVoiceJobs(accepted.map((file) => ({
        id: newId(), title: file.name.replace(/\.[^.]+$/, ''), talkedOn: today(new Date(file.lastModified || now)),
        addedAt: now, audio: file,
      })));
      if (accepted.length !== files.length) setError(t('空のファイルや40MBを超える録音は追加できません。'));
    } catch { setError(t('録音を追加できませんでした。空き容量を確認してください。')); }
    finally { setAdding(false); }
  };
  const process = () => {
    setError('');
    void runVoiceQueue(store).catch(() => setError(t('録音を処理できませんでした。もう一度お試しください。')));
  };

  return (
    <div className={embedded ? 'ai-tool' : 'screen'}>
      {embedded ? <h2 className="ai-tool-title">{t('録音の文字起こし')}</h2>
        : <Header title={t('録音の文字起こし')} left={<button className="link" onClick={() => back('/import')}>{t('‹ 戻る')}</button>} />}
      <div className="form">
        <section className="panel form">
          <h2>{t('録音を追加')}</h2>
          <label className="field">
            {t('音声ファイルを選ぶ')}
            <input type="file" accept="audio/*,.m4a,.mp3,.wav,.aac,.caf,.ogg,.webm,.mp4" multiple disabled={adding}
              onChange={(event) => { void add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
          </label>
          <p className="muted small">{t('ボイスメモは「共有」から「ファイルに保存」して、ここで選びます。1件10分・40MBまでです。')}</p>
          <p className="muted small">{t('初回はWhisperモデルをダウンロードします。音声と文字起こしはこの端末内で処理します。')}</p>
        </section>
        <section className="panel form">
          <h2>{t('定期実行')}</h2>
          <label className="toggle"><input type="checkbox" checked={config.enabled} onChange={(event) => settings({ ...config, enabled: event.target.checked })} />{t('毎日、待機中の録音を文字起こしする')}</label>
          {config.enabled && <>
            <label className="field">
              {t('実行時刻')}
              <input type="time" value={config.time} onChange={(event) => {
                if (event.target.value) settings({ ...config, time: event.target.value });
              }} />
            </label>
            <label className="toggle"><input type="checkbox" checked={config.autoSave} onChange={(event) => settings({ ...config, autoSave: event.target.checked })} />{t('定期実行で文字起こしした結果を話題に自動保存する')}</label>
            <p className="muted small">{t('アプリを表示中に実行します。時刻に閉じていた場合は、次に開いたときに待機中の録音を処理します。')}</p>
          </>}
        </section>
        <section className="panel form">
          <h2>{t('読み込んだ録音')}</h2>
          <button className="btn small" type="button" disabled={!!progress || !jobs.some(({ audio, failure }) => audio && !failure)} onClick={process}>
            {t('今すぐ文字起こし')}
          </button>
          {loadError && <p className="ai-msg error" role="alert">{t('録音の一覧を読み込めませんでした。もう一度開いてください。')}</p>}
          {error && <p className="ai-msg error" role="alert">{error}</p>}
          {!loadError && !jobs.length && <p className="muted small">{t('録音はまだありません。')}</p>}
          {jobs.map((job) => <VoiceItem key={job.id} job={job} people={people}
            phase={progress?.id === job.id ? progress.phase : undefined} busy={!!progress} />)}
        </section>
        <button className="link small-link" type="button" onClick={() => go('/import/people')}>{t('LINEなどから相手を取り込む')}</button>
      </div>
    </div>
  );
}

function VoiceItem({ job, people, phase, busy }: {
  job: VoiceJob;
  people: { id: string; name: string }[];
  phase?: NonNullable<ReturnType<typeof voiceProgress>>['phase'];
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
  const act = async (action: () => Promise<unknown>) => {
    setSaving(true);
    setError('');
    try { await action(); }
    catch { setError(t('変更を保存できませんでした。もう一度お試しください。')); }
    finally { setSaving(false); }
  };

  return <article className="form voice-item">
    <h3>{job.title || t('録音')}</h3>
    {phase && <p className="muted small" role="status">{t(phase === 'model' ? '文字起こしモデルを準備中…' : phase === 'decoding' ? '音声を読み込み中…' : '文字起こし中…')}</p>}
    {!phase && job.failure && <p className="ai-msg error" role="alert">{t(failures[job.failure])}</p>}
    {!phase && !job.failure && job.audio && <p className="muted small">{t('待機中')}</p>}
    {job.transcript && <>
      <label className="field">{t('タイトル')}<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="field">{t('本文')}<textarea className="textarea" rows={5} value={text} onChange={(event) => setEdited(event.target.value)} /></label>
      <label className="field">{t('最初に話した日')}<input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
      {people.length > 0 && <ChoiceField label={t('話した相手')} value={personId} onChange={setPersonId}
        options={[{ value: '', label: t('未設定') }, ...people.map(({ id, name }) => ({ value: id, label: name }))]} />}
      <button className="btn small primary" type="button" disabled={saving || busy || !text.trim() || !day}
        onClick={() => void act(async () => {
          if (!await store.saveVoiceDraft({ ...job, title, transcript: text, talkedOn: day, personId })) throw new Error('Voice draft missing');
          toast(t('保存しました'));
        })}>{t('話題として保存')}</button>
    </>}
    {error && <p className="ai-msg error" role="alert">{error}</p>}
    <div className="voice-item-actions">
      {job.audio && job.failure && <button className="link small-link" type="button" disabled={busy || saving}
        onClick={() => void act(() => store.updateVoiceJob({ ...job, failure: undefined }))}>{t('待機に戻す')}</button>}
      <button className="link small-link danger" type="button" disabled={busy || saving}
        onClick={() => { if (confirm(t('この録音の読み込みを取り消しますか？'))) void act(() => store.deleteVoiceJob(job.id)); }}>{t('取り込みを取り消す')}</button>
    </div>
  </article>;
}
