import { useEffect, useState } from 'react';
import { deviceReplyEngine } from '../core/deviceReplies';
import { deviceEngineChanged, type DeviceEngine } from '../core/deviceModel';
import { t } from '../i18n';
import { ChoiceField } from './ChoiceField';
import { usePref } from './hooks';

type Provider = 'device' | 'api';

export function useAiProvider() {
  const [preferred, choose] = usePref<Provider | 'auto'>('consult:ai-provider', 'auto');
  const [engine, setEngine] = useState<DeviceEngine | null>();
  const [check, setCheck] = useState(0);
  useEffect(() => {
    let active = true;
    const probe = () => {
      void deviceReplyEngine().then((next) => { if (active) setEngine(next); });
    };
    addEventListener(deviceEngineChanged, probe);
    probe();
    return () => { active = false; removeEventListener(deviceEngineChanged, probe); };
  }, [check]);
  const provider: Provider = preferred === 'api' ? 'api' : 'device';
  return { provider, choose, engine, deviceReady: engine === undefined ? undefined : engine !== null,
    recheck: () => { setEngine(undefined); setCheck((n) => n + 1); } };
}

export function AiProviderPicker({ provider, choose, disabled }: {
  provider: Provider;
  choose: (provider: Provider) => void;
  disabled: boolean;
}) {
  return <ChoiceField label={t('AIの処理方法')} value={provider} onChange={choose} disabled={disabled} options={[
    { value: 'device', label: t('端末内AI') },
    { value: 'api', label: t('外部API（Claude）') },
  ]} />;
}

export function DeviceAiUnavailable({ recheck }: { recheck: () => void }) {
  return <>
    <p className="muted small">{t('このブラウザでは端末内AIを利用できません。ブラウザの設定を確認するか、別のブラウザでお試しください。')}</p>
    <button className="link small-link" type="button" onClick={recheck}>{t('端末内AIを再確認')}</button>
  </>;
}

export function DeviceAiInfo({ engine }: { engine?: DeviceEngine | null }) {
  if (!engine) return null;
  return <p className="muted small">{t(engine === 'browser'
    ? 'ブラウザ内蔵AIを使います。初回はブラウザがモデルを準備します。'
    : engine === 'webgpu' ? '端末内のWebGPUで処理します。初回は生成モデルを約500MBダウンロードします。'
      : '端末内のCPUで処理します。初回は生成モデルを約520MBダウンロードします。')}</p>;
}

export function DeviceAiVerificationNote() {
  const ua = navigator.userAgent;
  if (!/iPhone|iPad|iPod|Android|Edg\/|Firefox\/|Safari\//i.test(ua)) return null;
  if (/Chrome\//i.test(ua) && !/Android|Edg\//i.test(ua)) return null;
  return <p className="muted small">{t('このブラウザ・端末での動作は未確認です。端末内AIの利用可否は利用時に判定します。')}</p>;
}
