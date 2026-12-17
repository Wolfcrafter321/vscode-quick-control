'use strict';
// WorkspaceConfiguration.inspect() の結果から「どの階層の値が効いているか」を求める。
// VS Code では言語別の設定は、範囲の狭い言語なしの設定よりも優先される。
// VS Code の API は使わない（inspect の結果は普通のオブジェクト）。

// 優先度の低い順
const LAYERS = [
  { field: 'defaultValue', label: '既定値', language: false },
  { field: 'globalValue', label: 'ユーザー', language: false },
  { field: 'workspaceValue', label: 'ワークスペース', language: false },
  { field: 'workspaceFolderValue', label: 'フォルダ', language: false },
  { field: 'defaultLanguageValue', label: '既定値（言語別）', language: true },
  { field: 'globalLanguageValue', label: 'ユーザー（言語別）', language: true },
  { field: 'workspaceLanguageValue', label: 'ワークスペース（言語別）', language: true },
  { field: 'workspaceFolderLanguageValue', label: 'フォルダ（言語別）', language: true }
];

/**
 * @param {object|undefined} inspected
 * @returns {{field: string, label: string, language: boolean} | null}
 */
function winningLayer(inspected) {
  if (!inspected) return null;
  for (let i = LAYERS.length - 1; i >= 0; i--) {
    if (inspected[LAYERS[i].field] !== undefined) return LAYERS[i];
  }
  return null;
}

/**
 * パネルで選んだ保存先と言語に対応する inspect のフィールド名。
 * @param {'global'|'workspace'} target
 * @param {boolean} withLanguage
 */
function ownField(target, withLanguage) {
  return (target === 'workspace' ? 'workspace' : 'global') + (withLanguage ? 'LanguageValue' : 'Value');
}

module.exports = { LAYERS, winningLayer, ownField };
