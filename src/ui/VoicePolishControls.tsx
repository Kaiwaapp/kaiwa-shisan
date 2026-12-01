import { DeviceAiUnavailable, DeviceAiVerificationNote, useAiProvider } from './AiProvider';
import { useEffect, useRef, useState } from 'react';
import { deviceReplyError } from '../core/deviceReplies';
import { polishTranscript, voicePolishPref } from '../core/voicePolish';
import { t } from '../i18n';
import { usePref } from './hooks';
import { voiceStatus } from './voiceMessages';

export function VoicePolishSetting({ disabled }: { disabled: boolean }) {
  const [mode, setMode] = usePref<'manual' | 'auto'>(voicePolishPref, 'manual');
  const { deviceReady, recheck } = useAiProvider();
  return <><label className="toggle">
    <input type="checkbox" checked={mode === 'auto'} disabled={disabled || (deviceReady === false && mode !== 'auto')}
      onChange={(event) => setMode(event.target.checked ? 'auto' : 'manual')} />
    <span>{t('文字起こしの完了後にAIで自動で整える')}</span>
  </label>{deviceReady === false ? <DeviceAiUnavailable recheck={recheck} /> : <DeviceAiVerificationNote />}</>;
}

export function VoicePolishControls({ original, text, disabled, onChange, onBusy }: {
  original: string;
  text: string;
  disabled: boolean;
  onChange: (text: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { deviceReady, recheck } = useAiProvider();
  const [percent, setPercent] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const run = async () => {
    if (pending.current || deviceReady === false || disabled || !text.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(new DOMException('Voice polishing timed out', 'TimeoutError')), 8 * 60_000);
    setBusy(true);
    onBusy(true);
    setError('');
    setPercent(undefined);
    try {
      const polished = await polishTranscript(text, controller.signal, setPercent);
      controller.signal.throwIfAborted();
      onChange(polished);
    } catch (reason) {
      if (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError') {
        setError(t('文章を整えられなかったため、整える前の文章を表示しています。') + ' ' + deviceReplyError(reason));
      }
    } finally {
      clearTimeout(timer);
      pending.current = null;
      if (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError') {
        setBusy(false);
        onBusy(false);
      }
    }
  };
  return <div className="form">
    <div className="consult-actions">
      <button className="btn small" type="button" disabled={deviceReady === false || disabled || busy || !text.trim()} onClick={() => void run()}>{t('AIで整える')}</button>
      {text !== original && <button className="link small-link" type="button" disabled={disabled || busy}
        onClick={() => onChange(original)}>{t('文字起こしの原文に戻す')}</button>}
    </div>
    {deviceReady === false ? <DeviceAiUnavailable recheck={recheck} /> : <DeviceAiVerificationNote />}
    {busy && <p className="muted small" role="status">{voiceStatus({ phase: 'polishing', percent })}</p>}
    {error && <p className="ai-msg error" role="alert">{error}</p>}
  </div>;
}
