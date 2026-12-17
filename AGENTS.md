# AGENTS.md — このリポジトリで作業する AI へ

## まず確認すること: それは本当にコードの変更か

ユーザーの「〇〇を入れたい／消したい」は、ほとんどの場合 **コンフィグの編集で済みます**。
拡張は vsix で配るので、機能を足すたびに作り直すのは避けたい、というのがこの拡張の方針です。

- 既存の種類（toggle / select / number / text / command / splitter / spacer）で表せるなら、ユーザーのコンフィグ
  （`~/.vscode-quick-control/quick-control.jsonc`）にブロックを1つ足すだけにする。書き方は `docs/AI_GUIDE.md`。
- 既存の種類で表せないときだけ、ここに書く手順でコードを変える。

## 構成

```
src/extension.js      入口。パネル・コマンド・ファイル監視の登録
src/panel.js          サイドバー（Webview）とのやり取り。設定の書き込みとコマンド実行
src/configLoader.js   コンフィグの場所を決めて読む（VS Code API を使う）
src/config.js         コンフィグ（項目とリスト）の検査・合成・リストの適用（VS Code API を使わない）
src/jsonc.js          コメント・末尾カンマ付き JSON の読み込み（依存なし）
src/settingLayers.js  どの階層（ユーザー／ワークスペース／言語別）の値が効いているか
src/kinds/*.js        項目の種類。1種類 = 1ファイル
media/                Webview の HTML / CSS / JS（main.js の renderers が種類ごとの描き方）
schemas/              コンフィグの JSON スキーマ（エディタでの補完と警告）
defaults/             初期コンフィグ。コンフィグが無いときの表示、新規作成と「初期状態に戻す」で使う
docs/AI_GUIDE.md      コンフィグの書き方（「AI用の説明をコピー」でユーザーのAIに渡る）
scripts/              check-config.js（コンフィグ検査）、lint.js（文法チェック）
test/                 node --test のテスト（偽の vscode モジュールでパネルも検査）
```

## 守ること

- **実行時の依存を足さない。** ビルド工程なしの素の JavaScript（CommonJS）で、そのまま vsix に入る形を保つ。
- `src/config.js`・`src/jsonc.js`・`src/kinds/`・`src/settingLayers.js` では `vscode` を require しない（テストとCLIから使うため）。
- Webview から届くメッセージは信用しない。`src/panel.js` で項目の定義と照らして検査してから書き込む。
- 画面の文言は日本語。

## 新しい種類（type）を足す手順

1. `src/kinds/<種類>.js` を作る。`toggle.js` と同じく `type` / `writesSetting` / `fields` / `validate` / `normalize` / `acceptValue` を export する。
2. `src/kinds/index.js` の配列に足す。
3. `media/main.js` の `renderers` に描き方を足す。
4. `schemas/quick-control.schema.json` の `definitions` と `type` の `enum`、`allOf` に足す（`test/schema.test.js` がずれを検出する）。
5. `docs/AI_GUIDE.md` と `README.md` に書き方の例を足す。必要なら `defaults/quick-control.jsonc` にも。
6. `test/kinds.test.js` にテストを足す。

## 変更したら必ず

```sh
npm test        # すべてのテスト
npm run lint    # 文法と JSON のチェック
npm run check   # 初期コンフィグの検査
```

`CHANGELOG.md` に変更を書き、利用者に見える変更なら `package.json` の `version` を上げる。

## リリース

`package.json` の version と CHANGELOG を更新して main に push し、`v<version>` のタグを push すると `.github/workflows/release.yml` が vsix を作って GitHub Releases に置く。
