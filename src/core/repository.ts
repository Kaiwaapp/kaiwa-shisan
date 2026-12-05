import type { AppData, Entry, EntryImage, Folder, Group, Person, ScheduleEvent, Todo, Topic, ID, TagSource } from './types';

import type { VoiceJob } from './voiceTypes';

export type DeleteCategory = keyof AppData | 'trash' | 'voiceJobs';
export type DeletionSelection = Partial<Record<DeleteCategory, readonly ID[]>>;

/**
 * 保存先の抽象。Webは IndexedDB、将来のネイティブ版は SQLite 実装に差し替える。
 * 同期(課金機能)もこのインターフェースの裏側に足す想定。
 */
export interface Repository {
  listVoiceJobs(): Promise<VoiceJob[]>;
  addVoiceJobs(jobs: VoiceJob[]): Promise<void>;
  updateVoiceJob(job: VoiceJob): Promise<boolean>;
  deleteVoiceJob(id: ID): Promise<void>;
  commitVoiceJob(id: ID, entry: Entry): Promise<boolean>;
  loadAll(): Promise<AppData>;
  putPerson(p: Person): Promise<void>;
  deletePerson(id: ID): Promise<void>;
  putTopic(t: Topic): Promise<void>;
  deleteTopic(id: ID): Promise<void>;
  addEntryPerson(personId: ID, entryIds: readonly ID[]): Promise<Entry[]>;
  addEntryTags(tags: ReadonlyMap<ID, readonly ID[]>, source: TagSource): Promise<Entry[]>;
  putEntry(e: Entry, relatedEntryIds?: readonly ID[]): Promise<Entry[] | void>;
  putFolder(f: Folder): Promise<void>;
  deleteFolder(id: ID): Promise<void>;
  putGroup(g: Group): Promise<void>;
  deleteGroup(id: ID): Promise<void>;
  deleteEntry(id: ID): Promise<void>;
  putEvent(e: ScheduleEvent): Promise<void>;
  addCalendarEvents(events: ScheduleEvent[]): Promise<ScheduleEvent[]>;
  deleteEvent(id: ID): Promise<void>;
  putTodo(t: Todo): Promise<void>;
  deleteTodo(id: ID): Promise<void>;
  /** 添付画像。loadAll では読まず、使うときに1枚ずつ読む */
  putImage(img: EntryImage): Promise<void>;
  getImage(id: ID): Promise<EntryImage | undefined>;
  deleteImage(id: ID): Promise<void>;
  /** 保存されている画像の id 一覧(いらない画像の掃除用) */
  imageIds(): Promise<ID[]>;
  /** 全データを置き換える(インポート用)。画像は対象外 */
  replaceAll(data: AppData): Promise<void>;
  /** 記録と添付画像を1つのトランザクションで削除する */
  clearAll(): Promise<void>;
  clearSelected(selection: DeletionSelection): Promise<AppData>;
}
