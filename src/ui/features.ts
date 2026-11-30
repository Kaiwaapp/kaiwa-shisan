import { CHAT_AI_LABEL } from './aiTools';
// 設定 > 機能とカスタマイズ のオンオフ。オフにしても画面に出さないだけで、データは消さない。
// 端末ごとの表示設定なので localStorage に置く(バックアップには含めない)。
import { useSyncExternalStore } from 'react';

export interface Features {
  /** フォルダ(オフなら一覧はフォルダなしで全件を並べる) */
  folders: boolean;
  /** お気に入り(☆) */
  favorites: boolean;
  /** 人のグループ */
  groups: boolean;
  /** 話題の相手・タグの下に出す直近の候補 */
  recent: boolean;
  /** 話題の中から新規追加した人・タグの読み仮名欄 */
  entryReadingFields: boolean;
  /** 話題のタイトル欄 */
  title: boolean;
  /** 話題のメモ欄(本文とは別の覚え書き) */
  memo: boolean;
  /** 一覧・編集画面のコピーボタン */
  copy: boolean;
  /** 話題への画像の添付 */
  images: boolean;
  /** 設定の「他のアプリから取り込む」 */
  import: boolean;
  voiceInput: boolean;
  replyShortcut: boolean;
  consultTab: boolean;
  replyDemo: boolean;
  calendarHistory: boolean;
  pressHint: boolean;
  /** 人のプロフィール(年齢・仕事・趣味など) */
  profile: boolean;
  /** 人の関係(友達・家族など)と、人タブの関係での絞り込み */
  relations: boolean;
  /** 話題の保存ボタンを押したあと、一覧に戻らず編集画面に留まる(保存ボタンの長押しでも選べる) */
  stayAfterSave: boolean;
  /** 話題の編集画面で、保存せずに戻るときの確認 */
  confirmDiscard: boolean;
  /** 人: 名前に入力した文字(変換前のかな)から読み仮名を作る。設定画面の「人」の欄に出す */
  readingPerson: boolean;
  /** タグ: 名前に入力した文字から読み仮名を作る。設定画面の「タグ」の欄に出す */
  readingTopic: boolean;
  /** タグ: タグタブに「おすすめのタグから登録」の案内を出す(案内の「今後表示しない」でオフになる) */
  presetHint: boolean;
  /** 予定(予定タブと人ごとの予定) */
  schedule: boolean;
  /** 話題タブの一番上に今日・明日の予定を出す */
  scheduleToday: boolean;
  /** ToDoリスト(予定タブのToDoと、人の画面のToDo欄) */
  todo: boolean;
  /** 有料機能(将来は月額課金): バナー広告を出さない。今は誰でも切り替えられる。設定画面の「有料機能」の欄に出す */
  noAds: boolean;
}

export const FEATURE_KEYS = ['folders', 'favorites', 'groups', 'recent', 'title', 'memo', 'copy', 'images', 'import', 'profile', 'relations', 'confirmDiscard', 'presetHint', 'schedule', 'scheduleToday', 'todo', 'consultTab'] as const;

/** 設定 > 機能とカスタマイズ の並び。機能のグループごとに折りたためる。新しい設定は当てはまるグループに足す */
export const FEATURE_GROUPS: { key: string; title: string; items: (keyof Features)[] }[] = [
  { key: 'entry', title: '話題', items: ['title', 'memo', 'images', 'copy', 'recent', 'entryReadingFields', 'stayAfterSave', 'voiceInput', 'replyShortcut', 'replyDemo'] },
  { key: 'person', title: '人', items: ['readingPerson', 'relations', 'groups', 'profile'] },
  { key: 'topic', title: 'タグ', items: ['readingTopic', 'presetHint'] },
  { key: 'schedule', title: '予定', items: ['schedule', 'scheduleToday', 'todo', 'calendarHistory'] },
  { key: 'common', title: '全体', items: ['folders', 'favorites', 'consultTab', 'import', 'confirmDiscard', 'pressHint'] },
];

/** 設定画面に出す名前と説明(表示時に t() を通す) */
export const FEATURE_LABELS: Record<keyof Features, { label: string; note: string }> = {
  folders: { label: 'フォルダ', note: 'オフにすると、話題・人・タグをフォルダに分けずに全部並べます' },
  favorites: { label: 'お気に入り', note: '☆ボタンと★のお気に入り一覧' },
  groups: { label: 'グループ', note: '人のグループと、話題の相手を「グループから」選ぶ機能' },
  entryReadingFields: { label: '読み仮名の入力欄を表示', note: '話題から新しく追加する人・タグの読み仮名を入力できます' },
  recent: { label: '直近の候補', note: '話題の相手・タグの入力欄の下に、入力しなくても候補を出す' },
  title: { label: '話題のタイトル', note: '話題の編集画面のタイトル欄' },
  memo: { label: '話題のメモ', note: '話題の本文とは別に、相手の反応などを書いておく欄' },
  copy: { label: 'コピーボタン', note: '一覧と話題を開いた画面のコピーボタン' },
  images: { label: '画像の添付', note: '話題に写真やスクショを添付する機能' },
  voiceInput: { label: '記録の音声入力', note: '話題の本文の下に音声入力を表示する' },
  replyShortcut: { label: CHAT_AI_LABEL, note: '話題一覧に、チャットAIへの返信相談や保存を始めるボタンを表示する' },
  consultTab: { label: 'AIタブ', note: '下のメニューに、返信・話題検索・会話練習・録音の文字起こし・アプリ外でのAI活用をまとめた「AI」を表示する' },
  replyDemo: { label: 'AIチャットのお試し小窓', note: '話題の記録画面にAIチャットのお試しボタンを表示する' },
  calendarHistory: { label: 'カレンダーに話題の履歴を表示', note: 'カレンダーの日付を選ぶと、その日に話した記録を表示する' },
  pressHint: { label: '長押し操作の案内', note: 'まだ確認していない場合、一覧に長押し操作の案内を表示する' },
  import: { label: '他のアプリから取り込む', note: '設定の取り込みの項目' },
  relations: { label: '関係', note: '人に友達・家族などの関係を付けて、人タブで絞り込む' },
  profile: { label: '人のプロフィール', note: '人の画面の年齢・仕事・趣味などの欄' },
  readingPerson: { label: '人の名前に入力した文字から読み仮名を作る', note: '日本語で入力したときの変換前のかなを、新しく作るときの読み仮名に入れます（検索用）。' },
  readingTopic: { label: 'タグに入力した文字から読み仮名を作る', note: '日本語で入力したときの変換前のかなを、新しく作るときの読み仮名に入れます（検索用）。' },
  presetHint: { label: 'おすすめのタグの案内', note: 'タグタブに、用意したタグリストから登録する案内を出す' },
  schedule: { label: '予定', note: '予定タブと、人の画面の予定欄。予定に人を紐づけて、カレンダーやリストで見られます' },
  scheduleToday: { label: '予定タブに今日・明日の件数を表示', note: '今日・明日の予定と、期限が明日まで（過ぎたものも）のToDoがあるとき、予定タブのアイコンに赤い数字を出す' },
  todo: { label: 'ToDoリスト', note: '予定タブのToDoと、人の画面のToDo欄。人を紐づけたり期限を付けたりできます' },
  noAds: { label: 'バナー広告を表示しない', note: '画面下のバナー広告を消します。' },
  stayAfterSave: { label: '保存後もこの画面に留まる', note: '話題の保存ボタンを押したあと、一覧に戻らずに続けて書けます。保存ボタンの長押しでも、その都度選べます' },
  confirmDiscard: { label: '保存せずに戻るときの確認', note: '話題・人・タグ・予定などを入力・変更したまま戻るとき、保存されないことを確認する' },
};

const KEY = 'kaiwa-shisan:features';
export const DEFAULT_FEATURES: Features = { folders: false, favorites: true, groups: true, recent: true, entryReadingFields: true, title: true, memo: true, copy: true, images: true, import: true, voiceInput: true, replyShortcut: true, consultTab: true, replyDemo: true, calendarHistory: true, pressHint: true, profile: true, relations: true, confirmDiscard: true, stayAfterSave: false, readingPerson: false, readingTopic: false, presetHint: true, schedule: true, scheduleToday: true, todo: true, noAds: false };

const load = (): Features => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_FEATURES, ...JSON.parse(raw) } : { ...DEFAULT_FEATURES };
  } catch {
    return { ...DEFAULT_FEATURES };
  }
};

let current = load();
const listeners = new Set<() => void>();

export const getFeatures = () => current;

export function setFeature(key: keyof Features, on: boolean) {
  current = { ...current, [key]: on };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* 保存できない環境では今回だけ反映 */ }
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

export const useFeatures = () => useSyncExternalStore(subscribe, getFeatures);
