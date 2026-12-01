import { appleWebKit } from '../core/appleWebkit';
import { aiErrorMessage } from '../core/ai';
import { useAiSettings } from './AiTools';
import { AiProviderPicker, DeviceAiUnavailable, useAiProvider } from './AiProvider';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { deviceReplyError } from '../core/deviceReplies';
import { polishTranscript, voicePolishPref, voicePolishProvider, voicePolishProviderPref } from '../core/voicePolish';
import { t } from '../i18n';
import { go, usePref } from './hooks';
import { voiceStatus } from './voiceMessages';

const polishProviderEvent = 'kaiwa-voice-polish-provider';
function subscribePolishProvider(listener: () => void) {
  addEventListener(polishProviderEvent, listener);
  return () => removeEventListener(polishProviderEvent, listener);
}

export function VoicePolishSetting({ disabled }: { disabled: boolean }) {
  const [mode, setMode] = usePref<'manual' | 'auto'>(voicePolishPref, 'manual');
  const { deviceReady, recheck } = useAiProvider();
  const [, setProvider] = usePref<'device' | 'api'>(voicePolishProviderPref, 'device');
  const provider = useSyncExternalStore(subscribePolishProvider, voicePolishProvider);
  const [ai] = useAiSettings();
  const basic = provider === 'device' && appleWebKit(navigator.userAgent);
  const unavailable = provider === 'device' ? !basic && deviceReady === false : !ai.enabled || !ai.apiKey.trim();
  return <>
    <AiProviderPicker verifiedInWebKit provider={provider} choose={(value) => { setMode('manual'); setProvider(value); dispatchEvent(new Event(polishProviderEvent)); }} disabled={disabled} />
    {provider === 'api' && <p className="muted small">{t('外部で整える場合、文字起こしの文章をClaudeに送ります。')}</p>}
    {provider === 'api' && unavailable && <button className="link small-link" onClick={() => go('/settings/features/ai')}>{t('AIの設定を開く')}</button>}
    <label className="toggle">
    <input type="checkbox" checked={mode === 'auto'} disabled={disabled || (unavailable && mode !== 'auto')}
      onChange={(event) => setMode(event.target.checked ? 'auto' : 'manual')} />
    <span>{t(basic ? '文字起こしの完了後に自動で整える' : '文字起こしの完了後にAIで自動で整える')}</span>
  </label>{provider === 'device' && !basic && deviceReady === false && <DeviceAiUnavailable recheck={recheck} />}</>;
}

export function VoicePolishControls({ original, text, disabled, onChange, onBusy }: {
  original: string;
  text: string;
  disabled: boolean;
  onChange: (text: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { deviceReady, recheck } = useAiProvider();
  const api = useSyncExternalStore(subscribePolishProvider, voicePolishProvider) === 'api';
  const [ai] = useAiSettings();
  const basic = !api && appleWebKit(navigator.userAgent);
  const unavailable = api ? !ai.enabled || !ai.apiKey.trim() : !basic && deviceReady === false;
  const [percent, setPercent] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; changed: boolean }>();
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const run = async () => {
    if (pending.current || unavailable || disabled || !text.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(new DOMException('Voice polishing timed out', 'TimeoutError')), 8 * 60_000);
    setBusy(true);
    onBusy(true);
    setError('');
    setResult(undefined);
    setPercent(undefined);
    try {
      const polished = await polishTranscript(text, controller.signal, setPercent);
      controller.signal.throwIfAborted();
      onChange(polished);
      setResult({ text: polished, changed: polished !== text });
    } catch (reason) {
      if (!controller.signal.aborted || controller.signal.reason?.name === 'TimeoutError') {
        setError(t('文章を整えられなかったため、整える前の文章を表示しています。') + ' ' + (api ? aiErrorMessage(reason) : deviceReplyError(reason)));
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
    {basic && <p className="muted small">{t('端末内で空白・改行や一部の句読点を整えます。誤変換の補正には外部APIを選べます。')}</p>}
    <div className="consult-actions">
      <button className="btn small" type="button" disabled={unavailable || disabled || busy || !text.trim()} onClick={() => void run()}>{t(basic ? '文章を整える' : 'AIで整える')}</button>
      {text !== original && <button className="link small-link" type="button" disabled={disabled || busy}
        onClick={() => { onChange(original); setResult(undefined); }}>{t('文字起こしの原文に戻す')}</button>}
    </div>
    {!api && !basic && deviceReady === false && <DeviceAiUnavailable recheck={recheck} />}
    {busy && <p className="muted small" role="status">{voiceStatus({ phase: 'polishing', percent })}</p>}
    {result && result.text === text && <p className="ai-msg" role="status">{t(result.changed ? '文章を整えました。' : '文章に変更はありませんでした。')}</p>}
    {error && <p className="ai-msg error" role="alert">{error}</p>}
  </div>;
}
