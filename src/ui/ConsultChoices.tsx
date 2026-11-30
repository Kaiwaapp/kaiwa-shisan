import type { TopicSearchCount, TopicSearchMode } from '../core/localTopicSearch';
import { t } from '../i18n';
import { SegmentedControl } from './SegmentedControl';

export function ConsultChoices({ mode, setMode, count, setCount, disabled, search = false }: {
  mode: TopicSearchMode;
  setMode: (value: TopicSearchMode) => void;
  count: TopicSearchCount;
  setCount: (value: TopicSearchCount) => void;
  disabled: boolean;
  search?: boolean;
}) {
  const label = t(search ? '探す方向性' : '返信のモード');
  return <>
    <div className="field">
      <span>{label}</span>
      <SegmentedControl wide label={label} value={mode} onChange={setMode} disabled={disabled} items={[
        { value: 'natural', label: t(search ? '会話に近い' : '自然') },
        { value: 'deepen', label: t('深掘り') },
        { value: 'explore', label: t('新しい話') },
        { value: 'share', label: t('自分の話') },
      ]} />
    </div>
    <div className="field">
      <span>{t('候補数')}</span>
      <SegmentedControl wide label={t('候補数')} value={count} onChange={setCount} disabled={disabled} items={[
        { value: '1', label: t('{n}件', { n: 1 }) },
        { value: '3', label: t('{n}件', { n: 3 }) },
        { value: '5', label: t('{n}件', { n: 5 }) },
      ]} />
    </div>
  </>;
}
