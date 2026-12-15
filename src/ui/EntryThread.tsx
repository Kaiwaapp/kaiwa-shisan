import { useEffect, useMemo, useRef, useState } from 'react';
import { conversationThread, threadDescendants } from '../core/conversationThread';
import { searchEntries, sortEntriesBy } from '../core/search';
import { entryLabel, type Entry, type ID, type Person } from '../core/types';
import { t } from '../i18n';
import { Header, LoadMore, useIncremental } from './components';
import { Sheet } from './interact';
import { back, formatDate, go, useData, useStore } from './hooks';

type ThreadMessage = Pick<Entry, 'id' | 'title' | 'text' | 'speaker' | 'talkedOn' | 'previousEntryId' | 'previousReply'>;
type ThreadDraft = Pick<ThreadMessage, 'title' | 'text' | 'speaker' | 'talkedOn'>;

export function EntryThread({ entries, people, id, previousId, previousReply, draft, openInitially, onPrevious, onReply, onNavigate }: {
  entries: Entry[];
  people: Person[];
  id?: ID;
  previousId: ID | null;
  previousReply: string;
  draft: ThreadDraft;
  openInitially?: boolean;
  onPrevious: (id: ID | null) => void;
  onReply: (reply: string) => void;
  onNavigate: (to: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState(!!previousId && (!id || !!openInitially));
  const blocked = useMemo(() => id ? threadDescendants(entries, id) : new Set<ID>(), [entries, id]);
  const previous = entries.find((entry) => entry.id === previousId);
  const current = entries.find((entry) => entry.id === id);
  const thread = useMemo(() => {
    if (!current) return previous ? conversationThread(entries, previous.id) : [];
    if ((current.previousEntryId ?? null) === previousId) return conversationThread(entries, current.id);
    return conversationThread(entries.map((entry) => entry.id === id
      ? { ...entry, previousEntryId: previousId ?? undefined } : entry), current.id);
  }, [entries, current, id, previous, previousId]);
  const showThread = thread.length > 1 || !!previous;
  const draftId = id ?? '';
  const preview: ThreadMessage[] = id
    ? thread.map((entry) => entry.id === id ? { ...entry, ...draft, previousReply } : entry)
    : [...thread, { ...draft, id: draftId, previousEntryId: previousId ?? undefined, previousReply }];

  return (
    <section className={editing ? 'panel form entry-thread' : 'entry-thread'} aria-label={t('会話のスレッド')}>
      <div className="entry-thread-actions">
        {id && showThread && <button type="button" className="link small-link thread-entry-link" onClick={() => onNavigate('/thread/' + encodeURIComponent(id))}>{t('スレッドを見る')}</button>}
        {id && <button type="button" className="link small-link" onClick={() => onNavigate('/new?previous=' + encodeURIComponent(id) + '&thread=1')}>{t(showThread ? '続きの話題を書く' : 'スレッドを作る')}</button>}
        {(entries.length > (id ? 1 : 0) || previousId) && <button type="button" className="link small-link" aria-expanded={editing}
          onClick={() => { setEditing(!editing); setChoosing(!editing && !previousId); }}>
          {previousId ? t('つながりを編集') : t('前の話題をつなぐ')}
        </button>}
      </div>
      {showThread && editing && <details className="entry-details">
        <summary>{t('会話の流れを確認')}</summary>
        <ThreadTimeline entries={preview} people={people} currentId={draftId} />
      </details>}
      {editing && <div className="entry-thread-actions">
        <button type="button" className="link small-link" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          {previous ? t('前の話題を変更') : t('前の話題を選ぶ')}
        </button>
        {previous && <span className="muted small">{entryLabel(previous)}</span>}
        {previousId && <button type="button" className="link small-link" onClick={() => { onPrevious(null); }}>{t('紐づけを外す')}</button>}
      </div>}
      {choosing && <ThreadTopicPicker label={t('前の話題を検索')} exclude={blocked} onPick={(entry) => {
        onPrevious(entry.id);
        setChoosing(false);
      }} />}
      {editing && (previousId || previousReply) && (
        <label className="field">
          {t('相手の返信（任意）')}
          <textarea className="textarea memo-field" rows={2} value={previousReply} onChange={(event) => onReply(event.target.value)} />
        </label>
      )}
    </section>
  );
}

export function ThreadTopicPicker({ label, exclude, unlinked = false, onPick }: {
  label: string; exclude?: ReadonlySet<ID>; unlinked?: boolean; onPick: (entry: Entry) => void;
}) {
  const data = useData();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const ids = new Set(data.entries.map((entry) => entry.id));
    return sortEntriesBy(searchEntries(data, query).filter((entry) =>
      !exclude?.has(entry.id) && (!unlinked || !entry.previousEntryId || !ids.has(entry.previousEntryId))), 'newest');
  }, [data, query, exclude, unlinked]);
  const [limit, more] = useIncremental(matches.length);
  return <div className="field thread-topic-picker">
    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={label} placeholder={label} />
    <div className="thread-topic-results">
      <ul className="rows thread-index">
        {matches.slice(0, limit).map((entry) => <li key={entry.id}>
          <button className="row-item" type="button" onClick={() => onPick(entry)}>
            <span className="name">{entryLabel(entry)}</span>
            <span className="sub">{formatDate(entry.talkedOn)}</span>
            <span className="chev" aria-hidden="true">›</span>
          </button>
        </li>)}
      </ul>
      {!matches.length && <p className="muted small">{t('該当なし')}</p>}
      {matches.length > limit && <LoadMore rest={matches.length - limit} onVisible={more} />}
    </div>
  </div>;
}

function relatedThreadEntries(thread: Entry[], byId: ReadonlyMap<ID, Entry>) {
  const inside = new Set(thread.map((entry) => entry.id));
  const ids = new Set(thread.flatMap((entry) => entry.relatedEntryIds ?? []));
  return [...ids].flatMap((id) => {
    const entry = byId.get(id);
    return entry && !inside.has(id) ? [entry] : [];
  });
}

export function ThreadListScreen() {
  const { entries } = useData();
  const [creating, setCreating] = useState(false);
  const threads = useMemo(() => {
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    const groups = new Map<ID, { root: Entry; recent: Entry; members: Entry[] }>();
    const roots = new Map<ID, Entry>();
    for (const entry of entries) {
      let root = entry;
      const visited = new Set<ID>();
      while (root.previousEntryId && !visited.has(root.id)) {
        const parent = byId.get(root.previousEntryId);
        if (!parent) break;
        visited.add(root.id);
        root = roots.get(parent.id) ?? parent;
      }
      visited.forEach((id) => roots.set(id, root));
      const group = groups.get(root.id);
      if (!group) groups.set(root.id, { root, recent: entry, members: [entry] });
      else {
        group.members.push(entry);
        if (entry.talkedOn > group.recent.talkedOn ||
          (entry.talkedOn === group.recent.talkedOn && entry.createdAt > group.recent.createdAt)) group.recent = entry;
      }
    }
    return [...groups.values()].map(({ root, recent, members }) => ({
      root, recent, count: members.length, relatedCount: relatedThreadEntries(members, byId).length,
    })).filter(({ root, count, relatedCount }) => root.threadTitle || count > 1 || relatedCount > 0)
      .sort((a, b) => b.recent.talkedOn.localeCompare(a.recent.talkedOn) || b.recent.createdAt - a.recent.createdAt);
  }, [entries]);
  return <div className="screen">
    <Header title={t('スレッド一覧')} left={<button className="link" type="button" onClick={() => back('/')}>{t('‹ 戻る')}</button>} />
    <div className="consult-actions">
      <button className="btn small primary" type="button" onClick={() => setCreating(true)}>{t('スレッドを作る')}</button>
    </div>
    {creating && <Sheet title={t('スレッドを作る')} onClose={() => setCreating(false)}>
      <div className="form thread-start">
        <button className="btn small" type="button" onClick={() => { setCreating(false); go('/new?thread=1'); }}>{t('最初の話題を書く')}</button>
        {entries.length > 0 && <ThreadTopicPicker label={t('起点にする話題を検索')}
          onPick={(entry) => { setCreating(false); go('/thread/' + encodeURIComponent(entry.id)); }} />}
      </div>
    </Sheet>}
    {threads.length ? <ul className="rows thread-index">
      {threads.map(({ root, recent, count, relatedCount }) => <li key={root.id}>
        <button className="row-item" type="button" onClick={() => go('/thread/' + encodeURIComponent(root.id))}>
          <span className="thread-row-label">
            <span className="name">{root.threadTitle || entryLabel(root) || t('（本文なし）')}</span>
            {relatedCount > 0 && <span className="sub">{t('似た話題')} · {t('{n}件', { n: relatedCount })}</span>}
          </span>
          <span className="sub">{count > 1 && <>{t('{n}件', { n: count })} · </>}{formatDate(recent.talkedOn)}</span>
          <span className="chev" aria-hidden="true">›</span>
        </button>
      </li>)}
    </ul> : <p className="empty">{t('つながっている話題はまだありません。')}</p>}
  </div>;
}

export function ThreadScreen({ id }: { id: ID }) {
  const { entries, people } = useData();
  const store = useStore();
  const thread = useMemo(() => conversationThread(entries, id), [entries, id]);
  const related = useMemo(() => relatedThreadEntries(thread, new Map(entries.map((entry) => [entry.id, entry]))), [thread, entries]);
  const [attaching, setAttaching] = useState(false);
  const excluded = useMemo(() => new Set(thread.map((entry) => entry.id)), [thread]);
  const viewport = useRef<HTMLDivElement>(null);
  const root = thread[0];
  const isRoot = root?.id === id;
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [savingTitle, setSavingTitle] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const saveTitle = async () => {
    if (!root || titleDraft === null || savingTitle) return;
    setSavingTitle(true);
    setTitleError(false);
    try {
      if (await store.setThreadTitle(root.id, titleDraft)) setTitleDraft(null);
      else setTitleError(true);
    } catch {
      setTitleError(true);
    } finally {
      setSavingTitle(false);
    }
  };
  useEffect(() => {
    const panel = viewport.current;
    const current = panel?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!panel || !current) return;
    panel.scrollTop = isRoot ? 0 : panel.scrollTop + current.getBoundingClientRect().top - panel.getBoundingClientRect().top - 110;
  }, [id, isRoot, thread.length]);

  return (
    <div className="screen thread-screen">
      <Header title={root?.threadTitle || t('会話のスレッド')}
        left={<button className="link" onClick={() => back('/edit/' + encodeURIComponent(id))}>{t('‹ 戻る')}</button>}
        right={root && <button className="link" type="button" onClick={() => {
          setTitleError(false);
          setTitleDraft(root.threadTitle ?? '');
        }}>{t('タイトル')}</button>} />
      {titleDraft !== null && <Sheet title={t('スレッドのタイトル')} onClose={() => { if (!savingTitle) setTitleDraft(null); }}>
        <form className="form thread-start" onSubmit={(event) => { event.preventDefault(); void saveTitle(); }}>
          <label className="field">
            {t('スレッドのタイトル')}
            <input value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)}
              disabled={savingTitle} placeholder={t('タイトル（なくてもOK）')} maxLength={100} />
          </label>
          {titleError && <p role="alert">{t('タイトルを保存できませんでした。')}</p>}
          <button className="btn primary block" type="submit" disabled={savingTitle}>{t('保存')}</button>
        </form>
      </Sheet>}
      {thread.length > 0 ? <>
        <div className="thread-viewport" ref={viewport} tabIndex={0} aria-label={t('会話のスレッド')}>
          {related.length > 0 && <section className="thread-related" aria-labelledby="thread-related-title">
            <h2 id="thread-related-title">{t('似た話題')} <span className="muted small">{t('{n}件', { n: related.length })}</span></h2>
            <ul className="thread-related-list">
              {related.map((entry) => <li key={entry.id}>
                <button className="thread-related-card" type="button" onClick={() => go('/thread/' + encodeURIComponent(entry.id))}>
                  <strong>{entryLabel(entry) || t('（本文なし）')}</strong>
                  {entry.title?.trim() && entry.text.trim() && <span>{entry.text}</span>}
                </button>
              </li>)}
            </ul>
          </section>}
          <ThreadTimeline entries={thread} people={people} currentId={id} onOpen={(entryId) => go('/edit/' + encodeURIComponent(entryId))} />
        </div>
        <div className="thread-footer form">
          <button className="btn primary block" onClick={() => go('/new?previous=' + encodeURIComponent(id) + '&thread=1')}>{t('続きの話題を書く')}</button>
          <button className="link small-link" type="button" onClick={() => setAttaching(true)}>{t('保存済みの話題を続きにつなぐ')}</button>
        </div>
        {attaching && <Sheet title={t('保存済みの話題を続きにつなぐ')} onClose={() => setAttaching(false)}>
          <div className="thread-start">
            <ThreadTopicPicker label={t('続きにする話題を検索')} exclude={excluded} unlinked
              onPick={(entry) => {
                setAttaching(false);
                go('/edit/' + encodeURIComponent(entry.id) + '?previous=' + encodeURIComponent(id) + '&thread=1');
              }} />
          </div>
        </Sheet>}
      </> : <p className="empty">{t('元の話題が見つかりません。')}</p>}
    </div>
  );
}

export function PersonConversation({ entries, people }: { entries: Entry[]; people: Person[] }) {
  const chronological = useMemo(() => sortEntriesBy(entries, 'oldest'), [entries]);
  const [limit, more] = useIncremental(chronological.length);
  return <>
    {chronological.length > limit && <button className="link small-link" type="button" onClick={more}>{t("以前の話題を表示")}</button>}
    <ThreadTimeline entries={chronological.slice(-limit)} people={people}
      onOpen={(id) => go('/edit/' + encodeURIComponent(id))} />
  </>;
}

function ThreadTimeline({ entries, people, currentId, onOpen }: {
  entries: ThreadMessage[];
  people: Person[];
  currentId?: ID;
  onOpen?: (id: ID) => void;
}) {
  const threadById = new Map(entries.map((entry) => [entry.id, entry]));
  const personById = new Map(people.map(({ id, name }) => [id, name]));

  return <ol className="thread-timeline">
    {entries.map((entry, index) => {
      const prior = entries[index - 1];
      const parent = entry.previousEntryId ? threadById.get(entry.previousEntryId) : undefined;
      const current = currentId === entry.id;
      const own = entry.speaker?.kind === 'self';
      const name = own ? t('自分') : (entry.speaker?.kind === 'person' ? personById.get(entry.speaker.id) : undefined) ?? t('話した人は未設定');
      return <li key={entry.id}>
        {prior?.talkedOn !== entry.talkedOn && <p className="thread-divider"><time dateTime={entry.talkedOn}>{formatDate(entry.talkedOn)}</time></p>}
        {parent && prior?.id !== parent.id && (
          <p className="thread-divider">{t('前の話題：{name}', { name: entryLabel(parent) })}</p>
        )}
        {entry.previousReply?.trim() && (
          <div className="thread-message">
            <span className="thread-speaker">{t('相手の返信')}</span>
            <div className="thread-bubble"><p>{entry.previousReply}</p></div>
          </div>
        )}
        <div className={own ? 'thread-message own' : 'thread-message'} aria-current={current || undefined}>
          <span className="thread-speaker">{name}{current && <span className="thread-current">{t('開いている話題')}</span>}</span>
          <div className="thread-bubble">
            {entry.title?.trim() && <strong>{entry.title}</strong>}
            {entry.text.trim() && <p>{entry.text}</p>}
            {!entry.text.trim() && !entry.title?.trim() && <p className="muted">{t('（本文なし）')}</p>}
          </div>
          {onOpen && <button className="link small-link thread-open" type="button" onClick={() => onOpen(entry.id)}
            aria-label={t('「{name}」を開く', { name: entryLabel(entry) || t('（本文なし）') })}>
            {t('話題を開く')}
          </button>}
        </div>
      </li>;
    })}
  </ol>;
}
