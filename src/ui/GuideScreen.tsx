import { CHAT_AI_LABEL } from './aiTools';
import { back, go } from './hooks';
import { copyText } from './interact';
import { Header } from './components';
import { useFeatures } from './features';
import { t } from '../i18n';

// 設定 > 操作ガイド。画面でできることを全部載せる(長押し・ドラッグなど見ただけでは分からない操作も)。
// 画像に番号を付け、番号ごとに短い説明。番号を付けきれない操作は「ほかにできること」に並べる。
// 画像は public/guide/ (見本データで撮った画面)。x,y は画像の中の位置(%)。
// 画面や機能を変えたら画像と番号の位置も撮り直し、ここにも書き足す。文言の英訳は en.ts へ。
// 開いたときだけ読み込む(App.tsx で lazy)。
type Spot = { x: number; y: number; text: string };
/** 長押し(やドラッグ)した後の画面。x,y は長押しした場所(%)で、そこに印を付ける */
type Hold = { img: string; x: number; y: number; text: string };
type Section = { key: string; img?: string; title: string; lead: string; spots?: Spot[]; more?: string[]; holds?: Hold[]; holdMore?: string[] };

const GUIDE: Section[] = [
  {
    key: 'entries', img: 'entries', title: '話題', lead: '話した内容を1件ずつためる画面',
    holds: [
      { img: 'hold-row', x: 46.7, y: 39.4, text: '話題を長押しすると、ピン留め・本文をコピー・フォルダへ移動・削除のメニューが出る' },
      { img: 'hold-dragfolder', x: 46.7, y: 51.7, text: '長押ししたまま動かして、フォルダに重ねるとそのフォルダへ移動' },
      { img: 'hold-folder', x: 46.3, y: 26, text: 'フォルダを長押しすると、名前の変更・移動・削除のメニューが出る' },
      { img: 'hold-fab', x: 88, y: 87.9, text: '＋を長押しすると、話題のほかに人・タグ・フォルダも作れる' },
    ],
    holdMore: [
      '並び順が「手動」のときは、長押ししたまま上下に動かすと並べ替え',
      'PCでは、長押しのかわりに右クリックでも同じメニューが出る',
      'メニューの操作は「選択」から何件かまとめてもできる',
    ],
    spots: [
      { x: 6.4, y: 3.2, text: '★ お気に入りだけを見る' },
      { x: 15.4, y: 2.9, text: '「すべて」でフォルダに関係なく全部を見る' },
      { x: 81.4, y: 3.2, text: 'フォルダを作る' },
      { x: 92, y: 3.2, text: '選択：まとめてピン留め・移動・削除' },
      { x: 8, y: 10.1, text: '本文・人・タグで検索（読み仮名でも）' },
      { x: 31, y: 3.2, text: 'カレンダーのアイコンで、話した日ごとに話題を振り返れる' },
      { x: 87, y: 16, text: '並べ替え（手動にすると長押しで並べ替え）' },
      { x: 9, y: 33, text: '見出しをタップでしまう・開く' },
      { x: 90, y: 38.5, text: '☆でお気に入り' },
      { x: 90, y: 42.5, text: '本文をコピー' },
      { x: 88, y: 89, text: '＋で新しい話題（長押しで人・タグ・フォルダなども作れる）' },
    ],
    more: [
      '話題の本文の下にある「音声入力」で録音し、文字起こしを本文に追加できる',
      '話題をタップすると開いて編集できる',
      '本文の下の「スレッドを見る」で、つないだ話題と相手の返信を振り返れる',
      'フォルダの中で＋を押すと、そのフォルダに話題を作る',
      '消した話題は、フォルダの一覧の「最近削除した項目」から30日間戻せる',
      '長押しの操作の案内は一覧の一番下に出る（「わかった」で消える）',
      '見本には「#見本」タグが付いている。「見本を消す」で消せる（自分で書いた話題は残る）',
      '見本の案内は「今後表示しない」で閉じられる',
    ],
  },
  {
    key: 'editor', img: 'new', title: '話題を書く', lead: '話した内容と相手・タグを入れて保存',
    holds: [
      { img: 'hold-save', x: 91.9, y: 3.4, text: '保存を長押しすると、「保存して戻る」か「保存してこの画面に留まる」を選べる' },
    ],
    spots: [
      { x: 0, y: 10.6, text: 'タイトル（なくてもOK）' },
      { x: 0, y: 27.4, text: '話した内容を書く。スクショを貼り付けると画像として添付' },
      { x: 82.3, y: 40.9, text: '本文をコピー（共有も）して、別の人にも同じ話を' },
      { x: 0, y: 52, text: 'メモ（相手ごとの反応など）' },
      { x: 19.9, y: 64.6, text: '写真やスクショを添付' },
      { x: 0, y: 69.9, text: '話した相手。名前で絞り込み、いなければそのまま追加' },
      { x: 17.9, y: 84.5, text: '最近の人・グループ・タグはタップで選べる' },
      { x: 0, y: 90.1, text: 'タグを付ける' },
      { x: 79.9, y: 3.4, text: '☆でお気に入り' },
      { x: 92, y: 3.4, text: '保存（長押しで「保存してこの画面に留まる」）' },
    ],
    more: [
      'AIチャットのお試しで、返信例と相手・タグの候補を記録欄に入れられる',
      'AIチャットの小窓は、どこからでもドラッグして移動できます。2本指でピンチするか、右下の角をドラッグするとサイズを変えられます。離すと画面の角に収まります',
      '人やタグを新規追加すると読み仮名を入力できます。チェックを外すと入力欄を隠せます。',
      '一番下の「最初に話した日」で、話した日を変えられる',
      'グループを相手に選ぶと、グループごと話した相手になる',
      '保存せずにキャンセルすると確認が出る（設定の「全体」でオフにできる）',
      '設定の「話題」で、保存したあとも一覧に戻らずこの画面に留まるようにできる',
      'AI機能をオンにすると、画像の文字起こしやタグ・相手の提案が使える',
      '一番下の「この話題を削除」で削除（30日間は戻せる）',
    ],
  },
  {
    key: 'people', img: 'people', title: '人', lead: '話した相手の一覧',
    holds: [
      { img: 'hold-personrow', x: 30.4, y: 45.9, text: '人を長押しすると、ピン留め・グループに追加・フォルダへ移動・削除のメニューが出る' },
      { img: 'hold-dragperson', x: 30.4, y: 40.2, text: '長押ししたまま動かして、グループのチップに重ねるとグループに追加' },
    ],
    spots: [
      { x: 0, y: 16.2, text: '関係（友達・家族など）で絞り込む' },
      { x: 0, y: 25.7, text: 'グループ。見出しをタップでしまう・開く' },
      { x: 16.9, y: 30.1, text: 'グループを作る' },
      { x: 30.4, y: 40.2, text: '人を開くと、その人に話したことが見られる' },
      { x: 88, y: 87.9, text: '＋で人を追加' },
    ],
    more: [
      '検索欄に名前を入れて、いなければそのまま追加できる',
      '人を長押ししたまま、グループのチップに重ねるとグループに追加',
      'グループを開くと、メンバーの追加や、グループを相手にした話題を作れる',
    ],
  },
  {
    key: 'person', img: 'person', title: '人の画面', lead: 'プロフィール・話題・予定・設定を切り替える',
    spots: [
      { x: 8, y: 10.7, text: 'プロフィール（年齢・仕事・趣味など）' },
      { x: 35, y: 10.7, text: 'この人に話した内容' },
      { x: 59, y: 10.7, text: 'この人との予定' },
      { x: 81, y: 10.7, text: '「設定」で名前や関係、グループを編集する' },
      { x: 88, y: 87.9, text: '＋でこの人に話した話題を書く' },
    ],
    more: [
      '「プロフィール」でメモを編集し、「話題」で話した内容を探せる',
      '「予定」でこの人のカレンダーやToDoを確認できる',
      '同じ人を2回登録したときは、設定の「別の人に統合」で1つにまとめる',
      '設定の一番下で人を削除（話題は残る）',
      'AI機能がオンなら、話題やメモからプロフィールを自動で入れられる',
      'プロフィールの項目と関係の選択肢は、設定の「人」で変えられる',
    ],
  },
  {
    key: 'topics', img: 'topics', title: 'タグ', lead: '話題に付けるタグの一覧',
    spots: [
      { x: 27.7, y: 26.1, text: 'おすすめのタグから選んでまとめて登録' },
      { x: 20, y: 39.2, text: 'タグを開く' },
      { x: 88, y: 87.9, text: '＋でタグを追加' },
    ],
  },
  {
    key: 'topic', img: 'topic', title: 'タグの画面', lead: 'タグを開いて話題を確認する',
    spots: [
      { x: 12, y: 13.5, text: 'このタグを話した相手と回数' },
      { x: 92, y: 3.5, text: '右上の「⋯」からカレンダーとタグの設定を開く' },
    ],
  },
  {
    key: 'schedule', img: 'schedule', title: '予定', lead: '人と会う予定を入れておく',
    spots: [
      { x: 83.5, y: 3.4, text: 'これからの予定をiPhoneなどのカレンダーに追加（.icsファイル）' },
      { x: 50, y: 10, text: '予定とToDoを切り替え' },
      { x: 22, y: 16.6, text: 'カレンダーとリストを切り替え' },
      { x: 83.3, y: 60.7, text: '選んだ日に予定を追加' },
      { x: 88, y: 87.9, text: '＋で予定を追加' },
    ],
    more: [
      '日付をタップすると、その日の予定・ToDoと、その日に話した記録を確認できる',
      '予定に人を付けると、人の画面にも出る',
      '今日・明日の予定や期限が近いToDoがあると、予定タブのアイコンに赤い数字が出る',
    ],
  },
  {
    key: 'todo', img: 'todo', title: 'ToDo', lead: '予定タブの「ToDo」。やることを書いておく',
    spots: [
      { x: 0, y: 15.4, text: 'やることを入れて追加' },
      { x: 25, y: 20.6, text: '開始日・期限や相手を付けて追加' },
      { x: 88, y: 87.9, text: '＋でToDoを追加' },
    ],
    more: [
      '終わったらチェックで完了',
      'ToDoにジャンルを付けると、一覧をそのジャンルで絞り込める',
      '相手を付けたToDoは、人の画面のToDo欄にも出る',
      '開始日・期限を付けたToDoは、予定のカレンダーとリストにも出る',
    ],
  },
  {
    key: 'consult', title: 'AI', lead: '返信・会話練習・文字起こしを使う',
    more: [
      '使いたい機能を押すと、その場で開く',
      '「保存済みの話題を探す」で、相手のメッセージに合う話題を候補数や方向性を選んで探せる',
      '「アプリ外でAIを使う」では、依頼文のコピーから結果の取り込みまで進められる',
      '「録音の文字起こし」から録音を追加し、結果を話題に保存できる',
      '「会話練習」で、保存した話題を選んでやりとりを練習できる',
      '相手のメッセージを貼り付けて「話題を探す」を押すと、保存した話題の中から近い候補が出る',
      'ClaudeのAPIキーを設定すると、選んだ話題を参考に返信案を作り、内容を確認して話題に残せる',
      '保存した話題を選んで会話を練習し、次に使いたい言い回しを元の話題のメモに追加できる',
      '対応ブラウザでは、端末内で作った返信案を選び、タグやメモも確認して保存できる',
      '返信のモードと候補数を選んでから、返信案を作れる',
      '返信の目的や自分の文体を設定してから、返信案を作れる',
      '「自分の文体」の「話題から取り込む」で、保存済みの話題の本文を例文に追加できる',
    ],
  },
  {
    key: 'settings', img: 'settings', title: '設定', lead: '機能の切り替えとデータの管理',
    spots: [
      { x: 0, y: 20.2, text: '言語（日本語・English）と画面の色' },
      { x: 0, y: 28, text: '話題・人・タグ・予定・全体：使う機能のオンオフと細かい設定' },
      { x: 0, y: 59, text: 'AI機能（試作）' },
      { x: 0, y: 67, text: '有料機能（バナー広告を消すなど）' },
      { x: 0, y: 73.1, text: 'メモやLINEなどから話題を取り込む' },
      { x: 0, y: 79.3, text: 'バックアップの書き出し・読み込み' },
      { x: 0, y: 87, text: 'このガイド' },
    ],
    more: [
      '機能をオフにすると画面に出なくなる（データは消えない）',
      '「人」「タグ」では、入力した文字から読み仮名を作るかを選べる',
      '「録音の文字起こし」でボイスメモを選ぶと、端末内で話題の下書きを作れる。定期実行は表示中か次に開いたときに行う',
      'LINEの会話を話題に残すときは、「他のアプリから取り込む」→「LINE」を開き、画面の手順に沿って .txt を読み込む',
      '「LINEなどから相手を取り込む」で、トーク履歴や名前の一覧から登録する相手を選べる',
      '「外部AIへの依頼文」から、設定や登録項目の一覧を使って、見直しや整理を外部AIに依頼できる',
      '取り込みの「チャットAIと考えた返信案」から、返信文・相手・タグをまとめて登録できる',
      '一番下で見本を消す・入れる',
    ],
  },
];

const base = import.meta.env.BASE_URL;

function ReplyUseCase() {
  const { consultTab } = useFeatures();
  return (
    <section className="panel guide-card">
      <div className="guide-text">
        <h2 id="example-reply" className="guide-section-heading" tabIndex={-1}>{t('返信に迷ったとき')}</h2>
        <p className="muted small">{t('休日の過ごし方を聞かれたときの返信を、話題として残す例です。')}</p>
      </div>
      <ol className="guide-use-case">
        <li>
          <h3><span className="guide-num" aria-hidden="true">1</span>{t('チャットAIに返信を相談する')}</h3>
          <div className="guide-conversation">
            <p><strong className="muted small">{t('相手のメッセージ')}</strong>{t('お休みの日は何してるんですか？')}</p>
          </div>
          <p>{t('届いたメッセージをチャットAIに貼り付けて、返信を相談する。')}</p>
        </li>
        <li>
          <h3><span className="guide-num" aria-hidden="true">2</span>{t('保存済みの話題をチャットAIに渡す')}</h3>
          <p>{t('「アプリ外でAIを使う」で「依頼用プロンプト作成」を開き、「保存済みの話題を探す」をオンにします。ファイルで渡す場合は、書き出したファイルと依頼文を同じチャットに送ります。')}</p>
          <img className="guide-example-shot" src={`${base}guide/reply-file.webp`} width={367} height={387}
            alt={t('依頼文のコピーと話題ファイルの書き出し画面')} loading="lazy" />
          <div className="guide-example-message">
            <strong>{t('チャットAIに送る内容（要約）')}</strong>
            <span className="chip folder small">kaiwa-shisan-topics.json</span>
            <p>{t('添付した記録から、この会話に合う話題を最大3件探してください。候補と理由を示し、返信案はリンクで返してください。')}</p>
          </div>
        </li>
        <li>
          <h3><span className="guide-num" aria-hidden="true">3</span>{t('候補と返信案を確認する')}</h3>
          <div className="guide-example-message">
            <strong>{t('チャットAIの返答イメージ')}</strong>
            <p>{t('候補：駅前で見つけたカフェ')}</p>
            <p>{t('理由：休日にしたことを自然に話せるから。')}</p>
            <p>{t('最近は近所のカフェを開拓してます。駅前のお店のプリンがおいしくて、また行きたいです。')}</p>
            <span className="guide-example-link">{t('会話のネタ帳で開く')} ↗</span>
          </div>
          <details className="howto">
            <summary>{t('使えそうな話題が見つからなかったら')}</summary>
            <div className="guide-conversation">
              <p><strong className="muted small">{t('チャットAI')}</strong>{t('使えそうな話題が見つかりませんでした。最近、休みの日は何をしていましたか？')}</p>
              <p><strong className="muted small">{t('自分')}</strong>{t('近所のカフェでプリンを食べました。その話を自然に伝えたいです。')}</p>
            </div>
            <p>{t('最近あったことや伝えたいことを伝えて、同じチャットで返信を一緒に考えます。できた返信案は次の手順で保存できます。')}</p>
          </details>
        </li>
        <li>
          <h3><span className="guide-num" aria-hidden="true">4</span>{t('返信案を話題として保存する')}</h3>
          <p>{t('AIが返した「会話のネタ帳で開く」リンクから、本文・相手・タグを確認して取り込む。')}</p>
          <img className="guide-example-shot" src={`${base}guide/reply-review.webp`} width={600} height={465}
            alt={t('チャットAIと考えた返信案の取り込み確認画面')} loading="lazy" />
        </li>
      </ol>
      <button type="button" className="link small-link" onClick={() => go(consultTab ? '/ai/chat' : '/import/reply')}>{t(CHAT_AI_LABEL)}</button>
    </section>
  );
}

function ManualUseCase() {
  return (
    <section className="panel guide-card">
      <div className="guide-text">
        <h2 id="example-manual" className="guide-section-heading" tabIndex={-1}>{t('話したことをメモする')}</h2>
        <p className="muted small">{t('みさきさんと駅前のカフェについて話したあと、次に会ったときのために記録しておく例です。')}</p>
      </div>
      <ol className="guide-use-case">
        <li>
          <h3><span className="guide-num" aria-hidden="true">1</span>{t('会話のあとに内容を残す')}</h3>
          <p>{t('話題一覧の「＋」で新規画面を開き、何を話したかを本文に、次にしたいことをメモに書きます。')}</p>
          <img className="guide-example-shot" src={`${base}guide/manual-topic.webp`} width={600} height={873}
            alt={t('カフェの話を手動で入力した、新しい話題の画面')} loading="lazy" />
        </li>
        <li>
          <h3><span className="guide-num" aria-hidden="true">2</span>{t('相手やタグを付けて保存する')}</h3>
          <p>{t('話した相手に「みさき」、タグに「カフェ」や「休日」、日付に話した日を入れます。本文だけでも保存できます。')}</p>
          <div className="guide-example-message">
            <strong>{t('あとで探す手がかり')}</strong>
            <div className="chips">
              <span className="chip person small">{t('みさき')}</span>
              <span className="chip topic small">#{t('カフェ')}</span>
              <span className="chip topic small">#{t('休日')}</span>
            </div>
          </div>
        </li>
        <li>
          <h3><span className="guide-num" aria-hidden="true">3</span>{t('次に会う前に読み返す')}</h3>
          <p>{t('話題一覧で「プリン」を検索したり、人の画面で「みさき」を開いたりすると、前に話した内容を見返せます。')}</p>
          <img className="guide-example-shot" src={`${base}guide/manual-revisit.webp`} width={600} height={486}
            alt={t('保存したカフェの話題を検索した画面')} loading="lazy" />
          <div className="guide-conversation">
            <p><strong className="muted small">{t('次に会ったとき')}</strong>{t('この前話したカフェのプリン、写真撮ってたので見てください。')}</p>
          </div>
        </li>
      </ol>
      <button type="button" className="link small-link" onClick={() => go('/new')}>{t('新しい話題')}</button>
    </section>
  );
}

function OrganizeBackupUseCase() {
  const prompt = t('添付したバックアップを整理し、会話のネタ帳で読み込める一括バックアップJSONとして返してください。元のJSONの形式と既存のID、本文、人、フォルダ、グループ、予定、ToDoを維持してください。別の話題が混ざっていたら分割し、元の順で前後をつないでください。同じ話や似た話は双方から関連づけてください。話者が空の項目は自分にしてください。内容に合うタグを付け、必要なら新規タグを作ってください。漫画・映画・ゲームなどの作品名が出てきたら、確認できる作品すべてに個別のタグを付け、略称は同じ作品タグにまとめてください。');
  const format = t('前後のつながりは previousEntryId、似た話題は双方の relatedEntryIds、話者は speaker の kind を self にして保存してください。entries、topics、その他の配列を含む完全なJSONを返し、分割した話題と新規タグだけに新しいIDを付けてください。');
  const request = prompt + '\n\n' + format;
  return <section className="panel guide-card">
    <div className="guide-text"><h2 id="example-organize-backup" className="guide-section-heading" tabIndex={-1}>{t('外部AIで記録をまとめて整理する')}</h2></div>
    <ol className="guide-use-case">
      <li>
        <h3><span className="guide-num" aria-hidden="true">1</span>{t('一括バックアップを保存')}</h3>
        <p>{t('設定の「バックアップ」で「すべて書き出す（一括）」を選びます。戻せるように元のファイルを別に保管してください。残したい添付画像があれば、画像付きのバックアップも保管します。')}</p>
        <button className="link small-link" type="button" onClick={() => go('/settings/backup')}>{t('バックアップを開く')}</button>
      </li>
      <li>
        <h3><span className="guide-num" aria-hidden="true">2</span>{t('外部AIに整理を頼む')}</h3>
        <p>{t('外部AIへ共有してよいデータを確認し、バックアップのコピーと依頼文を送ります。受け取った整理済みの一括JSONは元のファイルと別の名前で保存します。')}</p>
        <button className="link small-link" type="button" onClick={(event) => copyText(request, event.currentTarget)}>{t('依頼文をコピー')}</button>
        <details className="entry-details">
          <summary>{t('依頼文を見る')}</summary>
          <p>{prompt}</p>
          <p>{format}</p>
        </details>
      </li>
      <li>
        <h3><span className="guide-num" aria-hidden="true">3</span>{t('整理済みファイルを確認してから全削除')}</h3>
        <p>{t('「バックアップから読み込む」で整理済みJSONを選び、読み込み前の確認画面で件数を見ます。「やめる」で戻り、元のバックアップが手元にあることを確認してから、設定の「データの一括削除」で「すべての記録を削除」を選びます。')}</p>
        <button className="link small-link" type="button" onClick={() => go('/settings/delete-data')}>{t('データの一括削除')}</button>
      </li>
      <li>
        <h3><span className="guide-num" aria-hidden="true">4</span>{t('整理済みファイルを取り込む')}</h3>
        <p>{t('設定の「バックアップから読み込む」で整理済みJSONを選び、「今のデータを置き換える」で読み込みます。話題・タグ・つながりを確認し、元に戻したい場合は保管しておいた元のバックアップで置き換えます。')}</p>
        <button className="link small-link" type="button" onClick={() => go('/settings/backup')}>{t('バックアップを開く')}</button>
      </li>
    </ol>
  </section>;
}

function GuideContents({ sections }: { sections: { id: string; title: string }[] }) {
  return (
    <nav className="panel guide-toc" aria-label={t('目次')}>
      <h2>{t('目次')}</h2>
      <ul>
        {sections.map(({ id, title }) => (
          <li key={id}>
            <button className="link small-link" type="button" onClick={() => {
              const heading = document.getElementById(id);
              heading?.focus({ preventScroll: true });
              heading?.scrollIntoView({ block: 'start' });
            }}>{t(title)}</button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function GuideScreen({ examples = false }: { examples?: boolean }) {
  if (examples) {
    return (
      <div className="screen">
        <Header title={t('活用例')} left={<button className="link" onClick={() => back('/settings')}>{t('‹ 戻る')}</button>} />
        <div className="form">
          <GuideContents sections={[
            { id: 'example-reply', title: '返信に迷ったとき' },
            { id: 'example-manual', title: '話したことをメモする' },
            { id: 'example-organize-backup', title: '外部AIで記録をまとめて整理する' },
          ]} />
          <ReplyUseCase />
          <ManualUseCase />
          <OrganizeBackupUseCase />
        </div>
      </div>
    );
  }
  return (
    <div className="screen">
      <Header title={t('操作ガイド')} left={<button className="link" onClick={() => back('/settings')}>{t('‹ 戻る')}</button>} />
      <div className="form">
        <GuideContents sections={GUIDE.map((g) => ({ id: `guide-${g.key}`, title: g.title }))} />
        {GUIDE.map((g) => (
          <section key={g.key} className="panel guide-card">
            <div className="guide-text">
              <h2 id={`guide-${g.key}`} className="guide-section-heading" tabIndex={-1}>{t(g.title)}</h2>
              <p className="muted small">{t(g.lead)}</p>
            </div>
            {g.img && (
              <div className="guide-shot">
                <img src={`${base}guide/${g.img}.webp`} alt={t(g.title)} loading="lazy" width={393} height={852} />
                {g.spots?.map((s, i) => (
                  <span key={i} className="guide-pin" style={{ left: `${s.x}%`, top: `${s.y}%` }}>{i + 1}</span>
                ))}
              </div>
            )}
            {g.spots && (
              <ol className="guide-list">
                {g.spots.map((s, i) => <li key={i}><span className="guide-num">{i + 1}</span>{t(s.text)}</li>)}
              </ol>
            )}
            {g.holds && (
              <div className="guide-holds">
                <h3>{t('長押しすると')}</h3>
                <div className="guide-hold-grid">
                  {g.holds.map((h) => (
                    <figure key={h.img} className="guide-hold">
                      <div className="guide-shot">
                        <img src={`${base}guide/${h.img}.webp`} alt={t(h.text)} loading="lazy" width={393} height={852} />
                        <span className="guide-press" style={{ left: `${h.x}%`, top: `${h.y}%` }} aria-hidden />
                      </div>
                      <figcaption>{t(h.text)}</figcaption>
                    </figure>
                  ))}
                </div>
                {g.holdMore && (
                  <ul className="guide-more">
                    {g.holdMore.map((m) => <li key={m}>{t(m)}</li>)}
                  </ul>
                )}
              </div>
            )}
            {g.more && (
              <ul className="guide-more">
                {g.more.map((m) => <li key={m}>{t(m)}</li>)}
              </ul>
            )}
          </section>
        ))}
        <p className="muted small">{t('データはこの端末の中にあります。設定の「バックアップ」から、ときどき書き出して保存してください。')}</p>
      </div>
    </div>
  );
}
