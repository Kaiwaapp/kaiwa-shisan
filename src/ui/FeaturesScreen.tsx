import { go } from './hooks';
import { SettingsSub } from './SettingsScreen';
import { AiSettingsPanel } from './AiTools';
import { FEATURE_GROUPS, FEATURE_LABELS, setFeature, useFeatures, type Features } from './features';
import { t } from '../i18n';

// 設定 > 話題・人・タグ… の各画面。機能のオンオフと、人・タグなどの設定をカテゴリごとに1画面にまとめる。
// 新しい設定は features.ts の FEATURE_GROUPS(と FEATURE_LABELS)に足せば、そのカテゴリの画面に並ぶ。
// AIの機能は AiTools.tsx の AiSettingsPanel(AI機能を使う の下)に足す。
export function FeaturesScreen({ group }: { group?: string }) {
  const g = FEATURE_GROUPS.find((x) => x.key === group);
  return (
    <SettingsSub title={g ? t(g.title) : 'AI'}>
      <p className="muted small">{t('使わない機能はオフにすると画面に出なくなります。オフにしてもデータは消えず、オンに戻せば元どおり出ます。')}</p>
      {g ? <FeatureGroup items={g.items} /> : <AiSettingsPanel />}
    </SettingsSub>
  );
}

const SCHEDULE_OPTIONS: (keyof Features)[] = ['scheduleToday', 'todo', 'calendarHistory'];

function FeatureGroup({ items }: { items: (keyof Features)[] }) {
  const feat = useFeatures();
  const scheduleOptions = items.includes('schedule') ? items.filter((key) => SCHEDULE_OPTIONS.includes(key)) : [];
  const renderFeature = (key: keyof Features) => (
    <div key={key} className="feature-item">
      <label className="toggle feature">
        <input type="checkbox" checked={feat[key]} onChange={(e) => setFeature(key, e.target.checked)} />
        <span>
          {t(FEATURE_LABELS[key].label)}
          <span className="muted small block-note">{t(FEATURE_LABELS[key].note)}</span>
        </span>
      </label>
      {key === 'presetHint' && (
        <button className="btn block small-btn" onClick={() => go('/topics/presets')}>{t('おすすめのタグから登録')}</button>
      )}
      {key === 'relations' && feat.relations && (
        <button className="btn block small-btn" onClick={() => go('/settings/relations')}>{t('関係の選択肢を編集')}</button>
      )}
      {key === 'profile' && feat.profile && (
        <button className="btn block small-btn" onClick={() => go('/settings/profile')}>{t('プロフィールの項目を編集')}</button>
      )}
      {key === 'schedule' && scheduleOptions.length > 0 && (
        <div className="sub-toggles" role="group" aria-label={t('予定')}>
          {scheduleOptions.map(renderFeature)}
        </div>
      )}
    </div>
  );

  return (
    <section className="panel">
      <div className="feature-toggles">
        {items.filter((key) => !scheduleOptions.includes(key)).map(renderFeature)}
      </div>
    </section>
  );
}
