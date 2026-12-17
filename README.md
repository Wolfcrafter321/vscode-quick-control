# Quick Control

VS Code のサイドバーに、**よく切り替える設定やよく使うコマンドを並べておく近道パネル**です。
何を並べるかは **コンフィグファイル1つ** で決まり、1つの機能が1ブロックです。
項目を足したり消したりしても、拡張を作り直す必要はありません。保存すればすぐ反映されます。

コンフィグは自分で書いても、自分の AI に頼んで書いてもらっても構いません（→「[AI に頼む](#ai-に頼む)」）。

## できること

- スイッチ（ON/OFF）、選択肢、数値、文字列で VS Code の設定を切り替える
- ボタンで VS Code のコマンドを実行する
- 保存先（ユーザー／ワークスペース）と言語（Python だけ、など）を選んで書き込む
- 「コードを書く」「文章を書く」のような **リスト（プリセット）** で、表示する項目の組み合わせをすぐ切り替える
- 別の階層の値が優先されていて変更が効かないときは、そう表示する
- コンフィグの書き間違いは、サイドバーに理由つきで表示する（壊れたブロックだけ外し、他はそのまま使える）

## インストール

[リリースのページ](https://github.com/Wolfcrafter321/vscode-quick-control/releases/latest) から vsix をダウンロードして入れます（VS Code 1.85 以降）。

1. リリースのページの「Assets」にある `quick-control-<版>.vsix` をダウンロードする。
2. VS Code の拡張機能ビュー（`Ctrl+Shift+X`）の右上「…」→「VSIX からのインストール...」で、ダウンロードしたファイルを選ぶ。
   コマンドで入れるなら `code --install-extension quick-control-<版>.vsix`。

新しい版に上げるときも同じ手順です。コンフィグは拡張の外にあるので、入れ直しても消えません。

### ソースから作る

必要なもの: [Node.js](https://nodejs.org/) 20 以降（22 推奨）

```sh
git clone https://github.com/Wolfcrafter321/vscode-quick-control.git
cd vscode-quick-control
npm run package
code --install-extension dist/quick-control-0.3.0.vsix
```

`npm run package` は初回に vsix 作成ツール（`@vscode/vsce`）を自動で取得します。

## 使い方

1. 左のアクティビティバーにあるスライダーのアイコンを押すと、サイドバーが開きます。
2. 最初は **初期のコンフィグ**（`defaults/quick-control.jsonc`）の項目が表示されます。上の「コンフィグを作る」を押すと、それをもとに自分用のコンフィグができて開きます。
3. コンフィグを編集して保存すると、サイドバーにすぐ反映されます。

サイドバー上部の「保存先」と「言語」で、どこに書き込むかを選びます。

- **保存先**: ユーザー（全体）か、ワークスペース（今開いているフォルダだけ）
- **言語**: 「全言語」か、特定の言語だけ（例: python を選ぶと Python ファイルにだけ効く）
- 「未設定に戻す」は、選んだ保存先の値だけを消します（上位の設定に戻ります）。

## 項目を足す・消す

コンフィグの場所: `~/.vscode-quick-control/quick-control.jsonc`
（Windows では `C:\Users\<名前>\.vscode-quick-control\quick-control.jsonc`。サイドバーの「コンフィグを開く」でも開けます）

```jsonc
{
  "items": [
    // 1つの機能 = 1ブロック。足すときはブロックを足し、消すときはブロックごと消す
    { "id": "minimap", "type": "toggle", "label": "ミニマップ", "category": "エディタ", "setting": "editor.minimap.enabled" },
    { "id": "font-size", "type": "number", "label": "文字サイズ", "category": "エディタ", "setting": "editor.fontSize", "min": 8, "max": 40 },
    { "id": "zen", "type": "command", "label": "Zen モード", "category": "操作", "command": "workbench.action.toggleZenMode" }
  ]
}
```

- コメントと末尾のカンマは書けます。
- 消さずに隠したいときは `"enabled": false`。
- エディタで開くと入力補完と書き間違いの警告が出ます（拡張にスキーマが入っています）。

### リスト（プリセット）で切り替える

サイドバーの一番上のドロップダウンで、表示する項目の組み合わせを切り替えられます
（コマンド「Quick Control: 表示するリストを切り替える」や、サイドバー右上のアイコンからも選べます）。

ドロップダウンの先頭はいつも **すべての項目**（コンフィグの項目を全部表示）です。
その下に、コンフィグの `"lists"` に書いたリストが書いた順に並びます。

初期のコンフィグには次のリストが入っています。

1. **何もなし**: 何も表示しない（`"items": []` の空のリスト）
2. **いろいろセット**: 最初から入っている項目ひととおり
3. **コードを書く** / **文章を書く**: 用途別の例

```jsonc
{
  "items": [ /* 項目のブロック */ ],
  "lists": [
    // 1つのリスト = 1ブロック。items に項目の id を、表示したい順に並べる
    { "id": "coding", "label": "コードを書く", "items": ["inlay-hints", "minimap", "format-document"] },
    { "id": "writing", "label": "文章を書く", "items": ["word-wrap", "zen-mode"] }
  ]
}
```

- 1つの項目を複数のリストに入れられます。
- 選んだリストは VS Code を閉じても覚えています。
- リストに書いた id の項目が見つからないときは、黄色い枠で知らせます。

### 項目の種類

| type | 見た目 | 主なキー |
| --- | --- | --- |
| `toggle` | ON/OFF スイッチ | `setting`、`on`・`off`（省くと true/false） |
| `select` | ドロップダウン | `setting`、`options`（値、または `{ "value", "label" }`） |
| `number` | 数値の欄 | `setting`、`min`・`max`・`step` |
| `text` | 文字列の欄 | `setting`、`placeholder` |
| `command` | 実行ボタン | `command`、`args`（引数の配列）、`confirm`（実行前の確認文） |

どの種類にも `id`（必須）、`label`、`category`、`description`、`enabled` を書けます。
詳しい書き方と例は [docs/AI_GUIDE.md](docs/AI_GUIDE.md) にあります。

設定キーは設定画面で歯車 →「設定 ID をコピー」、コマンドIDはキーボードショートカット一覧で右クリック →「コマンド ID をコピー」で取れます。

## AI に頼む

1. サイドバーの「**AI用の説明をコピー**」を押す。コンフィグの場所と書き方がクリップボードに入ります。
2. 自分の AI（Claude、ChatGPT など）に貼り付けて、やりたいことを書き足す。
   - 例: 「保存時に自動整形するスイッチを足したい」「Zen モードのボタンは要らないので消したい」「Python 用のリストを作って」
3. AI が書いたブロックをコンフィグに反映して保存する（AI がファイルを直接編集できるならそのまま任せてOK）。
4. サイドバーに赤や黄色の枠が出たら、その文をそのまま AI に伝えれば直してもらえます。

AI が拡張のコード自体を直すときは、リポジトリの [AGENTS.md](AGENTS.md) を読ませてください。

## ワークスペースごとの項目

`<フォルダ>/.vscode/quick-control.jsonc` を置くと、そのフォルダを開いたときだけ項目が足されます
（コマンド「Quick Control: ワークスペース用コンフィグを開く」で作れます）。

- ユーザー用と同じ `id` を書くと、その項目（リストも同じ）を上書きします。
- `{ "id": "zen", "type": "command", "command": "workbench.action.toggleZenMode", "enabled": false }` のように書くと、そのワークスペースでは隠せます。
- 信頼されていないワークスペースでは読み込みません（知らないリポジトリのコンフィグでコマンドが並ぶのを防ぐため）。

## 設定

| 設定 | 意味 |
| --- | --- |
| `quickControl.configFile` | ユーザー用コンフィグの場所。空なら `~/.vscode-quick-control/quick-control.jsonc`。`~` が使えます |

## 困ったとき

- **変えたのに効かない**: 項目の下に「今は〇〇の値が優先されています」と出ていれば、そちらの階層の値が勝っています。保存先や言語を切り替えて、そちらで変えてください。
- **「この設定が VS Code に見つかりません」**: 設定キーの書き間違いか、その設定を持つ拡張が入っていません。
- **初期状態に戻したい**: コマンド「Quick Control: コンフィグを初期状態に戻す」（サイドバー右上の「…」にもあります）。今のファイルは同じフォルダに `quick-control.backup-日付-時刻.jsonc` として残してから置き換えます。前の版から使っている人が新しい初期コンフィグを取り込むときもこれを使います。バックアップは「Quick Control: バックアップのフォルダを開く」（「…」の、初期状態に戻すのすぐ下）で開けます。
- **保存しても反映されない**: サイドバー右上の再読み込みボタン、またはコマンド「Quick Control: コンフィグを読み直す」。

## 開発

```sh
npm test         # テスト（VS Code なしで動く。依存のインストール不要）
npm run lint     # 文法と JSON のチェック
npm run check    # 初期コンフィグとユーザー用コンフィグの検査
```

フォルダを VS Code で開いて F5 を押すと、拡張を入れた別ウィンドウが開きます。
構成と、新しい種類の足し方は [AGENTS.md](AGENTS.md) にあります。変更履歴は [CHANGELOG.md](CHANGELOG.md)。

### リリースの出し方

1. `package.json` の `version` を上げ、`CHANGELOG.md` に `## <版>` の見出しで変更点を書いて main に push する。
2. 同じ版のタグを push する（例: `git tag v0.3.1 && git push origin v0.3.1`）。
   GitHub の画面で「Draft a new release」から新しいタグ `v0.3.1` を作って公開してもかまいません。
3. GitHub Actions がテストのあと vsix を作り、リリースのページに置きます。リリースノートは CHANGELOG のその版の部分です。
   タグと `version` が違うときは止まります。
