import { useMemo, useState } from 'react';
import { conversationThread, threadDescendants } from '../core/conversationThread';
import { normalize } from '../core/search';
import { entryLabel, type Entry, type ID, type Person } from '../core/types';
import { t } from '../i18n';

export function EntryThread({ entries, people, id, previousId, previousReply, onPrevious, onReply, onNavigate }: {
  entries: Entry[];
  people: Person[];
  id?: ID;
  previousId: ID | null;
  previousReply: string;
  onPrevious: (id: ID | null) => void;
  onReply: (reply: string) => void;
  onNavigate: (to: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const blocked = useMemo(() => id ? threadDescendants(entries, id) : new Set<ID>(), [entries, id]);
  const previous = entries.find((entry) => entry.id === previousId);
  const current = entries.find((entry) => entry.id === id);
  const attached = current && (current.previousEntryId ?? null) === previousId ? current : previous;
  const thread = useMemo(() => attached ? conversationThread(entries, attached.id) : [], [entries, attached]);
  const byThreadId = new Map(thread.map((entry) => [entry.id, entry]));
  const matches = useMemo(() => {
    if (!choosing) return [];
    const keyword = normalize(query);
    return entries.filter((entry) => !blocked.has(entry.id) && (!keyword || normalize(`${entry.title ?? ''} ${entry.text}`).includes(keyword)))
      .sort((a, b) => b.talkedOn.localeCompare(a.talkedOn) || b.createdAt - a.createdAt);
  }, [entries, blocked, choosing, query]);

  return (
    <section className="panel form entry-thread">
      <h2>{t('会話のスレッド')}</h2>
      {(thread.length > 1 || previous) && (
        <ol className="entry-thread-list">
          {thread.map((entry, index) => {
            const parent = entry.previousEntryId ? byThreadId.get(entry.previousEntryId) : undefined;
            const reply = entry.id === id ? previousReply : entry.previousReply;
            const label = entry.title?.trim() || entry.text;
            const speakerId = entry.speaker?.kind === 'person' ? entry.speaker.id : undefined;
            const speaker = entry.speaker?.kind === 'self' ? t('自分') : people.find(({ id }) => id === speakerId)?.name;
            return (
              <li key={entry.id}>
                {parent && parent.id !== thread[index - 1]?.id && (
                  <p className="muted small">{t('前の話題：{name}', { name: entryLabel(parent) })}</p>
                )}
                {reply && parent && (
                  <blockquote>
                    <span className="muted small">{t('相手の返信')}</span>
                    <p>{reply}</p>
                  </blockquote>
                )}
                <div className="entry-thread-message">
                  <span className="muted small">{index + 1}</span>
                  <div>
                    {speaker && <p className="muted small">{speaker}</p>}
                    {entry.id === id
                      ? <span aria-current="true">{label}</span>
                      : <button type="button" className="link" onClick={() => onNavigate('/edit/' + encodeURIComponent(entry.id))}>{label}</button>}
                    {entry.title?.trim() && entry.text && <p>{entry.text}</p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {previous && <p className="muted small">{t('前の話題：{name}', { name: entryLabel(previous) })}</p>}
      <div className="entry-thread-actions">
        <button type="button" className="link small-link" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          {previous ? t('前の話題を変更') : t('前の話題を選ぶ')}
        </button>
        {previousId && <button type="button" className="link small-link" onClick={() => onPrevious(null)}>{t('紐づけを外す')}</button>}
        {id && <button type="button" className="link small-link" onClick={() => onNavigate('/new?previous=' + encodeURIComponent(id))}>{t('続きの話題を書く')}</button>}
      </div>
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
      {(previousId || previousReply) && (
        <label className="field">
          {t('相手の返信（任意）')}
          <textarea className="textarea memo-field" rows={2} value={previousReply} onChange={(event) => onReply(event.target.value)} />
        </label>
      )}
    </section>
  );
}
