// サイドバーの画面。拡張本体（src/panel.js）から届く state を描き、操作を送り返す。
// 項目の種類ごとの描き方は下の renderers にまとまっている。種類を足すときはここにも足す。
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const $ = sel => document.querySelector(sel);
  const list = $('#list'), target = $('#target'), language = $('#language'), items = $('#items'), notices = $('#notices'), error = $('#error');
  let state;
  let pendingFocus = null; // 操作した部品。返事の state を描いたあとにフォーカスを戻す

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const show = v => (v === null || v === undefined ? '（なし）' : typeof v === 'string' ? v : JSON.stringify(v));

  function el(tag, props, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') e[k] = v;
      else if (k === 'disabled') e.disabled = true;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    e.append(...children.filter(c => c !== null && c !== undefined && c !== false));
    return e;
  }

  function send(message) {
    error.textContent = '';
    const active = document.activeElement;
    pendingFocus = active && active.getAttribute ? active.getAttribute('data-focus') || active.id || null : null;
    document.querySelectorAll('button, select, input').forEach(e => { e.disabled = true; });
    vscode.postMessage(message);
  }

  const setValue = (item, value) => send({ type: 'set', id: item.id, value, target: state.target, language: state.language });
  const resetValue = item => send({ type: 'set', id: item.id, reset: true, target: state.target, language: state.language });

  function resetButton(item) {
    return el('button', {
      type: 'button', text: '未設定に戻す', title: 'この保存先の値を消して、上位の設定を使います',
      disabled: !item.ownSet, 'data-focus': item.id + ':reset', onclick: () => resetValue(item)
    });
  }

  // 種類ごとの描き方。戻り値は { action: 見出し右側の部品, body: 本体 }
  const renderers = {
    toggle(item) {
      const on = same(item.effective, item.on), off = same(item.effective, item.off);
      const button = el('button', {
        type: 'button', class: 'toggle', role: 'switch', 'aria-checked': on ? 'true' : off ? 'false' : 'mixed', 'aria-label': item.label,
        title: on || off ? undefined : `今の値 ${show(item.effective)} は on/off のどちらでもありません。押すと on にします。`,
        text: on ? 'ON' : off ? 'OFF' : '—', 'data-focus': item.id + ':toggle',
        onclick: () => setValue(item, on ? item.off : item.on)
      });
      const own = el('p', { class: 'muted', text: 'この保存先の値: ' + (item.ownSet ? show(item.own) : '未設定') });
      return { action: button, body: el('div', { class: 'row' }, own, resetButton(item)) };
    },

    select(item) {
      const select = el('select', { 'aria-label': item.label + ' の値', 'data-focus': item.id + ':select' });
      select.append(el('option', { value: '', text: '（未設定）' }));
      item.options.forEach((o, i) => select.append(el('option', { value: String(i), text: o.label })));
      if (item.ownSet) {
        const i = item.options.findIndex(o => same(o.value, item.own));
        if (i >= 0) select.value = String(i);
        else { select.append(el('option', { value: 'other', text: 'その他: ' + show(item.own), disabled: true })); select.value = 'other'; }
      } else select.value = '';
      select.onchange = () => (select.value === '' ? resetValue(item) : setValue(item, item.options[Number(select.value)].value));
      return { body: el('div', { class: 'row' }, select) };
    },

    number(item) {
      const input = el('input', {
        type: 'number', 'aria-label': item.label + ' の値', 'data-focus': item.id + ':input',
        min: item.min, max: item.max, step: item.step !== undefined ? item.step : 'any',
        placeholder: typeof item.effective === 'number' ? item.effective : ''
      });
      input.defaultValue = item.ownSet && typeof item.own === 'number' ? String(item.own) : '';
      input.onchange = () => {
        if (input.value.trim() === '') return resetValue(item);
        const n = Number(input.value);
        if (!Number.isFinite(n)) { error.textContent = '数値を入れてください。'; return; }
        setValue(item, n);
      };
      return { body: el('div', { class: 'row' }, input, resetButton(item)) };
    },

    text(item) {
      const input = el('input', {
        type: 'text', 'aria-label': item.label + ' の値', 'data-focus': item.id + ':input',
        placeholder: item.placeholder || (typeof item.effective === 'string' ? item.effective : '')
      });
      input.defaultValue = item.ownSet && typeof item.own === 'string' ? item.own : '';
      // 空にして確定すると「未設定に戻す」と同じ
      input.onchange = () => (input.value === '' ? resetValue(item) : setValue(item, input.value));
      return { body: el('div', { class: 'row' }, input, resetButton(item)) };
    },

    command(item) {
      const button = el('button', { type: 'button', class: 'primary', text: '実行', 'data-focus': item.id + ':run', onclick: () => send({ type: 'run', id: item.id }) });
      return { action: button };
    }
  };

  function renderItem(item) {
    const renderer = renderers[item.type];
    if (!renderer) return el('article', {}, el('p', { class: 'note', text: `"${item.label}": この画面は種類 "${item.type}" の表示に対応していません。` }));
    const { action, body } = renderer(item);
    const article = el('article', { 'data-id': item.id },
      el('div', { class: 'heading' }, el('strong', { text: item.label }), action),
      item.description ? el('p', { class: 'muted', text: item.description }) : null,
      body);
    if (item.setting) {
      article.append(el('p', { class: 'key', text: item.setting + '　実効値: ' + show(item.effective) }));
      if (item.winner) article.append(el('p', { class: 'note', text: `今は「${item.winner}」の値が優先されています。この保存先で変えても実効値は変わりません。` }));
      if (item.unknownSetting) article.append(el('p', { class: 'note', text: 'この設定が VS Code に見つかりません。設定名の書き間違いか、対応する拡張が入っていない可能性があります。' }));
    }
    if (item.source && item.source.startsWith('workspace:')) article.append(el('p', { class: 'muted', text: 'ワークスペース用コンフィグの項目' }));
    return article;
  }

  function commandButton(command, text) {
    return el('button', { type: 'button', text, onclick: () => vscode.postMessage({ type: 'command', command }) });
  }

  function sourceLabel(s) {
    if (s === 'user') return 'ユーザー';
    if (s === 'example') return '例';
    if (s && s.startsWith('workspace:')) return 'ワークスペース ' + s.slice(10);
    return s || '';
  }

  function renderNotices(m) {
    const boxes = [];
    if (m.usingExample) {
      boxes.push(el('div', { class: 'notice' },
        el('span', { text: 'まだコンフィグがないので、例を表示しています。コンフィグを作ると、項目を自由に足したり消したりできます。' }),
        el('div', {}, commandButton('quickControl.openConfig', 'コンフィグを作る'))));
    }
    if (m.untrusted) {
      boxes.push(el('div', { class: 'notice warning', text: 'このワークスペースは信頼されていないため、ワークスペース用コンフィグは読み込んでいません。' }));
    }
    const errors = m.problems.filter(p => p.level === 'error'), warnings = m.problems.filter(p => p.level !== 'error');
    for (const [group, level, title] of [[errors, 'error', '読み込めなかった項目があります'], [warnings, 'warning', '確認してほしい点があります']]) {
      if (!group.length) continue;
      boxes.push(el('div', { class: 'notice ' + level },
        el('strong', { text: `${title}（${group.length}件）` }),
        el('ul', {}, ...group.map(p => el('li', { text: `[${sourceLabel(p.source)}] ${p.id}: ${p.message}` })))));
    }
    if (m.missingList) {
      boxes.push(el('div', { class: 'notice warning', text: `選んでいたリスト「${m.missingList}」が見つからないので、すべての項目を表示しています。` }));
    }
    if (m.list === m.noneList) {
      boxes.push(el('div', { class: 'notice', text: '「何もなし」を選んでいます。上のドロップダウンで切り替えられます。' }));
    } else if (!m.usingExample && m.items.length === 0 && !errors.length) {
      boxes.push(el('div', { class: 'notice', text: m.list && m.totalItems
        ? 'このリストには表示できる項目がありません。コンフィグの "lists" で項目の id を足してください。'
        : '項目がありません。「コンフィグを開く」から items に項目を足してください。' }));
    }
    notices.replaceChildren(...boxes);
  }

  function render(m) {
    // 描き直してもフォーカスと入力中の文字が消えないように覚えておく
    const active = document.activeElement;
    let focusKey = active && active !== document.body && active.getAttribute ? active.getAttribute('data-focus') || active.id : null;
    const typing = active && active.tagName === 'INPUT' && active.value !== active.defaultValue ? active.value : null;
    if (!focusKey) focusKey = pendingFocus;
    pendingFocus = null;

    // リストはいつも一番上に出す。最初の2つ（何もなし / すべて）は最初から用意してある。
    // 自分のリストがまだ無いときは、作り方の案内を選べない行で見せる
    list.replaceChildren(el('option', { value: m.noneList, text: '何もなし（0）' }),
      el('option', { value: '', text: `すべての項目（${m.totalItems}）` }),
      ...m.lists.map(l => el('option', { value: l.id, title: l.description, text: `${l.label}（${l.count}）` })),
      m.lists.length ? null : el('option', { value: '__hint', text: '（リストはコンフィグの "lists" で作れます）', disabled: true }));
    list.value = m.list;
    list.disabled = target.disabled = language.disabled = false;
    target.value = m.target;
    target.options[1].disabled = !m.hasWorkspace;
    language.replaceChildren(el('option', { value: '', text: '全言語' }), ...m.languages.map(l => el('option', { value: l, text: l })));
    language.value = m.language;
    document.querySelectorAll('.toolbar button').forEach(b => { b.disabled = false; });

    renderNotices(m);
    const groups = new Map();
    for (const item of m.items) {
      if (!groups.has(item.category)) groups.set(item.category, el('section', {}, el('h3', { text: item.category })));
      groups.get(item.category).append(renderItem(item));
    }
    items.replaceChildren(...groups.values());

    if (focusKey) {
      const again = document.getElementById(focusKey) || document.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
      if (again && !again.disabled) {
        if (typing !== null && again.tagName === 'INPUT') again.value = typing;
        again.focus();
      }
    }
  }

  target.onchange = language.onchange = () => send({ type: 'scope', target: target.value, language: language.value });
  list.onchange = () => send({ type: 'list', id: list.value });
  document.querySelectorAll('[data-command]').forEach(b => {
    b.onclick = () => vscode.postMessage({ type: 'command', command: b.getAttribute('data-command') });
  });

  window.addEventListener('message', ({ data: m }) => {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'error') { error.textContent = m.message; return; }
    if (m.type !== 'state') return;
    state = m;
    render(m);
  });

  vscode.postMessage({ type: 'ready' });
})();
