import type { Entry, ID } from './types';

const compareEntries = (a: Entry, b: Entry) =>
  a.talkedOn.localeCompare(b.talkedOn) || a.createdAt - b.createdAt;

export function conversationThread(entries: Entry[], id: ID): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const current = byId.get(id);
  if (!current) return [];
  let root = current;
  const ancestors = new Set([id]);
  while (root.previousEntryId) {
    const previous = byId.get(root.previousEntryId);
    if (!previous || ancestors.has(previous.id)) break;
    root = previous;
    ancestors.add(root.id);
  }

  const children = new Map<ID, Entry[]>();
  for (const entry of entries) {
    if (!entry.previousEntryId || !byId.has(entry.previousEntryId)) continue;
    const siblings = children.get(entry.previousEntryId) ?? [];
    siblings.push(entry);
    children.set(entry.previousEntryId, siblings);
  }

  const result: Entry[] = [];
  const seen = new Set<ID>();
  const pending = [root];
  while (pending.length) {
    const next = pending.pop()!;
    if (seen.has(next.id)) continue;
    seen.add(next.id);
    result.push(next);
    const following = children.get(next.id);
    if (following) pending.push(...following.sort(compareEntries).reverse());
  }
  return result;
}

export function threadDescendants(entries: Entry[], id: ID): Set<ID> {
  const children = new Map<ID, ID[]>();
  for (const entry of entries) {
    if (!entry.previousEntryId) continue;
    const following = children.get(entry.previousEntryId) ?? [];
    following.push(entry.id);
    children.set(entry.previousEntryId, following);
  }
  const seen = new Set<ID>();
  const pending = [id];
  while (pending.length) {
    const next = pending.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    pending.push(...(children.get(next) ?? []));
  }
  return seen;
}
