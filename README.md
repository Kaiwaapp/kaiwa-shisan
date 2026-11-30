# 会話のネタ帳（試作版）

誰に何を話したかを記録して、「Aさんに話した内容をBさんにも話す」ために見返すためのWebアプリ（PWA）。

- 記録1件 = 自由記述テキスト + 話した相手（複数）+ 話題タグ + 話した日 + フォルダ（iPhoneのメモのように入れ子にできる）
- 記録・人・話題の並べ替え（最後に見た順・最後に話した順・最初に話した順・回数順など）
- 人・話題の統合（別名で登録してしまったものを1つに）
- 人タブ：その人に話したこと（話題で絞り込み・検索）
- 話題タブ：その話題の記録と、話した相手
- データは端末内（IndexedDB）。設定からJSONでバックアップの書き出し・読み込み
- iPhoneのSafariで「ホーム画面に追加」するとアプリのように使える

「AI」メニューの「保存済みの話題を探す」で会話を入力すると、意味が近い保存済みの話題を最大5件検索できます。最初の検索で日本語モデルと実行用ファイルを取得し、ブラウザ内で検索します。 [日本語モデル Ruri v3](https://huggingface.co/cl-nagoya/ruri-v3-30m) · [ONNX版（Apache-2.0）](https://huggingface.co/sirasagi62/ruri-v3-30m-ONNX)

返信案の作成と会話練習では、端末内AIと外部API（Claude）を切り替えられます。端末内AIは、使用中のブラウザが内蔵の Prompt API に対応していればそれを使い、Safari・Edgeなどで使えなければQwen2.5のモデルを初回に約500MB取得します。対応GPUならWebGPU、それ以外はCPUで生成します。外部APIを選ぶと、設定したClaude APIキーで、入力と参照に選んだ話題を送ります。会話練習で気に入った発言は、元の話題のメモに追加できます。 [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api)

録音は「AI」メニューの「録音の文字起こし」から追加し、Whisperで端末内文字起こしできます。iPhoneのボイスメモは共有から「ファイルに保存」を選び、そのファイルを追加します。定期実行は画面を表示しているとき、指定時刻に閉じていた場合は次に開いたときに、追加済みの録音を処理します。結果を確認して保存するか、定期実行時の自動保存を設定できます。相手は、LINEのトーク履歴や名前の一覧から取り込めます。「AI」メニューの「アプリ外でAIを使う」から外部チャットへの依頼文をコピーし、結果を取り込めます。


[主機能と補助機能のツリー](docs/feature-map.md)

## 構成

| 場所 | 役割 | 将来ネイティブ化(Expo)するとき |
| --- | --- | --- |
| `src/core/types.ts` | データモデル | そのまま使う |
| `src/core/store.ts` | 状態と操作（React非依存） | そのまま使う |
| `src/core/search.ts` / `backup.ts` | 検索・バックアップ形式 | そのまま使う |
| `src/core/repository.ts` | 保存先のインターフェース | SQLite実装を追加して差し替え |
| `src/core/idbRepository.ts` | IndexedDB実装（Web用） | Web版で継続利用 |
| `src/ui/` | 画面（React DOM） | React Nativeで作り直す |

話題タグは `{ topicId, source: 'manual' | 'ai' }` の形で持っているので、AI自動タグ付け（課金機能）は `source: 'ai'` で足せる。

## 開発

```sh
npm install
npm run dev     # 開発サーバー
npm test        # テスト
npm run build   # 本番ビルド（BASE_PATH=/リポジトリ名/ でGitHub Pages用）
```

`main` にpushすると GitHub Actions で GitHub Pages に自動デプロイされる。

## 多言語対応

画面の文言は `t('日本語の文言')` で書き、各言語の辞書（`src/i18n/en.ts` など）で置き換える。キーは日本語の文言そのもの。
言語を足すときは `en.ts` をコピーして訳を書き、`src/i18n/index.ts` の `DICTS` と `LANGS` に追加する。
`npm test` の翻訳チェックが、英訳のない文言を見つけると失敗する。記録の本文や人名など、ユーザーが書いた内容は翻訳しない。
