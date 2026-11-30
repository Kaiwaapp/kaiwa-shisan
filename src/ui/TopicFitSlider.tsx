import { topicSearchFit } from '../core/localTopicSearch';
import { t } from '../i18n';

export function TopicFitSlider({ value, onChange, disabled }: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const fit = topicSearchFit(value);
  return <label className="topic-fit">
    <span className="topic-fit-title"><span>{t('場面の適合度')}</span><output>{fit}/100</output></span>
    <input type="range" min={0} max={100} step={1} value={fit} disabled={disabled}
      onChange={(event) => onChange(event.target.value)} aria-label={t('場面の適合度')} />
    <span className="topic-fit-scale"><span>{t('一部でも使える')}</span><span>{t('ほぼ同じ場面')}</span></span>
  </label>;
}
