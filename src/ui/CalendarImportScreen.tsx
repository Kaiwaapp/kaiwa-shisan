import { useRef, useState } from 'react';
import { readCalendar } from '../core/calendarImport';
import { t } from '../i18n';
import { Header } from './components';
import { back, formatDate, useData, useStore } from './hooks';

export default function CalendarImportScreen() {
  const input = useRef<HTMLInputElement>(null);
  const store = useStore();
  const { events } = useData();
  const [preview, setPreview] = useState<ReturnType<typeof readCalendar>>();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<number>();
  const [error, setError] = useState('');
  const imported = new Set(events?.map(({ calendarKey }) => calendarKey));
  const pending = preview?.drafts.filter(({ calendarKey }) => !imported.has(calendarKey)) ?? [];
  const selected = pending.filter(({ calendarKey }) => !excluded.has(calendarKey));

  const load = async (file: File) => {
    setPreview(undefined); setSaved(undefined); setError(''); setExcluded(new Set()); setBusy(true);
    try {
      if (!/\.ics$/i.test(file.name) || file.size > 2_000_000) throw new Error('Invalid file');
      setPreview(readCalendar(await file.text()));
    } catch { setError(t('カレンダーファイルを読み込めませんでした。2MB以内の.icsファイルを選んでください。')); }
    finally { setBusy(false); }
  };

  const apply = async () => {
    setBusy(true); setError(''); setSaved(undefined);
    try {
      setSaved(await store.importCalendarEvents(selected));
    } catch { setError(t('予定を取り込めませんでした。もう一度お試しください。')); }
    finally { setBusy(false); }
  };

  return <div className="screen">
    <Header title={t('カレンダーから取り込む')} left={<button type="button" className="link" disabled={busy}
      onClick={() => back('/schedule/events')}>{t('‹ 戻る')}</button>} />
    <div className="form">
      <p className="muted">{t('カレンダーから書き出した.icsファイルや、受け取った予定の.icsファイルを選びます。iPhoneでは「ファイル」に保存してから選べます。')}</p>
      <input ref={input} type="file" accept=".ics,text/calendar" hidden onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void load(file);
      }} />
      <button className="btn small" disabled={busy} type="button" onClick={() => input.current?.click()}>{t('カレンダーファイルを選ぶ')}</button>
      {preview && <>
        {preview.skipped > 0 && <p className="muted small">{t('繰り返し予定や読み込めない予定を{n}件スキップしました。', { n: preview.skipped })}</p>}
        {preview.drafts.length > pending.length && <p className="muted small">{t('取り込み済みの予定は一覧から除いています。')}</p>}
        {pending.length ? <fieldset className="choice-field" disabled={busy}>
          <legend>{t('取り込む予定')}</legend>
          <ul className="rows">{pending.map((event) => <li key={event.calendarKey}>
            <label className="bulk-choice bulk-category">
              <input type="checkbox" checked={!excluded.has(event.calendarKey)} onChange={(e) => {
                const checked = e.currentTarget.checked;
                setExcluded((old) => {
                  const next = new Set(old);
                  if (checked) next.delete(event.calendarKey);
                  else next.add(event.calendarKey);
                  return next;
                });
              }} />
              <span><strong>{event.title}</strong><span className="muted small block-note">
                {[formatDate(event.date), event.time, event.place].filter(Boolean).join(' · ')}
              </span></span>
            </label>
          </li>)}</ul>
        </fieldset> : saved === undefined && <p className="muted">{t('追加できる予定がありません。')}</p>}
        {pending.length > 0 && <button className="btn small primary" type="button" disabled={busy || !selected.length}
          onClick={() => void apply()}>{t('{n}件を取り込む', { n: selected.length })}</button>}
      </>}
      {busy && <p role="status" className="muted small">{t('処理中…')}</p>}
      {saved !== undefined && <p role="status" className="notice">{t('予定を{n}件取り込みました。', { n: saved })}</p>}
      {error && <p role="alert" className="ai-msg error">{error}</p>}
    </div>
  </div>;
}
