import { appleWebKit } from '../core/appleWebkit';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { deviceReplyEngine } from '../core/deviceReplies';
import { deviceEngineChanged, type DeviceEngine } from '../core/deviceModel';
import { t } from '../i18n';
import { ChoiceField } from './ChoiceField';

type Provider = 'device' | 'api';
const preferenceKey = 'kaiwa-shisan:pref:consult:ai-provider';
const preferenceEvent = 'kaiwa-ai-provider-changed';

function subscribeProvider(listener: () => void) {
  addEventListener(preferenceEvent, listener);
  addEventListener('storage', listener);
  return () => {
    removeEventListener(preferenceEvent, listener);
    removeEventListener('storage', listener);
  };
}

let providerWithoutStorage: Provider = 'device';
export function currentAiProvider(): Provider {
  try { return localStorage.getItem(preferenceKey) === 'api' ? 'api' : 'device'; }
  catch { return providerWithoutStorage; }
}

function choose(provider: Provider) {
  providerWithoutStorage = provider;
  try { localStorage.setItem(preferenceKey, provider); } catch { /* Use the in-memory choice. */ }
  dispatchEvent(new Event(preferenceEvent));
}

export function useAiProvider() {
  const provider = useSyncExternalStore(subscribeProvider, currentAiProvider);
  const [engine, setEngine] = useState<DeviceEngine | null>();
  const [check, setCheck] = useState(0);
  useEffect(() => {
    let active = true;
    const probe = () => {
      void deviceReplyEngine().then((next) => { if (active) setEngine(next); }, () => { if (active) setEngine(null); });
    };
    addEventListener(deviceEngineChanged, probe);
    probe();
    return () => { active = false; removeEventListener(deviceEngineChanged, probe); };
  }, [check]);
  return { provider, choose, engine, deviceReady: engine === undefined ? undefined : engine !== null,
    recheck: () => { setEngine(undefined); setCheck((n) => n + 1); } };
}

export function AiProviderPicker({ provider, choose, disabled, verifiedInWebKit, safariWarning }: {
  provider: Provider;
  choose: (provider: Provider) => void;
  disabled: boolean;
  verifiedInWebKit?: boolean;
  safariWarning?: string;
}) {
  return <><ChoiceField label={t('AIの処理方法')} value={provider} onChange={choose} disabled={disabled} options={[
    { value: 'device', label: t('端末内AI') },
    { value: 'api', label: t('外部API（Claude）') },
  ]} />
    {provider === 'device' && <DeviceAiVerificationNote verifiedInWebKit={verifiedInWebKit} safariWarning={safariWarning} />}
  </>;
}

export function DeviceAiUnavailable({ recheck }: { recheck: () => void }) {
  return <div className="ai-browser-notice unavailable" role="status">
    <p>{t('このブラウザでは端末内AIを利用できません。ブラウザの設定を確認するか、別のブラウザでお試しください。')}</p>
    <button className="link small-link" type="button" onClick={recheck}>{t('端末内AIを再確認')}</button>
  </div>;
}

export function DeviceAiInfo({ engine }: { engine?: DeviceEngine | null }) {
  if (!engine) return null;
  return <p className="muted small">{t(engine === 'browser'
    ? 'ブラウザ内蔵AIを使います。初回はブラウザがモデルを準備します。'
    : engine === 'webgpu' ? '端末内のWebGPUで処理します。初回は生成モデルを約500MBダウンロードします。'
      : '端末内のCPUで処理します。初回は生成モデルを約520MBダウンロードします。')}</p>;
}

export function DeviceAiVerificationNote({ verifiedInWebKit = false, safariWarning }: { verifiedInWebKit?: boolean; safariWarning?: string }) {
  const ua = navigator.userAgent;
  if (verifiedInWebKit && appleWebKit(ua)) return null;
  if (!/iPhone|iPad|iPod|Android|Edg\/|Firefox\/|Safari\//i.test(ua)) return null;
  if (/Chrome\//i.test(ua) && !/Android|Edg\//i.test(ua)) return null;
  const warning = appleWebKit(ua) ? safariWarning : undefined;
  return <div className="ai-browser-notice">
    <strong>{warning ?? t('この環境では動作未確認')}</strong>
    <p>{t(warning ? 'うまくいかない場合は、外部APIに切り替えてお試しください。' : '端末内AIが動かない場合は、外部APIをお試しください。')}</p>
  </div>;
}
