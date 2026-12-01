import type { IconName } from './icons';

export const CHAT_AI_LABEL = 'アプリ外でAIを使う';

export const AI_TOOLS = [
  { id: 'reply', label: '返信を考える', detail: '相手のメッセージに合う返信案を作る', icon: 'reply' },
  { id: 'search', label: '保存済みの話題を探す', detail: '今の会話に使えそうな話題を見つける', icon: 'search' },
  { id: 'practice', label: '会話練習', detail: '保存した話題で、AIを相手に会話を練習する', icon: 'group' },
  { id: 'tags', label: 'AIでタグ候補を出す', detail: '話題を選んで候補を確認し、タグを付ける', icon: 'topic' },
  { id: 'ocr', label: '画像の文字を読み取る', detail: '画像から話題やプロフィールを作る', icon: 'image' },
  { id: 'voice', label: '録音の文字起こし', detail: '録音を文字にして話題に残す', icon: 'microphone' },
  { id: 'chat', label: CHAT_AI_LABEL, detail: '既存話題の検索依頼・返信案の取り込み', icon: 'external' },
] as const satisfies readonly { id: string; label: string; detail: string; icon: IconName }[];

export type AiTool = typeof AI_TOOLS[number]['id'];
