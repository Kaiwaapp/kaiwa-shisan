import { useEffect, useState } from 'react';
import { supportsDeviceReplies } from '../core/deviceReplies';
import { t } from '../i18n';
import { usePref } from './hooks';

type Provider = 'device' | 'api';

export function useAiProvider() {
  const [preferred, choose] = usePref<Provider | 'auto'>('consult:ai-provider', 'auto');
  const [deviceReady, setDeviceReady] = useState<boolean>();
  useEffect(() => {
    let active = true;
    void supportsDeviceReplies().then((ready) => { if (active) setDeviceReady(ready); });
    return () => { active = false; };
  }, []);
  const provider: Provider = preferred === 'auto' ? (deviceReady === false ? 'api' : 'device') : preferred;
  return { provider, choose, deviceReady };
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
