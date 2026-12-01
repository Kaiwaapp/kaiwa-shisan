import { LineImportHelp } from './LineImportHelp';
import { useMemo, useState } from 'react';
import { parseLine } from '../core/importers';
import { normalize } from '../core/search';
import { t } from '../i18n';
import { Header } from './components';
import { back, useData, useStore } from './hooks';
import { SegmentedControl } from './SegmentedControl';
import { toast } from './interact';

function uniqueNames(names: string[]) {
  const found = new Map<string, string>();
  for (const name of names) {
    const display = name.trim();
    const key = normalize(display);
    if (key && !found.has(key)) found.set(key, display);
  }
  return [...found];
}

export default function PeopleImportScreen({ embedded = false }: { embedded?: boolean }) {
  const store = useStore();
  const { people } = useData();
  const [source, setSource] = useState<'line' | 'names'>('names');
  const [lineNames, setLineNames] = useState<string[]>([]);
  const [namesInput, setNamesInput] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const existing = useMemo(() => new Set(people.map(({ name }) => normalize(name))), [people]);
  const names = useMemo(() => uniqueNames(source === 'line' ? lineNames : namesInput.split(/[\n,、]+/)), [source, lineNames, namesInput]);
  const chosen = names.filter(([key]) => selected.includes(key) && !existing.has(key));

  const read = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError('');
    setSelected([]);
    try {
      const chats = await Promise.all(files.map(async (file) => {
        if (file.size > 10 * 1024 * 1024) return [];
        return parseLine(await file.text()).senders;
      }));
      const names = chats.flat();
      setLineNames(names);
      if (!names.length) setError(t('LINEの相手を読み取れませんでした。トーク履歴のテキストファイルを選んでください。'));
      else if (chats.some((chat) => !chat.length)) setError(t('一部のファイルからは相手を読み取れませんでした。'));
    } catch { setError(t('ファイルを読み込めませんでした。')); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    setError('');
    try {
      for (const [, name] of chosen) await store.addPerson(name);
      setSelected([]);
      toast(t('{n}人を登録しました', { n: chosen.length }));
    } catch { setError(t('一部の相手を登録できませんでした。未登録の相手は再試行できます。')); }
    finally { setBusy(false); }
  };

  return <div className={embedded ? "form" : "screen"}>
    {!embedded && <Header title={t('相手の取り込み')} left={<button className="link" onClick={() => back('/import')}>{t('‹ 戻る')}</button>} />}
    <div className="form">
      <SegmentedControl wide label={t('取り込み元')} value={source} disabled={busy}
        items={[{ value: 'line', label: t('LINEのトーク履歴') }, { value: 'names', label: t('LINEの友だち・名前の一覧') }]}
        onChange={(next) => { setSource(next); setSelected([]); setError(''); }} />
      <section className="panel form">
        {source === 'line' ? <>
          <p className="muted small">{t('LINEで書き出した .txt ファイルから、参加者の名前を取り込めます。')}</p>
          <LineImportHelp peopleOnly />
          <label className="field">
            {t('LINEのトーク履歴ファイルを選ぶ')}
            <input type="file" accept=".txt,text/plain" multiple disabled={busy}
              onChange={(event) => { void read(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
          </label>
        </> : <>
          <details className="howto">
            <summary className="link">{t('LINEの友だちを一括で登録する手順')}</summary>
            <ol className="import-steps">
              <li>{t('LINEのホームから友だち一覧を開き、登録したい名前を控えます。')}</li>
              <li>{t('複数人の名前は1行ずつ下に貼り付けます。1人だけ登録する場合は、その人の表示名だけ入力します。')}</li>
              <li>{t('候補を確認して、登録する人にチェックを付けて保存します。')}</li>
            </ol>
          </details>
          <label className="field">
          {t('名前を改行か読点で区切って貼り付け')}
          <textarea className="textarea" rows={5} disabled={busy} value={namesInput} onChange={(event) => {
            setNamesInput(event.target.value);
            setSelected([]);
          }} />
          </label>
        </>}
        {names.length > 0 && <fieldset className="choice-field">
          <legend>{t('登録する相手を選ぶ')}</legend>
          <p className="muted small">{t('自分の名前があれば、チェックを付けずに進めてください。')}</p>
          <div className="consult-actions">
            <button className="link small-link" type="button" disabled={busy} onClick={() =>
              setSelected(names.filter(([key]) => !existing.has(key)).map(([key]) => key))}>{t('未登録の人をすべて選ぶ')}</button>
            {selected.length > 0 && <button className="link small-link" type="button" disabled={busy}
              onClick={() => setSelected([])}>{t('選択を解除')}</button>}
          </div>
          <div className="choice-options">
            {names.map(([key, name]) => <label className="choice-option" key={key}>
              <input type="checkbox" disabled={busy || existing.has(key)} checked={existing.has(key) || selected.includes(key)}
                onChange={() => setSelected((current) => current.includes(key) ? current.filter((value) => value !== key) : [...current, key])} />
              <span>{name}{existing.has(key) && <span className="muted small"> · {t('登録済み')}</span>}</span>
            </label>)}
          </div>
        </fieldset>}
        {error && <p className="ai-msg error" role="alert">{error}</p>}
        <button className="btn primary block" type="button" disabled={busy || !chosen.length} onClick={save}>{t('{n}人を登録する', { n: chosen.length })}</button>
      </section>
    </div>
  </div>;
}
