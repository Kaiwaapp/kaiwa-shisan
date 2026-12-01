import { useState } from 'react';
import { t } from '../i18n';
import { makePreparationPrompt, preparationTargets, type PreparationTarget } from './aiPreparation';
import { downloadFile } from './backupUi';
import { ChoiceField } from './ChoiceField';
import { Header } from './components';
import { back, go, useData, usePref } from './hooks';
import { copyText } from './interact';
import './import.css';

export default function AiPreparationScreen() {
  const data = useData();
  const [target, setTarget] = usePref<PreparationTarget>('ai-preparation:target', 'settings');
  const [goal, setGoal] = useState('');
  const [includeSettings, setIncludeSettings] = useState(false);
  const [includeChoices, setIncludeChoices] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [error, setError] = useState(false);
  const buildPrompt = () => makePreparationPrompt(target, goal,
    target === 'settings' && includeSettings ? localStorage : undefined,
    target !== 'settings' && includeChoices ? data : undefined);
  const writeFile = () => {
    try {
      downloadFile(new File([buildPrompt()], 'kaiwa-ai-request.txt', { type: 'text/plain;charset=utf-8' }));
      setError(false);
    } catch {
      setError(true);
    }
  };

  return <div className="screen">
    <Header title={t('外部AIへの依頼文')} left={<button className="link" onClick={() => back('/settings')}>{t('‹ 戻る')}</button>} />
    <div className="form">
      <p className="muted small">{t('アプリの項目一覧を使って、ChatGPTなどに設定の見直しや登録内容の整理を頼めます。依頼文はコピーするか、ファイルで渡せます。')}</p>
      <ChoiceField label={t('整理するもの')} value={target} options={preparationTargets()} onChange={(value) => {
        setTarget(value);
        setIncludeSettings(false);
        setIncludeChoices(false);
      }} />
      <label className="field">
        {t('やりたいこと（任意）')}
        <textarea className="textarea" rows={3} value={goal} onChange={(event) => setGoal(event.target.value)}
          placeholder={t(target === 'settings' ? '例：話題を記録する画面をシンプルにしたい' : '例：会話メモから、話題と登録するタグを整理したい')} />
      </label>
      {target === 'settings' ? <label className="toggle">
        <input type="checkbox" checked={includeSettings} onChange={(event) => setIncludeSettings(event.target.checked)} />
        <span>{t('現在の設定も含める（文体の例文・書き方の好みを含む場合があります）')}</span>
      </label> : <label className="toggle">
        <input type="checkbox" checked={includeChoices} onChange={(event) => setIncludeChoices(event.target.checked)} />
        <span>{t('登録済みの名前や分類も候補として含める')}</span>
      </label>}
      <p className="muted small">{t('会話本文・録音・画像・APIキーはアプリから依頼文に含めません。コピーした内容は自分で外部AIに送ってください。')}</p>
      <div className="consult-actions">
        <button className="btn small primary" type="button" onClick={(event) => copyText(buildPrompt(), event.currentTarget)}>{t('依頼文をコピー')}</button>
        <button className="btn small" type="button" onClick={writeFile}>{t('依頼文をファイルで保存')}</button>
      </div>
      <details className="howto" onToggle={(event) => setShowPreview(event.currentTarget.open)}>
        <summary className="link">{t('依頼文を見る')}</summary>
        {showPreview && <pre className="reply-prompt-text">{buildPrompt()}</pre>}
      </details>
      <section className="panel form">
        <h2>{t('AIの回答を反映する')}</h2>
        {(target === 'entry' || target === 'all') && <>
          <p className="muted small">{t('話題は、AIが返したJSONをコピーして取り込みます。確認画面で内容を直し、残したい話題を選んで保存できます。')}</p>
          <button className="link small-link" type="button" onClick={() => go('/import/prepared-topics')}>{t('話題の取り込みを開く')}</button>
        </>}
        {(target === 'person' || target === 'all') && <>
          <p className="muted small">{t('人は、AIが返した名前の一覧をコピーして貼り付けます。名前以外の項目は登録後に人の詳細で入力します。')}</p>
          <button className="link small-link" type="button" onClick={() => go('/import/people')}>{t('人の取り込みを開く')}</button>
        </>}
        {target === 'settings' && <p className="muted small">{t('AIが提案した項目と値を見ながら、会話のネタ帳の「設定」で変更します。')}</p>}
        {target !== 'settings' && target !== 'entry' && target !== 'person' && <p className="muted small">
          {t('タグを単独で作る場合や、予定・ToDo・グループ・フォルダは、AIの回答を見ながらアプリの追加画面で登録します。')}
        </p>}
      </section>
      {error && <p className="ai-msg error" role="alert">{t('ファイルを保存できませんでした。')}</p>}
    </div>
  </div>;
}
