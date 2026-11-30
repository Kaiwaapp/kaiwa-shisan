import { useEffect, useState } from 'react';
import { supportsDeviceReplies } from '../core/deviceReplies';
import { t } from '../i18n';
import { usePref } from './hooks';

type Provider = 'device' | 'api';

export function useAiProvider() {
  const [preferred, choose] = usePref<Provider | 'auto'>('consult:ai-provider', 'auto');
  const [deviceReady, setDeviceReady] = useState<boolean>();
  const [check, setCheck] = useState(0);
  useEffect(() => {
    let active = true;
    void supportsDeviceReplies().then((ready) => { if (active) setDeviceReady(ready); });
    return () => { active = false; };
  }, [check]);
  const provider: Provider = preferred === 'api' ? 'api' : 'device';
  return { provider, choose, deviceReady, recheck: () => { setDeviceReady(undefined); setCheck((n) => n + 1); } };
}

export function AiProviderPicker({ provider, choose, disabled }: {
  provider: Provider;
  choose: (provider: Provider) => void;
  disabled: boolean;
}) {
  return <label className="field">
    {t('AIの処理方法')}
    <select className="select" value={provider} disabled={disabled}
      onChange={(event) => choose(event.target.value === 'device' ? 'device' : 'api')}>
      <option value="device">{t('端末内AI')}</option>
      <option value="api">{t('外部API（Claude）')}</option>
    </select>
  </label>;
}

export function DeviceAiUnavailable({ recheck }: { recheck: () => void }) {
  return <>
    <p className="muted small">{t('端末内AIでの生成には、Prompt APIに対応するデスクトップ版Chromeが必要です。')}</p>
    <button className="link small-link" type="button" onClick={recheck}>{t('端末内AIを再確認')}</button>
  </>;
}
