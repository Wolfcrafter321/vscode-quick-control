# Quick Control コンフィグの書き方（AI 向け）

Quick Control は VS Code のサイドバーに「よく切り替える設定」や「よく使うコマンド」を並べる拡張です。
並べる項目は **コンフィグファイル（JSONC）** だけで決まります。拡張のコードを直したり、作り直したりする必要はありません。

## 守ること

1. **1つの機能 = `items` の中の `{ ... }` 1ブロック。** 足すときはブロックを1つ足す。消すときはそのブロックだけを消す。
2. 頼まれていないブロックは変えない。並び順は表示順なので、頼まれない限り動かさない。
3. `id` はファイルの中で重ならない英数字・ハイフン・ドット・下線の名前にする（例: `"font-size"`）。
4. 一時的に隠したいだけなら、消さずに `"enabled": false` を書く。
5. コメント（`//`、`/* */`）と末尾のカンマは書いてよい。
6. 設定キーやコマンドIDは推測で作らない。わからなければ下の「IDの調べ方」を人に頼む。

ファイルの場所（ふつうはこれ）:

- ユーザー用: `~/.vscode-quick-control/quick-control.jsonc`（Windows は `C:\Users\<名前>\.vscode-quick-control\quick-control.jsonc`）
- フォルダ専用（任意。ふだんはユーザー用だけで足りる）: `<フォルダ>/.vscode/quick-control.jsonc`。同じ `id` を書くとユーザー用を上書きし、`"enabled": false` でそのワークスペースだけ隠せる。

編集するのは、この説明の先頭に書かれた「編集するファイル」（ふつうはユーザー用）です。
フォルダ専用のファイルは、人が「このフォルダだけ」と頼んだときだけ作ってください。
ユーザー用のファイルが見つからないときは、フォルダ専用に書かずに、人に「サイドバー右上の『コンフィグを開く』を押してください」と頼んでください（押すと初期のコンフィグから作られます）。

保存すると、サイドバーにすぐ反映されます。書き間違いがあると、サイドバーの上に赤い枠で理由が出ます。

## ファイル全体の形

```jsonc
{
  "items": [
    { "id": "...", "type": "...", ... },
    { "id": "...", "type": "...", ... }
  ],
  // 任意。プリセット（表示する項目の組み合わせ）
  "lists": [
    { "id": "...", "label": "...", "items": ["項目のid", "項目のid"] }
  ]
}
```

## どのブロックにも書けるもの

| キー | 必須 | 意味 |
| --- | --- | --- |
| `id` | ○ | 項目の名前（重ならない英数字） |
| `type` | ○ | `toggle` / `select` / `number` / `text` / `command` / `splitter` / `spacer` |
| `label` | | サイドバーに出す名前。省くと `id` |
| `category` | | 見出し。同じ見出しの項目がまとまる。省くと「一般」 |
| `description` | | 項目の下に出す短い説明 |
| `enabled` | | `false` で隠す |

## 種類ごとの書き方

### toggle（スイッチ）

設定を2つの値で切り替えます。`on` / `off` を省くと `true` / `false`。

```jsonc
{ "id": "minimap", "type": "toggle", "label": "ミニマップ", "setting": "editor.minimap.enabled" }
```

true/false 以外の設定は値を書きます。

```jsonc
{ "id": "inlay-hints", "type": "toggle", "label": "インレイヒント", "setting": "editor.inlayHints.enabled", "on": "on", "off": "off" }
```

### select（選択）

決まった選択肢から1つ選びます。値だけ、または `{ "value": 値, "label": "表示名" }` で書きます。

```jsonc
{
  "id": "word-wrap", "type": "select", "label": "折り返し", "setting": "editor.wordWrap",
  "options": [ { "value": "off", "label": "しない" }, { "value": "on", "label": "する" }, "bounded" ]
}
```

### number（数値）

```jsonc
{ "id": "font-size", "type": "number", "label": "文字サイズ", "setting": "editor.fontSize", "min": 8, "max": 40, "step": 1 }
```

### text（文字列）

空にして確定すると「未設定」に戻ります。

```jsonc
{ "id": "font-family", "type": "text", "label": "フォント", "setting": "editor.fontFamily", "placeholder": "Consolas, monospace" }
```

### command（コマンド実行ボタン）

設定は変えず、VS Code のコマンドを実行します。`args` で引数（配列）、`confirm` で実行前の確認文を指定できます。

```jsonc
{ "id": "zen", "type": "command", "label": "Zen モード", "command": "workbench.action.toggleZenMode" }
{ "id": "close-all", "type": "command", "label": "全部閉じる", "command": "workbench.action.closeAllEditors", "confirm": "開いているエディタを全部閉じますか？" }
```

### splitter（区切り線）

項目のあいだに線を引くだけの項目です。設定は変えません。置きたい場所（`items` の中の順番）に書きます。

- `label` を書くと、線の左に小さな見出しが出ます。省くと線だけです。
- `category` を省くと、直前の項目と同じ見出しの中に出ます（`label` と `category` は補われません）。
- `id` は他の項目と同じく必須で、リストにも入れられます。リストでは、入れた位置に線が出ます。
- 件数（「すべての項目（8）」など）には数えません。

```jsonc
{ "id": "sep", "type": "splitter" }
{ "id": "sep-text", "type": "splitter", "label": "文字" }
```

### spacer（すき間）

項目のあいだに空白を空けるだけの項目です。設定は変えません。置き方・`category`・リスト・件数の扱いは splitter と同じです。

| キー | 必須 | 内容 |
|---|---|---|
| `size` |  | `small` / `medium` / `large`（省くと `medium`） |

```jsonc
{ "id": "gap", "type": "spacer" }
{ "id": "gap-big", "type": "spacer", "size": "large" }
```

## リスト（プリセット）

`"lists"` に書くと、サイドバー一番上のドロップダウンで表示する項目の組み合わせを切り替えられます。
「すべての項目」はいつもドロップダウンの先頭にあるので、コンフィグに書く必要はありません。何も表示しないリストが欲しいときは `"items": []` のリストを書きます。

- **1つのリスト = `"lists"` の中の `{ ... }` 1ブロック。** 項目と同じく、足すときはブロックを足し、消すときはブロックごと消す。
- `"items"` には表示したい項目の `id` を、**表示したい順に** 並べる。項目そのものは `"items"`（ファイル上部）に書いておく。
- 1つの項目を複数のリストに入れてよい。リストに入れていない項目も消えるわけではなく、「すべての項目」を選ぶと表示される。
- `"label"`（切り替えの一覧に出す名前）、`"description"`（短い説明）、`"enabled": false`（隠す）も書ける。
- ワークスペース用コンフィグで同じ `id` のリストを書くと上書きできる。

```jsonc
"lists": [
  { "id": "coding", "label": "コードを書く", "items": ["inlay-hints", "minimap", "format-document"] },
  { "id": "writing", "label": "文章を書く", "description": "Markdown 向け", "items": ["word-wrap", "zen-mode"] }
]
```

「〇〇用のプリセットを作って」と頼まれたら、まず必要な項目が `"items"` にあるか確かめ、足りなければ項目のブロックを足してから、リストのブロックを足す。

## IDの調べ方（人に頼むこと）

- **設定キー**: VS Code の設定画面（`Ctrl+,`）で項目の歯車 →「設定 ID をコピー」。
- **コマンドID**: キーボードショートカット一覧（`Ctrl+K Ctrl+S`）で項目を右クリック →「コマンド ID をコピー」。
- 拡張が追加する設定やコマンドは、その拡張が入っていないと使えません。サイドバーに「この設定が VS Code に見つかりません」と出たらこれが原因です。

## 書いたあとの確かめ方

- 保存してサイドバーを見る。赤い枠（読み込めなかった項目）や黄色い枠（書き間違いかもしれない項目、リストの中の見つからない id）が出ていなければ大丈夫です。
- リポジトリが手元にあれば `node scripts/check-config.js <ファイルのパス>` でも検査できます。
