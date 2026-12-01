import { useEffect, useMemo, useRef, useState } from 'react';
import { conversationThread, threadDescendants } from '../core/conversationThread';
import { normalize } from '../core/search';
import { entryLabel, type Entry, type ID, type Person } from '../core/types';
import { t } from '../i18n';
import { Header } from './components';
import { back, formatDate, go, useData } from './hooks';

type ThreadMessage = Pick<Entry, 'id' | 'title' | 'text' | 'speaker' | 'talkedOn' | 'previousEntryId' | 'previousReply'>;
type ThreadDraft = Pick<ThreadMessage, 'title' | 'text' | 'speaker' | 'talkedOn'>;

export function EntryThread({ entries, people, id, previousId, previousReply, draft, onPrevious, onReply, onNavigate }: {
  entries: Entry[];
  people: Person[];
  id?: ID;
  previousId: ID | null;
  previousReply: string;
  draft: ThreadDraft;
  onPrevious: (id: ID | null) => void;
  onReply: (reply: string) => void;
  onNavigate: (to: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState(Boolean(previousId && !id));
  const [query, setQuery] = useState('');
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
  const matches = useMemo(() => {
    if (!choosing) return [];
    const keyword = normalize(query);
    return entries.filter((entry) => !blocked.has(entry.id) && (!keyword || normalize(`${entry.title ?? ''} ${entry.text}`).includes(keyword)))
      .sort((a, b) => b.talkedOn.localeCompare(a.talkedOn) || b.createdAt - a.createdAt);
  }, [entries, blocked, choosing, query]);

  return (
    <section className={editing ? 'panel form entry-thread' : 'entry-thread'} aria-label={t('会話のスレッド')}>
      <div className="entry-thread-actions">
        {id && showThread && <button type="button" className="link small-link thread-entry-link" onClick={() => onNavigate('/thread/' + encodeURIComponent(id))}>{t('スレッドを見る')}</button>}
        {id && <button type="button" className="link small-link" onClick={() => onNavigate('/new?previous=' + encodeURIComponent(id))}>{t('続きの話題を書く')}</button>}
        {(entries.length > (id ? 1 : 0) || previousId) && <button type="button" className="link small-link" aria-expanded={editing}
          onClick={() => { setEditing(!editing); setChoosing(!editing && !previousId); }}>
          {previousId ? t('つながりを編集') : t('前の話題をつなぐ')}
        </button>}
      </div>
      {showThread && editing && <ThreadTimeline entries={preview} people={people} currentId={draftId} />}
      {editing && <div className="entry-thread-actions">
        <button type="button" className="link small-link" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          {previous ? t('前の話題を変更') : t('前の話題を選ぶ')}
        </button>
        {previous && <span className="muted small">{entryLabel(previous)}</span>}
        {previousId && <button type="button" className="link small-link" onClick={() => { onPrevious(null); }}>{t('紐づけを外す')}</button>}
      </div>}
      {choosing && (
        <div className="field">
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t('前の話題を検索')} placeholder={t('前の話題を検索')} />
          <ul className="rows entry-thread-options">
            {matches.slice(0, 20).map((entry) => (
              <li key={entry.id}><button type="button" className="link" onClick={() => {
                onPrevious(entry.id);
                setChoosing(false);
                setQuery('');
              }}>{entryLabel(entry)}</button></li>
            ))}
          </ul>
          {matches.length === 0 && <p className="muted small">{t('該当なし')}</p>}
          {matches.length > 20 && <p className="muted small">{t('検索して話題を絞り込んでください')}</p>}
        </div>
      )}
      {editing && (previousId || previousReply) && (
        <label className="field">
          {t('相手の返信（任意）')}
          <textarea className="textarea memo-field" rows={2} value={previousReply} onChange={(event) => onReply(event.target.value)} />
        </label>
      )}
    </section>
  );
}

export function ThreadListScreen() {
  const { entries } = useData();
  const threads = useMemo(() => {
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    const groups = new Map<ID, { root: Entry; recent: Entry; count: number }>();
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
      if (!group) groups.set(root.id, { root, recent: entry, count: 1 });
      else {
        group.count += 1;
        if (entry.talkedOn > group.recent.talkedOn ||
          (entry.talkedOn === group.recent.talkedOn && entry.createdAt > group.recent.createdAt)) group.recent = entry;
      }
    }
    return [...groups.values()].filter(({ count }) => count > 1)
      .sort((a, b) => b.recent.talkedOn.localeCompare(a.recent.talkedOn) || b.recent.createdAt - a.recent.createdAt);
  }, [entries]);
  return <div className="screen">
    <Header title={t('スレッド一覧')} left={<button className="link" type="button" onClick={() => back('/')}>{t('‹ 戻る')}</button>} />
    {threads.length ? <ul className="rows thread-index">
      {threads.map(({ root, recent, count }) => <li key={root.id}>
        <button className="row-item" type="button" onClick={() => go('/thread/' + encodeURIComponent(recent.id))}>
          <span className="name">{entryLabel(root)}</span>
          <span className="sub">{t('{n}件', { n: count })} · {formatDate(recent.talkedOn)}</span>
          <span className="chev" aria-hidden="true">›</span>
        </button>
      </li>)}
    </ul> : <p className="empty">{t('つながっている話題はまだありません。')}</p>}
  </div>;
}

export function ThreadScreen({ id }: { id: ID }) {
  const { entries, people } = useData();
  const thread = useMemo(() => conversationThread(entries, id), [entries, id]);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = viewport.current;
    const current = panel?.querySelector<HTMLElement>('[aria-current="true"]');
    if (panel && current) panel.scrollTop += current.getBoundingClientRect().top - panel.getBoundingClientRect().top - 110;
  }, [id, thread.length]);

  return (
    <div className="screen thread-screen">
      <Header title={t('会話のスレッド')} left={<button className="link" onClick={() => back('/edit/' + encodeURIComponent(id))}>{t('‹ 戻る')}</button>} />
      {thread.length > 0 ? <>
        <div className="thread-viewport" ref={viewport} tabIndex={0} aria-label={t('会話のスレッド')}>
          <ThreadTimeline entries={thread} people={people} currentId={id} onOpen={(entryId) => go('/edit/' + encodeURIComponent(entryId))} />
        </div>
        <div className="thread-footer">
          <button className="btn primary block" onClick={() => go('/new?previous=' + encodeURIComponent(id))}>{t('続きの話題を書く')}</button>
        </div>
      </> : <p className="empty">{t('元の話題が見つかりません。')}</p>}
    </div>
  );
}

function ThreadTimeline({ entries, people, currentId, onOpen }: {
  entries: ThreadMessage[];
  people: Person[];
  currentId: ID;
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
        {parent && entry.previousReply?.trim() && (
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
