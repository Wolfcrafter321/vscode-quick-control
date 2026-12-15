const vscode = require('vscode');
const fs = require('node:fs');
const settings = require('./src/settings');
function activate(context) {
  const provider = {
    resolveWebviewView(view) {
      const web = view.webview;
      const root = vscode.Uri.joinPath(context.extensionUri, 'media');
      web.options = { enableScripts: true, localResourceRoots: [root] };
      let language = '', target = 'global';
      const scope = () => ({ uri: vscode.window.activeTextEditor?.document.uri, ...(language ? {languageId: language} : {}) });
      const config = () => vscode.workspace.getConfiguration(undefined, scope());
      const sync = () => {
        const cfg = config();
        const languages = new Set(['python', ...vscode.workspace.textDocuments.map(d => d.languageId)]);
        if (language) languages.add(language);
        return web.postMessage({type:'state', language, target, languages:[...languages].sort(), workspace:!!vscode.workspace.workspaceFolders?.length, items:settings.map(s => {
          const i = cfg.inspect(s.key);
          const field = target === 'global' ? 'global' : 'workspace';
          return {...s, effective:cfg.get(s.key), own:i?.[field + (language ? 'LanguageValue' : 'Value')] ?? null};
        })});
      };
      const subscriptions = [
        vscode.workspace.onDidChangeConfiguration(() => { void sync(); }),
        vscode.window.onDidChangeActiveTextEditor(() => { void sync(); }),
        vscode.workspace.onDidChangeWorkspaceFolders(() => { if (!vscode.workspace.workspaceFolders?.length) target='global'; void sync(); }),
        view.onDidChangeVisibility(() => { if(view.visible) void sync(); }),
        web.onDidReceiveMessage(async m => {
          try {
            if (m.type === 'scope') {
              if (typeof m.language !== 'string' || !/^[\w+.-]*$/.test(m.language)) return;
              if (!['global','workspace'].includes(m.target)) return;
              language=m.language; target=m.target === 'workspace' && vscode.workspace.workspaceFolders?.length ? 'workspace' : 'global';
            } else if (m.type === 'set') {
              const s=settings.find(x=>x.key===m.key);
              if (!s || (m.value !== null && !s.values.includes(m.value))) return;
              if (m.language !== language || m.target !== target) return;
              await config().update(s.key, m.value === null ? undefined : m.value, target==='global' ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace, !!language);
            }
          } catch(e) { await web.postMessage({type:'error', message:String(e.message || e)}); }
          finally { await sync(); }
        })
      ];
      view.onDidDispose(()=>subscriptions.forEach(s=>s.dispose()));
      const uri = name => web.asWebviewUri(vscode.Uri.joinPath(root,name)).toString();
      web.html = fs.readFileSync(vscode.Uri.joinPath(root,'index.html').fsPath,'utf8').replaceAll('{{csp}}',web.cspSource).replace('{{css}}',uri('style.css')).replace('{{js}}',uri('main.js'));
    }
  };
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('quickControl.panel',provider));
}
module.exports = {activate};
