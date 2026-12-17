'use strict';
// サイドバーの Webview を受け持つ。画面との受け渡しはすべてここを通る。
const vscode = require('vscode');
const { byType, counts } = require('./kinds');
const { LAYERS, winningLayer, ownField } = require('./settingLayers');
const { loadAll } = require('./configLoader');
const { applyList } = require('./config');

const LIST_STATE_KEY = 'quickControl.list';

const LANGUAGE_PATTERN = /^[\w+.#-]*$/;

class QuickControlPanel {
  /** @param {vscode.ExtensionContext} context */
  constructor(context) {
    this.context = context;
    this.view = undefined;
    this.language = '';
    this.target = 'global';
    // 選んでいるリスト（プリセット）。空なら全項目。ウィンドウを閉じても覚えておく
    this.listId = (context.globalState && context.globalState.get(LIST_STATE_KEY, '')) || '';
    this.loaded = { items: [], lists: [], problems: [], files: [], usingExample: false, untrusted: false };
    this.loading = this.reload();
  }

  /** コンフィグを読み直して画面を更新する */
  async reload() {
    try {
      this.loaded = await loadAll(this.context.extensionUri);
    } catch (e) {
      this.loaded = { items: [], lists: [], problems: [{ id: '(読み込み)', level: 'error', message: String(e.message || e), source: '' }], files: [], usingExample: false, untrusted: false };
    }
    await this.sync();
  }

  scope() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    return this.language ? { uri, languageId: this.language } : uri;
  }

  config() {
    return vscode.workspace.getConfiguration(undefined, this.scope());
  }

  hasWorkspace() {
    return !!vscode.workspace.workspaceFolders?.length;
  }

  /** 画面に今の状態を送る */
  async sync() {
    if (!this.view) return;
    if (this.target === 'workspace' && !this.hasWorkspace()) this.target = 'global';
    const cfg = this.config();
    const field = ownField(this.target, !!this.language);
    const lists = this.loaded.lists || [];
    const shown = applyList(this.loaded.items, lists, this.listId);
    const items = shown.items.map(item => {
      const kind = byType.get(item.type);
      if (!kind.writesSetting) return item;
      const inspected = cfg.inspect(item.setting);
      const own = inspected ? inspected[field] : undefined;
      const winner = winningLayer(inspected);
      return {
        ...item,
        effective: cfg.get(item.setting) ?? null,
        own: own === undefined ? null : own,
        ownSet: own !== undefined,
        // 選んだ保存先より優先度の高い階層に値があると、ここで変えても実効値は変わらない
        winner: winner && LAYERS.indexOf(winner) > LAYERS.findIndex(l => l.field === field) ? winner.label : null,
        unknownSetting: !inspected || inspected.defaultValue === undefined
      };
    });
    let languages = [];
    try { languages = await vscode.languages.getLanguages(); } catch { /* 取れなくても続ける */ }
    if (this.language && !languages.includes(this.language)) languages.push(this.language);
    await this.view.webview.postMessage({
      type: 'state',
      target: this.target,
      language: this.language,
      languages: [...new Set(languages)].sort(),
      hasWorkspace: this.hasWorkspace(),
      untrusted: this.loaded.untrusted,
      usingExample: this.loaded.usingExample,
      files: this.loaded.files,
      problems: this.loaded.problems,
      lists: lists.map(l => ({ id: l.id, label: l.label, description: l.description, count: this.countIds(l.items) })),
      // 選んでいたリストが消えたときは全項目に戻る（覚えている値は消さない）
      list: shown.listId,
      missingList: this.listId && !shown.listId ? this.listId : '',
      totalItems: this.loaded.items.filter(counts).length,
      items
    });
  }

  /** @param {vscode.WebviewView} view */
  resolveWebviewView(view) {
    this.view = view;
    const web = view.webview;
    const root = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    web.options = { enableScripts: true, localResourceRoots: [root] };
    view.onDidChangeVisibility(() => { if (view.visible) void this.sync(); });
    view.onDidDispose(() => { if (this.view === view) this.view = undefined; });
    web.onDidReceiveMessage(m => this.onMessage(m));
    void this.renderHtml(web, root);
  }

  async renderHtml(web, root) {
    const uri = name => web.asWebviewUri(vscode.Uri.joinPath(root, name)).toString();
    const html = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, 'index.html')));
    web.html = html.replaceAll('{{csp}}', web.cspSource).replace('{{css}}', uri('style.css')).replace('{{js}}', uri('main.js'));
  }

  async onMessage(m) {
    if (!m || typeof m !== 'object') return;
    try {
      switch (m.type) {
        case 'ready':
          await this.loading;
          break;
        case 'scope':
          if (typeof m.language !== 'string' || !LANGUAGE_PATTERN.test(m.language)) return;
          if (!['global', 'workspace'].includes(m.target)) return;
          this.language = m.language;
          this.target = m.target === 'workspace' && this.hasWorkspace() ? 'workspace' : 'global';
          break;
        case 'list':
          if (!(await this.selectList(m.id))) return;
          return;
        case 'set':
          await this.setValue(m);
          break;
        case 'run':
          await this.runCommand(m);
          break;
        case 'command':
          if (['quickControl.openConfig', 'quickControl.openWorkspaceConfig', 'quickControl.reload', 'quickControl.copyAiGuide'].includes(m.command)) {
            await vscode.commands.executeCommand(m.command);
          }
          return;
        default:
          return;
      }
    } catch (e) {
      await this.view?.webview.postMessage({ type: 'error', message: String((e && e.message) || e) });
    }
    await this.sync();
  }

  /** 表示するリストを切り替える。'' で全項目。 */
  async selectList(id) {
    if (typeof id !== 'string') return false;
    if (id && !(this.loaded.lists || []).some(l => l.id === id)) return false;
    this.listId = id;
    if (this.context.globalState) await this.context.globalState.update(LIST_STATE_KEY, id);
    await this.sync();
    return true;
  }

  /** コマンドパレットからリストを選ぶ */
  async pickList() {
    const lists = this.loaded.lists || [];
    const picks = [{ label: 'すべての項目', description: `${this.loaded.items.filter(counts).length} 項目`, id: '' }, ...lists.map(l => ({ label: l.label, description: `${this.countIds(l.items)} 項目`, detail: l.description, id: l.id }))]
      .map(p => ({ ...p, picked: p.id === this.listId, label: (p.id === this.listId ? '$(check) ' : '') + p.label }));
    const pick = await vscode.window.showQuickPick(picks, { placeHolder: '表示する項目のリストを選ぶ' });
    if (pick) await this.selectList(pick.id);
  }

  /** リストの中の id のうち、件数に数える項目（区切り線以外）の数 */
  countIds(ids) {
    return ids.filter(id => { const item = this.findItem(id); return item && counts(item); }).length;
  }

  findItem(id) {
    return this.loaded.items.find(i => i.id === id);
  }

  async setValue(m) {
    const item = this.findItem(m.id);
    if (!item) throw new Error(`項目 "${m.id}" が見つかりません。コンフィグが変わった可能性があります。`);
    const kind = byType.get(item.type);
    if (!kind.writesSetting) return;
    // 画面の表示が古い（保存先や言語が変わった直後）なら書き込まない
    if (m.language !== this.language || m.target !== this.target) return;
    const reset = m.reset === true;
    if (!reset && !kind.acceptValue(item, m.value)) {
      throw new Error(`"${item.label}" にその値（${JSON.stringify(m.value)}）は設定できません。コンフィグの書き方を確認してください。`);
    }
    const target = this.target === 'workspace' ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
    await this.config().update(item.setting, reset ? undefined : m.value, target, !!this.language);
  }

  async runCommand(m) {
    const item = this.findItem(m.id);
    if (!item || item.type !== 'command') throw new Error(`項目 "${m.id}" が見つかりません。`);
    if (item.confirm) {
      const answer = await vscode.window.showWarningMessage(item.confirm, { modal: true }, '実行');
      if (answer !== '実行') return;
    }
    await vscode.commands.executeCommand(item.command, ...item.args);
  }
}

module.exports = { QuickControlPanel };
