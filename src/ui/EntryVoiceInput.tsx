import { autoPolishVoice, polishTranscript } from '../core/voicePolish';
import { VoicePolishControls, VoicePolishSetting } from './VoicePolishControls';
import { useEffect, useRef, useState } from 'react';
import { transcribeRecording, VoiceError, voiceMaxSeconds, type VoicePhase } from '../core/voiceQueue';
import type { VoiceLanguage } from '../core/voiceTypes';
import { currentLang, t } from '../i18n';
import { ChoiceField } from './ChoiceField';
import { usePref } from './hooks';
import { Icon } from './icons';
import { voiceFailures, voiceStatus } from './voiceMessages';

type RecordingSession = { stream: MediaStream; recorder: MediaRecorder; timer: ReturnType<typeof setTimeout> };

export function EntryVoiceInput({ onInsert, insertLabel = t('本文に追加する') }: { onInsert: (text: string) => void; insertLabel?: string }) {
  const [opened, setOpened] = useState(false);
  const [language, setLanguage] = usePref<VoiceLanguage>('voice:language', currentLang());
  const [waiting, setWaiting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [audio, setAudio] = useState<Blob>();
  const [progress, setProgress] = useState<VoicePhase>();
  const [original, setOriginal] = useState('');
  const [text, setText] = useState('');
  const [polishing, setPolishing] = useState(false);
  const [polishFailed, setPolishFailed] = useState(false);
  const [error, setError] = useState('');
  const session = useRef<RecordingSession | null>(null);
  const request = useRef<AbortController | null>(null);
  const permission = useRef(0);
  const supported = !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  const abandon = () => {
    permission.current += 1;
    request.current?.abort();
    request.current = null;
    const active = session.current;
    session.current = null;
    if (active) {
      clearTimeout(active.timer);
      if (active.recorder.state !== 'inactive') active.recorder.stop();
      active.stream.getTracks().forEach((track) => track.stop());
    }
  };
  useEffect(() => abandon, []);

  const run = async (blob: Blob) => {
    const pending = new AbortController();
    request.current = pending;
    setError('');
    setPolishFailed(false);
    try {
      const result = await transcribeRecording(blob, language, setProgress, pending.signal);
      pending.signal.throwIfAborted();
      setOriginal(result);
      setText(result);
      if (autoPolishVoice()) {
        setProgress({ phase: 'polishing' });
        try {
          const polishSignal = AbortSignal.any([pending.signal, AbortSignal.timeout(8 * 60_000)]);
          const polished = await polishTranscript(result, polishSignal, (percent) => setProgress({ phase: 'polishing', percent }));
          if (!pending.signal.aborted) setText(polished);
        } catch {
          if (!pending.signal.aborted) setPolishFailed(true);
        }
      }
    }
    catch (reason) {
      if (!pending.signal.aborted) setError(t(voiceFailures[reason instanceof VoiceError ? reason.failure : 'recognition']));
    } finally {
      if (request.current === pending) {
        request.current = null;
        setProgress(undefined);
      }
    }
  };

  const start = async () => {
    if (!supported || waiting || recording || request.current) return;
    const check = ++permission.current;
    setWaiting(true);
    setAudio(undefined);
    setOriginal('');
    setText('');
    setPolishFailed(false);
    setPolishing(false);
    setError('');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (check !== permission.current) return;
      const mimeType = ['audio/mp4', 'audio/webm;codecs=opus'].find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      const active = { stream, recorder, timer: setTimeout(() => stop(), voiceMaxSeconds * 1000) };
      session.current = active;
      const cleanup = () => {
        if (session.current !== active) return false;
        session.current = null;
        clearTimeout(active.timer);
        active.stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        return true;
      };
      const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.ondataavailable = ({ data }) => {
        if (session.current === active && data.size) chunks.push(data);
      };
      recorder.onstop = () => {
        if (!cleanup()) return;
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (!blob.size) { setError(t('録音した音声がありません。')); return; }
        setAudio(blob);
        void run(blob);
      };
      recorder.onerror = () => {
        if (cleanup()) setError(t('録音を続けられませんでした。もう一度お試しください。'));
      };
      recorder.start();
      stream = undefined;
      setRecording(true);
    } catch (reason) {
      if (check === permission.current) {
        abandon();
        setWaiting(false);
        setError(t((reason as Error)?.name === 'NotAllowedError'
          ? 'マイクの使用を許可すると録音できます。' : 'マイクを使えませんでした。接続やブラウザの設定を確認してください。'));
      }
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      if (check === permission.current) setWaiting(false);
    }
  };

  const close = () => {
    abandon();
    setWaiting(false);
    setRecording(false);
    setProgress(undefined);
    setOriginal('');
    setText('');
    setPolishFailed(false);
    setPolishing(false);
    setAudio(undefined);
    setError('');
    setOpened(false);
  };

  if (!opened) return <button className="link small-link entry-voice-toggle" type="button" onClick={() => setOpened(true)}>
    <Icon name="microphone" />{t('音声入力')}
  </button>;

  return <section className="panel form entry-voice-panel">
    <div className="entry-voice-heading">
      <h2>{t('音声入力')}</h2>
      <button className="link small-link" type="button" onClick={close}>{t('閉じる')}</button>
    </div>
    {supported ? <>
      <ChoiceField label={t('録音の言語')} value={language} onChange={setLanguage} disabled={recording || !!progress || waiting}
        options={[{ value: 'ja', label: t('日本語') }, { value: 'en', label: t('英語') }, { value: 'auto', label: t('自動判定') }]} />
      {!original && <VoicePolishSetting disabled={recording || !!progress || waiting} />}
      {!original && (
        <button className="btn small primary" type="button" disabled={waiting || !!progress}
          onClick={recording ? () => {
            const active = session.current?.recorder;
            if (active && active.state !== 'inactive') active.stop();
          } : () => void start()}>
          {t(recording ? '録音を止めて文字起こし' : '録音を開始')}
        </button>
      )}
      {recording && <p className="muted small" role="status">{t('録音中…')}</p>}
      {waiting && <p className="muted small" role="status">{t('マイクの許可を待っています…')}</p>}
      {progress && <p className="muted small" role="status">{voiceStatus(progress)}</p>}
      {error && <p className="ai-msg error" role="alert">{error}</p>}
      {audio && error && !progress && <button className="link small-link" type="button" onClick={() => void run(audio)}>{t('この録音をもう一度文字起こし')}</button>}
      {original && <>
        <label className="field">{t('文字起こし結果')}<textarea className="textarea" rows={3} value={text} disabled={polishing || !!progress} onChange={(event) => setText(event.target.value)} /></label>
        <VoicePolishControls original={original} text={text} disabled={!!progress} onBusy={setPolishing}
          onChange={(value) => { setText(value); setPolishFailed(false); }} />
        {polishFailed && <p className="muted small" role="status">{t('自動で整えられなかったため、原文を表示しています。')}</p>}
        <button className="btn small primary" type="button" disabled={polishing || !!progress || !text.trim()}
          onClick={() => { onInsert(text.trim()); close(); }}>{insertLabel}</button>
      </>}
    </> : <p className="muted small">{t('このブラウザではマイク録音を使えません。')}</p>}
  </section>;
}
