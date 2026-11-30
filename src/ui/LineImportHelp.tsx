import { t } from '../i18n';
import "./import.css";

export function LineImportHelp({ peopleOnly = false }: { peopleOnly?: boolean }) {
  return <details className="howto">
    <summary>{t('LINEのトーク履歴を保存して取り込む手順')}</summary>
    <ol className="import-steps">
      <li>{t('LINEの「トーク」から、取り込みたい相手やグループのトーク画面を開きます。')}</li>
      <li>{t('トーク画面の右上にある「≡」を押し、「設定」→「トーク履歴を送信」を選びます。')}</li>
      <li>
        {t('共有メニューで、あとから見つけやすい場所に .txt ファイルを保存します。')}
        <ul>
          <li>{t('iPhone：「ファイルに保存」を選び、「このiPhone内」などのフォルダを開いて「保存」を押します。')}</li>
          <li>{t('Android：共有先からファイルを保存できるアプリを選びます。表示される保存先は端末によって異なります。')}</li>
        </ul>
      </li>
      {peopleOnly ? <>
        <li>{t('この画面に戻り、「LINEのトーク履歴ファイルを選ぶ」で保存した .txt ファイルを開きます。')}</li>
        <li>{t('登録したい相手だけにチェックを付け、「登録する」を押します。')}</li>
      </> : <>
        <li>{t('この画面に戻り、「ファイルを選ぶ（.txt）」を押します。保存した場所からファイルを選び、「読み込んで確認する」を押します。')}</li>
        <li>{t('LINEでの自分の表示名を選び、残す会話にチェックを付けて、画面下の取り込みボタンを押します。')}</li>
      </>}
    </ol>
    <a className="small-link" href="https://help.line.me/line/smartphone?contentId=20007388&amp;lang=ja" target="_blank" rel="noreferrer">
      {t('LINE公式の書き出し手順')}
    </a>
  </details>;
}
