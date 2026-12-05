import { entryLabel } from '../core/types';
import type { DeleteCategory, DeletionSelection } from '../core/repository';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { diffSince, readBackup, type BackupKind, type ParsedBackup } from '../core/backup';
import { back, go, useData, useRoute, useStore } from './hooks';
import { ChoiceField } from './ChoiceField';
import { Header } from './components';
import { useVoiceJobs } from './voiceJobs';
import { exportBackup, getLastBackup, getManifest, shareOrDownload } from './backupUi';
import { useAiSettings } from './AiTools';
import { FEATURE_GROUPS, FEATURE_LABELS, setFeature, useFeatures } from './features';
import { REWARD_CREDITS, RewardAd, useCredits } from './ads';
import { confirmRemoveSamples, useHasSamples } from './samples';
import { setThemePref, useThemePref, type ThemePref } from './theme';
import { applySettings, makeSettingsBackup, readSettingsBackup } from './settingsBackup';
import { BUILTIN_RELATIONS } from './relations';
import { PROFILE_KEYS } from '../core/types';
import { LANGS, langPref, locale, setLangPref, t, type LangPref } from '../i18n';

// 設定トップはiPhoneの設定アプリのようにカテゴリの一覧だけを並べ、中身はカテゴリごとの画面に分ける(縦に長くならないように)。
// 機能のカテゴリ(話題・人・タグ…)は features.ts の FEATURE_GROUPS から並ぶ。中身は FeaturesScreen。
export function SettingsScreen() {
  const data = useData();
  const store = useStore();
  const feat = useFeatures();
  const hasSamples = useHasSamples();
  const theme = useThemePref();
  const [ai] = useAiSettings();
  const last = getLastBackup();
  const themeLabel = theme === 'light' ? t('ライト') : theme === 'dark' ? t('ダーク') : t('端末に合わせる');

  return (
    <div className="screen">
      <Header title={t('設定')} />
      <div className="form">
        <div className="stats">
          <div><b>{data.entries.length}</b><span>{t('話題')}</span></div>
          <div><b>{data.people.length}</b><span>{t('人')}</span></div>
          <div><b>{data.topics.length}</b><span>{t('タグ')}</span></div>
          <div><b>{data.folders.length}</b><span>{t('フォルダ')}</span></div>
        </div>

        <ul className="rows">
          <Row label={t('言語と画面の色')} sub={themeLabel} to="/settings/display" />
        </ul>

        <ul className="rows">
          {FEATURE_GROUPS.map((g) => (
            <Row key={g.key} label={t(g.title)} to={'/settings/features/' + g.key}
              sub={t('{n}/{total}個オン', { n: g.items.filter((k) => feat[k]).length, total: g.items.length })} />
          ))}
          <Row label="AI" sub={ai.enabled ? t('オン') : t('オフ')} to="/settings/features/ai" />
          <Row label={t('自分の文体')} to="/settings/reply-style" />
        </ul>

        <ul className="rows">
          <Row label={t('有料機能（プレミアム）')} to="/settings/premium" />
          {feat.import && <Row label={t('他のアプリから取り込む')} to="/import" />}
          <Row label={t('バックアップ')} sub={last ? new Date(last).toLocaleDateString(locale()) : t('まだありません')} to="/settings/backup" />
          <Row label={t('外部AIへの依頼文')} to="/settings/ai-preparation" />
          <Row label={t('設定のバックアップと初期化')} to="/settings/preferences" />
          <Row label={t('データの一括削除')} to="/settings/delete-data" />
        </ul>

        <ul className="rows">
          <Row label={t('操作ガイド')} to="/settings/guide" />
          <Row label={t('活用例')} to="/settings/examples" />
          {hasSamples ? (
            <li className="row-item" onClick={() => confirmRemoveSamples(store)}>
              <span className="name">{t('見本を消す')}</span>
            </li>
          ) : (
            <li className="row-item" onClick={async () => { await store.addSamples(); go('/'); }}>
              <span className="name">{t('見本を入れる')}</span>
            </li>
          )}
        </ul>

        <p className="muted small center">{t('会話のネタ帳 試作版')} v0.12</p>
      </div>
    </div>
  );
}

function Row({ label, sub, to }: { label: string; sub?: string; to: string }) {
  return (
    <li className="row-item" onClick={() => go(to)}>
      <span className="name">{label}</span>
      <span className="sub">{sub}</span>
      <span className="chev">›</span>
    </li>
  );
}

/** 設定の中の1画面(左上に「‹ 設定」) */
export function SettingsSub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="screen">
      <Header title={title} left={<button className="link" onClick={() => back('/settings')}>{t('‹ 設定')}</button>} />
      <div className="form">{children}</div>
    </div>
  );
}

export function DisplaySettingsScreen() {
  const theme = useThemePref();
  return (
    <SettingsSub title={t('言語と画面の色')}>
      <section className="panel">
        <ChoiceField<LangPref> label={t('言語') + ' / Language'} value={langPref()} onChange={setLangPref} options={[
          { value: 'auto', label: t('自動（端末の言語）') },
          ...LANGS.map(({ key, label }) => ({ value: key, label })),
        ]} />
      </section>
      <section className="panel">
        <ChoiceField<ThemePref> label={t('画面の色')} value={theme} onChange={setThemePref} options={[
          { value: 'auto', label: t('端末に合わせる') },
          { value: 'light', label: t('ライト') },
          { value: 'dark', label: t('ダーク') },
        ]} />
      </section>
    </SettingsSub>
  );
}

export function PremiumSettingsScreen() {
  const feat = useFeatures();
  const credits = useCredits();
  const [watching, setWatching] = useState(false);
  return (
    <SettingsSub title={t('有料機能（プレミアム）')}>
      <section className="panel">
        <p className="muted small">{t('将来は月額課金で使える予定の機能です。今はお試しで誰でも切り替えられます。')}</p>
        <label className="toggle feature">
          <input type="checkbox" checked={feat.noAds} onChange={(e) => setFeature('noAds', e.target.checked)} />
          <span>
            {t(FEATURE_LABELS.noAds.label)}
            <span className="muted small block-note">{t(FEATURE_LABELS.noAds.note)}</span>
          </span>
        </label>
        <div className="credit-row">
          <span>{t('AIクレジット')} <b>{credits}</b></span>
          <button className="btn small-btn" onClick={() => setWatching(true)}>{t('動画広告を見て{n}クレジットもらう', { n: REWARD_CREDITS })}</button>
        </div>
        <p className="muted small">{t('クレジットは今後のAI機能で使う予定です（今はまだ減りません）。')}</p>
        {watching && <RewardAd onClose={() => setWatching(false)} />}
      </section>
    </SettingsSub>
  );
}

export function PreferencesBackupScreen() {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ name: string; settings: ReturnType<typeof readSettingsBackup> } | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const result = useRoute().query.get('result');

  const exportSettings = async () => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const file = new File([makeSettingsBackup(localStorage)], 'kaiwa-shisan-settings.json', { type: 'application/json' });
      if (await shareOrDownload(file, t('設定のバックアップ')) !== 'cancelled') setStatus('設定を書き出しました。');
    } catch {
      setError('設定を書き出せませんでした。');
    } finally {
      setBusy(false);
    }
  };

  const read = async (file: File | undefined) => {
    if (!file) return;
    setPending(null);
    setError('');
    setStatus('');
    setBusy(true);
    try {
      setPending({ name: file.name, settings: readSettingsBackup(await file.text()) });
    } catch {
      setError('会話のネタ帳の設定バックアップを読み込めませんでした。');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const apply = (mode: 'imported' | 'reset') => {
    const settings = mode === 'imported' ? pending?.settings : {};
    if (!settings) return;
    const message = mode === 'imported'
      ? '現在の設定をバックアップの内容に置き換えますか？'
      : '言語・画面の色・機能などを初期設定に戻しますか？';
    if (!confirm(t(message))) return;
    try {
      applySettings(localStorage, settings, Object.keys(BUILTIN_RELATIONS), PROFILE_KEYS);
    } catch {
      setError('設定を保存できませんでした。');
      return;
    }
    history.replaceState(history.state, '', '#/settings/preferences?result=' + mode);
    location.reload();
  };

  const notice = status || (result === 'imported' ? '設定を読み込みました。' : result === 'reset' ? '初期設定に戻しました。' : '');

  return (
    <SettingsSub title={t('設定のバックアップと初期化')}>
      {notice && !error && <div className="panel" role="status"><p className="notice">{t(notice)}</p></div>}
      {error && <div className="panel" role="alert"><p className="ai-msg error">{t(error)}</p></div>}
      <section className="panel">
        <h2>{t('設定のバックアップ')}</h2>
        <p className="muted small">{t('言語、画面の色、機能のオン・オフ、関係やプロフィールの項目、取り込み時の選択などを保存できます。')}</p>
        <p className="muted small">{t('会話の記録とAIのAPIキーは、設定ファイルに含まれません。')}</p>
        <button className="btn block" disabled={busy} onClick={exportSettings}>{t('設定を書き出す')}</button>
        <input hidden type="file" ref={input} accept=".json,application/json" onChange={(e) => read(e.target.files?.[0])} />
        <button className="btn block" disabled={busy} onClick={() => input.current?.click()}>{t('設定ファイルを選ぶ')}</button>
        {pending && (
          <div>
            <p className="small">{pending.name}</p>
            <button className="btn primary block" disabled={busy} onClick={() => apply('imported')}>{t('この設定を読み込む')}</button>
          </div>
        )}
      </section>
      <section className="panel">
        <h2>{t('初期設定に戻す')}</h2>
        <p className="muted small">{t('保存した記録と、この端末のAIのAPIキーはそのままです。')}</p>
        <button className="btn danger block" disabled={busy} onClick={() => apply('reset')}>{t('初期設定に戻す')}</button>
      </section>
    </SettingsSub>
  );
}

export function DeleteDataScreen() {
  const data = useData();
  const { jobs } = useVoiceJobs();
  const store = useStore();
  const deleting = useRef(false);
  const [status, setStatus] = useState<'idle' | 'deleting' | 'done' | 'error'>('idle');
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (status === 'done' || status === 'error') outcome.current?.focus();
  }, [status]);
  const categories = [
    ['entries', '話題', data.entries.map((entry) => ({ id: entry.id, label: entryLabel(entry) }))],
    ['trash', '最近削除した項目', store.trash.map((entry) => ({ id: entry.id, label: entryLabel(entry) }))],
    ['people', '人', data.people.map(({ id, name }) => ({ id, label: name }))],
    ['topics', 'タグ', data.topics.map(({ id, name }) => ({ id, label: name }))],
    ['folders', 'フォルダ', data.folders.map(({ id, name }) => ({ id, label: name }))],
    ['groups', 'グループ', data.groups.map(({ id, name }) => ({ id, label: name }))],
    ['events', '予定', (data.events ?? []).map(({ id, title, date }) => ({ id, label: date + ' ' + title }))],
    ['todos', 'ToDo', (data.todos ?? []).map(({ id, text }) => ({ id, label: text }))],
    ['voiceJobs', '取り込み待ちの録音・文字起こし', jobs.map(({ id, title }) => ({ id, label: title }))],
  ] as const;
  const [excluded, setExcluded] = useState<DeletionSelection>({});
  const selections = categories.map(([key, label, items]) => ({
    key, label, items, selected: items.filter(({ id }) => !excluded[key]?.includes(id)),
  }));
  const total = selections.reduce((sum, { selected }) => sum + selected.length, 0);
  const all = selections.every(({ items, selected }) => items.length === selected.length);
  const toggle = (key: DeleteCategory, ids: string[], checked: boolean) => {
    setExcluded((old) => {
      const next = new Set(old[key]);
      for (const id of ids) {
        if (checked) next.delete(id);
        else next.add(id);
      }
      return { ...old, [key]: [...next] };
    });
    setStatus('idle');
  };
  const [removedAll, setRemovedAll] = useState(false);

  const remove = async () => {
    if (deleting.current || !total) return;
    const names = selections.filter(({ selected }) => selected.length).map(({ label, selected }) => t('{name} {n}件', { name: t(label), n: selected.length })).join('、');
    if (!confirm(t('削除するデータ：{items}。この操作は取り消せません。', { items: names }))) return;
    deleting.current = true;
    setStatus('deleting');
    try {
      if (all) await store.clearAll();
      else await store.clearSelected(Object.fromEntries(selections.map(({ key, selected }) => [key, selected.map(({ id }) => id)])));
      setRemovedAll(all);
      setStatus('done');
    } catch {
      setStatus('error');
    } finally {
      deleting.current = false;
    }
  };

  return (
    <SettingsSub title={t('データの一括削除')}>
      {status === 'done' && <div className="panel" ref={outcome} tabIndex={-1} role="status">
        <p className="notice">{t(removedAll ? 'すべての記録を削除しました。' : '選択したデータを削除しました。')}</p>
      </div>}
      {status === 'error' && <div className="panel" ref={outcome} tabIndex={-1} role="alert">
        <p className="ai-msg error">{t('削除できませんでした。もう一度お試しください。')}</p>
      </div>}
      <p className="muted">{t('残したい種類や項目はチェックを外してください。削除した人やタグなどへの紐づけも外れます。')}</p>
      <fieldset className="choice-field" disabled={status === 'deleting'}>
        <legend>{t('削除するデータ')}</legend>
        <ul className="rows">
          {selections.map(({ key, label, items, selected }) => (
            <li key={key} className="bulk-category">
              <label className="bulk-choice">
                <input type="checkbox" disabled={!items.length} checked={items.length > 0 && selected.length === items.length}
                  ref={(input) => { if (input) input.indeterminate = selected.length > 0 && selected.length < items.length; }}
                  onChange={(event) => toggle(key, items.map(({ id }) => id), event.currentTarget.checked)} />
                <span>{t(label)}</span>
                <span className="sub">{selected.length} / {items.length}</span>
              </label>
              {items.length > 0 && <details className="delete-items">
                <summary>{t('項目ごとに選ぶ')}</summary>
                <ul>
                  {items.map(({ id, label }) => <li key={id}><label className="bulk-choice">
                    <input type="checkbox" checked={!excluded[key]?.includes(id)}
                      onChange={(event) => toggle(key, [id], event.currentTarget.checked)} />
                    <span>{label || t('（本文なし）')}</span>
                  </label></li>)}
                </ul>
              </details>}
            </li>
          ))}
        </ul>
      </fieldset>
      <button className="btn block" disabled={status === 'deleting'} onClick={() => go('/settings/backup')}>{t('バックアップを開く')}</button>
      <button className="btn danger block" disabled={!total || status === 'deleting'} onClick={remove}>
        {status === 'deleting' ? t('削除中…') : t(all ? 'すべての記録を削除' : '選択したデータを削除')}
      </button>
    </SettingsSub>
  );
}

export function BackupSettingsScreen() {
  const data = useData();
  const store = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [msg, setMsg] = useState('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [last, setLast] = useState(getLastBackup());
  // 前回の書き出しからの変更数(増分で書き出す件数)
  const [manifest, setManifest] = useState(getManifest());
  const changes = useMemo(() => diffSince(data, manifest).count, [data, manifest]);
  const [withImages, setWithImages] = useState(true);
  const [exporting, setExporting] = useState(false);
  const imageCount = data.entries.reduce((n, e) => n + (e.imageIds?.length ?? 0), 0);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const standalone =
    matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

  const onExport = async (kind: BackupKind) => {
    setExporting(true);
    let r: Awaited<ReturnType<typeof exportBackup>>;
    try {
      r = await exportBackup(data, kind, withImages && imageCount ? await store.imagesOf(data.entries) : undefined);
    } finally {
      setExporting(false);
    }
    if (r !== 'cancelled') {
      setLast(getLastBackup());
      setManifest(getManifest());
      setMsg(kind === 'incremental' ? t('変更分を書き出しました') : t('バックアップを書き出しました'));
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(readBackup(await f.text()));
      setMsg('');
    } catch (e) {
      setMsg(t((e as Error).message));
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const apply = async (mode: 'merge' | 'replace' | 'incremental') => {
    if (!pending) return;
    if (mode === 'replace' && !confirm(t('今のデータをすべて消して、バックアップの内容に置き換えます。よろしいですか？'))) return;
    if (mode === 'incremental') await store.importIncremental(pending);
    else await store.importData(pending.data, mode);
    setPending(null);
    setMsg(mode === 'merge' ? t('バックアップを統合しました') : mode === 'replace' ? t('バックアップで置き換えました') : t('変更分を反映しました'));
  };
  const deletedCount = pending ? Object.values(pending.deleted).reduce((n, l) => n + l.length, 0) : 0;

  return (
    <SettingsSub title={t('バックアップ')}>
        <section className="panel">
          <p className="muted">
            {t('データはこの端末の中だけに保存されています。iPhoneでは長く開かないと消えることがあるので、ときどき書き出して「ファイル」アプリやiCloud Driveに保存してください。')}
          </p>
          <p className="muted small">
            {t('最終バックアップ: {d}', { d: last ? new Date(last).toLocaleString(locale()) : t('まだありません') })}
          </p>
          {imageCount > 0 && (
            <label className="toggle">
              <input type="checkbox" checked={withImages} onChange={(e) => setWithImages(e.target.checked)} />
              <span>
                {t('添付画像も含める（{n}枚）', { n: imageCount })}
                <span className="muted small block-note">{t('画像を含めるとファイルが大きくなります')}</span>
              </span>
            </label>
          )}
          <button className="btn primary block" disabled={exporting} onClick={() => onExport('full')}>{t('すべて書き出す（一括）')}</button>
          <button className="btn block" disabled={exporting || (!!manifest && changes === 0)} onClick={() => onExport('incremental')}>
            {t('変更分だけ書き出す（増分）')}
          </button>
          <p className="muted small">
            {manifest
              ? changes
                ? t('前回の書き出しから{n}件の追加・変更・削除があります。増分は前回の書き出し以降の変更だけを小さいファイルにします。', { n: changes })
                : t('前回の書き出しから変更はありません。')
              : t('まだ書き出したことがないので、増分でも全部を書き出します。')}
          </p>
          <button className="btn block" onClick={() => fileRef.current?.click()}>{t('バックアップから読み込む')}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          {pending && pending.kind === 'incremental' && (
            <div className="confirm">
              <p>
                {t('増分のファイル（{d}時点）: 追加・変更 話題{e}件・人{p}人・タグ{t}件・フォルダ{f}個、削除{x}件', {
                  d: new Date(pending.exportedAt).toLocaleString(locale()),
                  e: pending.data.entries.length, p: pending.data.people.length, t: pending.data.topics.length, f: pending.data.folders.length, x: deletedCount,
                })}
                {!!pending.data.images?.length && <>{t('・画像{n}枚', { n: pending.data.images.length })}</>}
              </p>
              <button className="btn primary block" onClick={() => apply('incremental')}>{t('今のデータに反映する')}</button>
              <button className="btn ghost block" onClick={() => setPending(null)}>{t('やめる')}</button>
            </div>
          )}
          {pending && pending.kind === 'full' && (
            <div className="confirm">
              <p>
                {t('読み込むファイル: 話題{e}件・人{p}人・タグ{t}件・フォルダ{f}個', { e: pending.data.entries.length, p: pending.data.people.length, t: pending.data.topics.length, f: pending.data.folders.length })}
                {!!pending.data.images?.length && <>{t('・画像{n}枚', { n: pending.data.images.length })}</>}
              </p>
              <button className="btn primary block" onClick={() => apply('merge')}>{t('今のデータに統合する')}</button>
              <button className="btn danger block" onClick={() => apply('replace')}>{t('今のデータを置き換える')}</button>
              <button className="btn ghost block" onClick={() => setPending(null)}>{t('やめる')}</button>
            </div>
          )}
          {msg && <p className="notice">{msg}</p>}
          <details className="muted small">
            <summary>{t('バックアップを読み込む方法')}</summary>
            <p className="muted small">{t('一括のファイルも増分のファイルも読み込めます。増分は、一括のあとに書き出した順に読み込むと元に戻せます。')}</p>
          </details>
        </section>

        <section className="panel">
          <h2>{t('保存の状態')}</h2>
          <p className="muted small">
            {t('ホーム画面から起動: {v}', { v: standalone ? t('はい') : t('いいえ') })}
            <br />
            {t('データの永続化: {v}', { v: persisted === null ? t('不明') : persisted ? t('有効') : t('未許可') })}
          </p>
          {!standalone && (
            <p className="muted small">
              {t('iPhoneのSafariで共有ボタン →「ホーム画面に追加」すると、アプリのように使えてデータも消えにくくなります。')}
            </p>
          )}
        </section>

    </SettingsSub>
  );
}
