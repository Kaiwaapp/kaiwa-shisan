import { entryHasPerson, type ID, type TagSource } from './types';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { appleWebKit } from './appleWebkit';
import type { VoiceJob } from './voiceTypes';
import type { Repository } from './repository';
import type { AppData, Entry, EntryImage, Folder, Group, Person, ScheduleEvent, Todo, Topic } from './types';

type StoredVoiceJob = Omit<VoiceJob, 'audio'> & {
  audio?: Blob | { bytes: ArrayBuffer; type: string; name?: string; lastModified?: number };
};

async function storeVoiceAudio(job: VoiceJob): Promise<StoredVoiceJob> {
  const { audio } = job;
  if (!audio || typeof navigator === 'undefined' || !appleWebKit(navigator.userAgent)) return job;
  // Store the bytes directly because WebKit can fail to persist file-picker blobs.
  const file = audio instanceof File ? { name: audio.name, lastModified: audio.lastModified } : {};
  return { ...job, audio: { bytes: await audio.arrayBuffer(), type: audio.type, ...file } };
}

interface Schema extends DBSchema {
  people: { key: string; value: Person };
  topics: { key: string; value: Topic };
  entries: { key: string; value: Entry };
  folders: { key: string; value: Folder };
  groups: { key: string; value: Group };
  events: { key: string; value: ScheduleEvent };
  todos: { key: string; value: Todo };
  /** 添付画像。loadAll では読まない(一覧の読み込みを重くしないため) */
  images: { key: string; value: EntryImage };
  voiceJobs: { key: string; value: StoredVoiceJob };
}

const STORES = ['people', 'topics', 'entries', 'folders', 'groups', 'events', 'todos'] as const;
const ALL_STORES = [...STORES, 'images', 'voiceJobs'] as const;

/**
 * 開く処理が返ってこないときに、並行して開き直すまでの待ち時間(ミリ秒)。
 * iOSでは最初の1回目だけ返ってこないことがあり、2回目以降はすぐ開けるので、短い間隔で重ねて開く
 */
const HEDGE_DELAYS_MS = [250, 600, 1200, 2500];
/** これだけ待っても開けなければ失敗とする(呼び出し側で再試行) */
const OPEN_TIMEOUT_MS = 6000;
/**
 * 1件の書き込みがこれだけ待っても終わらなければ、接続が切れているとみなして開き直す。
 * iOSではアプリを裏に回して戻ると、接続が切れたまま put が返ってこないことがあり、
 * そのままだと保存ボタンが押せないままになる
 */
const WRITE_TIMEOUT_MS = 3000;

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IndexedDB timeout')), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });

/**
 * iOS(Safari・ホーム画面のPWA)では、起動直後に IndexedDB が
 * 「開くのが終わらない」「接続が切れている(Connection to Indexed Database server lost)」
 * ことがある。そのため接続は使う時に開き、返ってこなければ少しずつ間をあけて並行で開き直し、
 * 最初に開けたものを使う。失敗・切断したら捨てて開き直す。
 */
export class IdbRepository implements Repository {
  private conn: Promise<IDBPDatabase<Schema>> | null = null;

  constructor(private name = 'kaiwa-shisan') {}

  private openOnce(onLost: () => void): Promise<IDBPDatabase<Schema>> {
    return openDB<Schema>(this.name, 7, {
      upgrade(db) {
        for (const s of ALL_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      },
      terminated: onLost,
    });
  }

  private open(): Promise<IDBPDatabase<Schema>> {
    if (this.conn) return this.conn;
    const reset = () => { if (this.conn === p) this.conn = null; };
    const p = withTimeout(new Promise<IDBPDatabase<Schema>>((resolve, reject) => {
      let won: IDBPDatabase<Schema> | null = null;
      let pending = 0;
      let lastErr: unknown;
      const timers: ReturnType<typeof setTimeout>[] = [];
      let done = false;
      const attempt = () => {
        pending++;
        // iOSの固まりは indexedDB.databases() を呼ぶと抜けることがある(WebKitの既知の不具合への対処)
        try { void indexedDB.databases?.().catch(() => {}); } catch { /* noop */ }
        this.openOnce(reset).then((db) => {
          pending--;
          if (won) { db.close(); return; } // 遅れて開けた分は閉じる
          won = db;
          for (const t of timers) clearTimeout(t);
          db.addEventListener('close', reset);
          db.addEventListener('versionchange', () => { db.close(); reset(); });
          resolve(db);
        }, (e) => {
          pending--;
          lastErr = e;
          if (!won && pending === 0 && timers.length === HEDGE_DELAYS_MS.length && done) reject(lastErr);
        });
      };
      attempt();
      HEDGE_DELAYS_MS.forEach((ms, i) => timers.push(setTimeout(() => {
        if (won) return;
        if (i === HEDGE_DELAYS_MS.length - 1) done = true;
        attempt();
      }, ms)));
    }), OPEN_TIMEOUT_MS);
    p.catch(reset);
    this.conn = p;
    return p;
  }

  /** 1件の書き込み。返ってこなければ時間切れにして、接続を作り直して書き直す(同じ内容なので2回書いても問題ない) */
  private write<T>(fn: (db: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    return this.run((db) => withTimeout(fn(db), WRITE_TIMEOUT_MS));
  }

  /** 1回失敗したら接続を作り直してもう1回だけ試す */
  private async run<T>(fn: (db: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    const first = this.open();
    try {
      return await fn(await first);
    } catch {
      if (this.conn === first) this.conn = null;
      first.then((db) => db.close()).catch(() => {});
      return fn(await this.open());
    }
  }

  loadAll(): Promise<AppData> {
    // 開けても読み出しが返ってこないことがあるので、時間切れなら接続を作り直して読み直す
    return this.run((db) => withTimeout(this.readAll(db), 3000));
  }

  private async readAll(db: IDBPDatabase<Schema>): Promise<AppData> {
    const [people, topics, entries, folders, groups, events, todos] = await Promise.all([
      db.getAll('people'),
      db.getAll('topics'),
      db.getAll('entries'),
      db.getAll('folders'),
      db.getAll('groups'),
      db.getAll('events'),
      db.getAll('todos'),
    ]);
    // v1のデータには folderId がないので補う
    return { people, topics, entries: entries.map((e) => ({ ...e, folderId: e.folderId ?? null })), folders: folders.map((f) => ({ ...f, parentId: f.parentId ?? null })), groups, events, todos };
  }

  async putPerson(p: Person) { await this.write((db) => db.put('people', p)); }
  async deletePerson(id: string) { await this.write((db) => db.delete('people', id)); }
  async putTopic(t: Topic) { await this.write((db) => db.put('topics', t)); }
  async deleteTopic(id: string) { await this.write((db) => db.delete('topics', id)); }
  async addEntryPerson(personId: ID, entryIds: readonly ID[]): Promise<Entry[]> {
    return this.write(async (db) => {
      const tx = db.transaction(['entries', 'people'], 'readwrite');
      const person = await tx.objectStore('people').get(personId);
      const entries = tx.objectStore('entries');
      const updated: Entry[] = [];
      const updatedAt = Date.now();
      if (person) {
        for (const id of new Set(entryIds)) {
          const entry = await entries.get(id);
          if (!entry || entry.deletedAt || entryHasPerson(entry, person)) continue;
          const next = { ...entry, updatedAt, personIds: [...entry.personIds, personId],
            excludedPersonIds: entry.excludedPersonIds?.filter((id) => id !== personId) };
          await entries.put(next);
          updated.push(next);
        }
      }
      await tx.done;
      return updated;
    });
  }

  async addEntryTags(tags: ReadonlyMap<ID, readonly ID[]>, source: TagSource): Promise<Entry[]> {
    return this.write(async (db) => {
      const tx = db.transaction(['entries', 'topics'], 'readwrite');
      const topics = new Set(await tx.objectStore('topics').getAllKeys());
      const entries = tx.objectStore('entries');
      const updated: Entry[] = [];
      const updatedAt = Date.now();
      for (const [id, tagIds] of tags) {
        const entry = await entries.get(id);
        if (!entry || entry.deletedAt) continue;
        const existing = new Set(entry.topics.map(({ topicId }) => topicId));
        const added = [...new Set(tagIds)].filter((tag) => topics.has(tag) && !existing.has(tag));
        if (!added.length) continue;
        const next = { ...entry, updatedAt, topics: [...entry.topics, ...added.map((topicId) => ({ topicId, source }))] };
        await entries.put(next);
        updated.push(next);
      }
      await tx.done;
      return updated;
    });
  }

  async putEntry(entry: Entry, relatedEntryIds?: readonly ID[]) {
    return this.write(async (db) => {
      const tx = db.transaction('entries', 'readwrite');
      const current = await tx.store.get(entry.id);
      const previous = new Set(current?.relatedEntryIds ?? []);
      if (relatedEntryIds === undefined) {
        const links = current ? current.relatedEntryIds : entry.relatedEntryIds;
        const next = { ...entry };
        if (links) next.relatedEntryIds = links;
        else delete next.relatedEntryIds;
        await tx.store.put(next);
        await tx.done;
        return [next];
      }
      const desired = new Set(relatedEntryIds.filter((id) => id !== entry.id));
      const updated: Entry[] = [];
      for (const id of new Set([...previous, ...desired])) {
        const peer = await tx.store.get(id);
        if (!peer || (peer.deletedAt && !previous.has(id))) {
          desired.delete(id);
          continue;
        }
        const links = new Set(peer.relatedEntryIds);
        if (links.has(entry.id) === desired.has(id)) continue;
        if (desired.has(id)) links.add(entry.id);
        else links.delete(entry.id);
        const next = { ...peer, relatedEntryIds: [...links], updatedAt: entry.updatedAt };
        await tx.store.put(next);
        updated.push(next);
      }
      const next = { ...entry, relatedEntryIds: [...desired] };
      await tx.store.put(next);
      await tx.done;
      return [next, ...updated];
    });
  }
  async deleteEntry(id: string) { await this.write((db) => db.delete('entries', id)); }
  async putFolder(f: Folder) { await this.write((db) => db.put('folders', f)); }
  async deleteFolder(id: string) { await this.write((db) => db.delete('folders', id)); }
  async putGroup(g: Group) { await this.write((db) => db.put('groups', g)); }
  async deleteGroup(id: string) { await this.write((db) => db.delete('groups', id)); }
  async putEvent(e: ScheduleEvent) { await this.write((db) => db.put('events', e)); }
  async deleteEvent(id: string) { await this.write((db) => db.delete('events', id)); }
  async putTodo(t: Todo) { await this.write((db) => db.put('todos', t)); }
  async deleteTodo(id: string) { await this.write((db) => db.delete('todos', id)); }

  async putImage(img: EntryImage) { await this.run((db) => db.put('images', img)); }
  getImage(id: string) { return this.run((db) => db.get('images', id)); }
  async deleteImage(id: string) { await this.run((db) => db.delete('images', id)); }
  imageIds() { return this.run((db) => db.getAllKeys('images')); }

  async listVoiceJobs(): Promise<VoiceJob[]> {
    const jobs = await this.run((db) => db.getAll('voiceJobs'));
    return jobs.map(({ audio, ...job }) => ({
      ...job,
      audio: !audio || audio instanceof Blob ? audio : audio.name
        ? new File([audio.bytes], audio.name, { type: audio.type, lastModified: audio.lastModified })
        : new Blob([audio.bytes], { type: audio.type }),
    }));
  }

  async addVoiceJobs(jobs: VoiceJob[]) {
    const records = await Promise.all(jobs.map(storeVoiceAudio));
    return this.write(async (db) => {
      const tx = db.transaction('voiceJobs', 'readwrite');
      await Promise.all([...records.map((job) => tx.store.put(job)), tx.done]);
    });
  }

  async updateVoiceJob(job: VoiceJob) {
    const record = await storeVoiceAudio(job);
    return this.write(async (db) => {
      const tx = db.transaction('voiceJobs', 'readwrite');
      const exists = !!await tx.store.getKey(job.id);
      if (exists) await tx.store.put(record);
      await tx.done;
      return exists;
    });
  }

  async deleteVoiceJob(id: string) { await this.write((db) => db.delete('voiceJobs', id)); }

  commitVoiceJob(id: string, entry: Entry) {
    return this.run(async (db) => {
      const tx = db.transaction(['voiceJobs', 'entries'], 'readwrite');
      const queue = tx.objectStore('voiceJobs');
      const job = await queue.get(id);
      if (!job?.transcript) return false;
      await Promise.all([tx.objectStore('entries').put(entry), queue.delete(id), tx.done]);
      return true;
    });
  }

  clearAll() {
    return this.run(async (db) => {
      const tx = db.transaction(ALL_STORES, 'readwrite');
      await Promise.all([...ALL_STORES.map((name) => tx.objectStore(name).clear()), tx.done]);
    });
  }

  replaceAll(data: AppData) {
    return this.run((db) => this.writeAll(db, data));
  }

  private async writeAll(db: IDBPDatabase<Schema>, data: AppData) {
    const tx = db.transaction(STORES, 'readwrite');
    await Promise.all(STORES.map((s) => tx.objectStore(s).clear()));
    for (const p of data.people) tx.objectStore('people').put(p);
    for (const t of data.topics) tx.objectStore('topics').put(t);
    for (const e of data.entries) tx.objectStore('entries').put(e);
    for (const f of data.folders) tx.objectStore('folders').put(f);
    for (const g of data.groups ?? []) tx.objectStore('groups').put(g);
    for (const ev of data.events ?? []) tx.objectStore('events').put(ev);
    for (const td of data.todos ?? []) tx.objectStore('todos').put(td);
    await tx.done;
  }
}
