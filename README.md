# Quick Control
VS Code の設定操作パネル。JavaScript のみ、実行時依存なし。

## 開発
フォルダを VS Code で開き F5。新しい Extension Development Host の左側のスライダーアイコンをクリック。保存先と言語を選択して設定を変更します。継承は選択した保存先の値だけを削除します。全言語設定より言語別設定が優先される場合があります。実効値はアクティブエディタの URI を基準とします。言語一覧は Python と開いている文書の言語です。フォルダ単位の書き込みは未対応です。

## 配布
Node.js 22 以降を用意し `npm run package`、次に `code --install-extension dist/quick-control-0.1.0.vsix`。

## 拡張
src/settings.js に key/category/label/values を追加。boolean と列挙値の選択に対応。トグルは boolean または on/off を持つ設定向けです。

## 確認
F5 で Python ファイルを開き、4 値、継承、ユーザー/ワークスペース、外部 settings.json 変更、テーマ変更を確認してください。実際のヒント表示には対応言語拡張が必要です。
