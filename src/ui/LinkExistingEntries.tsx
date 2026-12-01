import { useMemo, useRef, useState } from 'react';
import { searchEntries, sortEntriesBy } from '../core/search';
import { entryHasPerson, entryLabel, type ID } from '../core/types';
import { t } from '../i18n';
import { LoadMore, SearchBox, useIncremental } from './components';
import { formatDate, useData, useStore } from './hooks';
import { Sheet, toast, useInteract } from './interact';

export function LinkExistingEntries({ kind, id }: { kind: 'person' | 'topic'; id: ID }) {
  const { sel } = useInteract();
  const [open, setOpen] = useState(false);
  if (sel.active) return null;
  return <>
    <button className="link small-link link-existing-entries" type="button" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)}>{t('既存の話題を紐づける')}</button>
    {open && <EntryLinkPicker kind={kind} id={id} close={() => setOpen(false)} />}
  </>;
}

function EntryLinkPicker({ kind, id, close }: { kind: 'person' | 'topic'; id: ID; close: () => void }) {
  const data = useData();
  const store = useStore();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set<ID>());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const candidates = useMemo(() => {
    const person = kind === 'person' ? data.people.find((item) => item.id === id) : undefined;
    return data.entries.filter((entry) => person ? !entryHasPerson(entry, person) : !entry.topics.some((tag) => tag.topicId === id));
  }, [kind, id, data]);
  const matches = useMemo(() => sortEntriesBy(searchEntries({ ...data, entries: candidates }, query), 'newest'),
    [candidates, data, query]);
  const [limit, more] = useIncremental(matches.length);
  const selectedIds = candidates.filter((entry) => selected.has(entry.id)).map((entry) => entry.id);
  const closeSheet = () => { if (!pending.current) close(); };

  const toggle = (id: ID) => setSelected((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const save = async () => {
    if (pending.current || !selectedIds.length) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const count = kind === 'person'
        ? await store.addPersonToEntries(id, selectedIds)
        : await store.addTagsToEntries(new Map(selectedIds.map((entryId) => [entryId, [id]])), 'manual');
      if (!count) {
        setError(t('紐づけられる話題がありませんでした。'));
        return;
      }
      close();
      toast(t('{n}件の話題に紐づけました', { n: count }));
    } catch {
      setError(t('話題を紐づけられませんでした。もう一度お試しください。'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return <Sheet title={t('既存の話題を紐づける')} onClose={closeSheet}>
    <fieldset className="form link-entry-picker" disabled={saving} aria-label={t('話題を選ぶ')}>
      {candidates.length > 0 && <>
        <SearchBox value={query} onChange={setQuery} placeholder={t('本文・人・タグで検索')} />
        <div className="link-entry-picker-actions">
          <button className="link small-link" type="button" disabled={!matches.length}
            onClick={() => setSelected((previous) => new Set([...previous, ...matches.map(({ id }) => id)]))}>
            {t('検索結果をすべて選ぶ')}
          </button>
          {selectedIds.length > 0 && <button className="link small-link" type="button" onClick={() => setSelected(new Set())}>{t('選択を解除')}</button>}
        </div>
      </>}
      <div className="link-entry-picker-list">
        {matches.length === 0 && <p className="muted small">{t(candidates.length ? '見つかりませんでした' : '紐づけられる話題がありません。')}</p>}
        {matches.slice(0, limit).map((entry) => (
          <label className="choice-option" key={entry.id}>
            <input type="checkbox" checked={selected.has(entry.id)} onChange={() => toggle(entry.id)} />
            <span className="link-entry-picker-title">{entryLabel(entry)} <small className="muted">{formatDate(entry.talkedOn)}</small></span>
          </label>
        ))}
        {matches.length > limit && <LoadMore onVisible={more} rest={matches.length - limit} />}
      </div>
      {error && <p className="ai-msg error" role="alert">{error}</p>}
      <button className="btn primary block" type="button" disabled={!selectedIds.length} onClick={save}>
        {t(saving ? '保存中…' : '{n}件を紐づける', { n: selectedIds.length })}
      </button>
    </fieldset>
  </Sheet>;
}
