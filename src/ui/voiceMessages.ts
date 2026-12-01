import type { VoicePhase } from '../core/voiceQueue';
import type { VoiceFailure } from '../core/voiceTypes';
import { t } from '../i18n';

export const voiceFailures: Record<VoiceFailure, string> = {
  external: '外部の文字起こしに失敗しました。通信状況とOpenAI APIの利用状況を確認してください。',
  'external-auth': 'OpenAI APIキーを確認してください。',
  'external-size': '外部で文字起こしする音声は25MB以下にしてください。',
  audio: 'この録音を読み込めません。M4A・MP3・WAVなどの音声ファイルを選んでください。',
  duration: '10分を超える録音は、短く分けてから追加してください。',
  model: '文字起こしモデルを準備できませんでした。通信やブラウザの空き容量を確認してください。',
  recognition: '文字起こしに失敗しました。短く分けるか、もう一度お試しください。',
  empty: '音声から文章を見つけられませんでした。',
  save: '話題に保存できませんでした。内容を確認して保存してください。',
  quality: '言語が合わないか、同じ文の繰り返しが多いため文字起こしを止めました。録音の言語を確認して再試行してください。',
};

export function voiceStatus(progress: VoicePhase) {
  if (progress.phase === 'polishing') return progress.percent !== undefined && progress.percent < 100
    ? t('文章を整えるAIを準備中（{n}%）', { n: progress.percent }) : t('文字起こしを整えています…');
  return progress.phase === 'model' && progress.percent !== undefined
    ? t('文字起こしモデルを取得中（{n}%）', { n: progress.percent })
    : t(progress.phase === 'model' ? '文字起こしモデルを準備中…' : progress.phase === 'decoding' ? '音声を読み込み中…' : '文字起こし中…');
}
