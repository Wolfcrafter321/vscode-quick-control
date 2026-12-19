'use strict';
// 拡張の入口。パネル、コマンド、コンフィグファイルの監視を登録する。
const vscode = require('vscode');
const path = require('node:path');
const { QuickControlPanel } = require('./panel');
const { FILE_NAME, userConfigUri, ensureUserConfig, openUserConfig, resetUserConfig, openBackupFolder, openWorkspaceConfig, readText } = require('./configLoader');

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  const panel = new QuickControlPanel(context);
  const subs = context.subscriptions;
  let timer;
  const reloadSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { void panel.reload(); }, 150);
  };
  subs.push({ dispose: () => clearTimeout(timer) });

  subs.push(vscode.window.registerWebviewViewProvider('quickControl.panel', panel));

  // ユーザー用コンフィグの監視（ワークスペースの外にあるので個別に見る）
  let userWatcher;
  const watchUserConfig = () => {
    userWatcher?.dispose();
    const uri = userConfigUri();
    userWatcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(uri.fsPath)), path.basename(uri.fsPath)));
    userWatcher.onDidCreate(reloadSoon);
    userWatcher.onDidChange(reloadSoon);
    userWatcher.onDidDelete(reloadSoon);
  };
  watchUserConfig();
  subs.push({ dispose: () => userWatcher?.dispose() });

  subs.push(
    vscode.commands.registerCommand('quickControl.openConfig', async () => {
      await openUserConfig(context.extensionUri);
      // 新しく作ったときはフォルダが無かったので監視をかけ直す
      watchUserConfig();
      reloadSoon();
    }),
    vscode.commands.registerCommand('quickControl.resetConfig', async () => {
      const backup = await resetUserConfig(context.extensionUri);
      if (backup === undefined) return;
      watchUserConfig();
      reloadSoon();
      vscode.window.showInformationMessage(backup ? `初期のコンフィグに戻しました。前のファイルは ${backup} に残しています。` : '初期のコンフィグを作りました。');
    }),
    vscode.commands.registerCommand('quickControl.openBackupFolder', () => openBackupFolder()),
    vscode.commands.registerCommand('quickControl.openWorkspaceConfig', async () => {
      const opened = await openWorkspaceConfig(context.extensionUri);
      if (opened === 'user') watchUserConfig();
      reloadSoon();
    }),
    vscode.commands.registerCommand('quickControl.reload', () => panel.reload()),
    vscode.commands.registerCommand('quickControl.selectList', () => panel.pickList()),
    vscode.commands.registerCommand('quickControl.copyAiGuide', async () => {
      const created = await copyAiGuide(context.extensionUri);
      if (created) { watchUserConfig(); reloadSoon(); }
    })
  );

  // ワークスペース用コンフィグの監視
  const wsWatcher = vscode.workspace.createFileSystemWatcher(`**/.vscode/${FILE_NAME}`);
  subs.push(wsWatcher, wsWatcher.onDidCreate(reloadSoon), wsWatcher.onDidChange(reloadSoon), wsWatcher.onDidDelete(reloadSoon));

  subs.push(
    // 監視が届かない環境のための保険: エディタで保存したら読み直す
    vscode.workspace.onDidSaveTextDocument(doc => { if (path.basename(doc.uri.fsPath) === FILE_NAME) reloadSoon(); }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('quickControl.configFile')) { watchUserConfig(); reloadSoon(); } else { void panel.sync(); }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(reloadSoon),
    vscode.workspace.onDidGrantWorkspaceTrust(reloadSoon),
    vscode.window.onDidChangeActiveTextEditor(() => { void panel.sync(); })
  );
}

/**
 * AI に渡す説明（docs/AI_GUIDE.md）とコンフィグの場所をクリップボードに入れる。
 * AI が「ファイルが無い」と迷ってフォルダの .vscode に作ってしまわないよう、
 * ユーザー用コンフィグが無ければ先に初期コンフィグから作っておく。
 * @returns {Promise<boolean>} ユーザー用コンフィグを新しく作ったか
 */
async function copyAiGuide(extensionUri) {
  const { uri, created } = await ensureUserConfig(extensionUri);
  const guide = await readText(vscode.Uri.joinPath(extensionUri, 'docs', 'AI_GUIDE.md'));
  await vscode.env.clipboard.writeText(aiGuideHeader(uri.fsPath) + (guide || ''));
  vscode.window.showInformationMessage(created
    ? `AI に渡す説明をコピーしました。コンフィグがまだ無かったので、初期のコンフィグを ${uri.fsPath} に作りました。AI とのチャットに貼り付けて、やりたいことを書き足してください。`
    : 'AI に渡す説明をコピーしました。AI とのチャットに貼り付けて、やりたいことを書き足してください。');
  return created;
}

/** AI に渡す説明の頭に付ける文。編集するファイルを1つに決めて伝える */
function aiGuideHeader(configPath) {
  return [
    'VS Code 拡張「Quick Control」のコンフィグを編集してほしいです。',
    `編集するファイル: ${configPath}`,
    '（このファイルはもうあります。今サイドバーに出ている項目が入っているので、このファイルに足し引きしてください。',
    '　開いているフォルダの .vscode/quick-control.jsonc は、わたしが頼んだとき以外は作らないでください。）',
    'やりたいこと: （ここに「〇〇を切り替えるスイッチを足したい」「△△を消したい」などを書く）',
    '',
    '--- 以下はコンフィグの書き方 ---',
    ''
  ].join('\n');
}

function deactivate() {}

module.exports = { activate, deactivate, aiGuideHeader };
