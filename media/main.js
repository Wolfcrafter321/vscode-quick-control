// サイドバーの画面。拡張本体（src/panel.js）から届く state を描き、操作を送り返す。
// 項目の種類ごとの描き方は下の renderers にまとまっている。種類を足すときはここにも足す。
// 見た目: 1項目 = 1行（左に名前、右に操作）。見出しは折りたためる。保存先はタブで切り替える。
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const $ = sel => document.querySelector(sel);
  const list = $('#list'), language = $('#language'), items = $('#items'), notices = $('#notices'), error = $('#error'), hint = $('#hint');
  const tabs = [...document.querySelectorAll('[role=tab]')];
  let state;
  let pendingFocus = null; // 操作した部品。返事の state を描いたあとにフォーカスを戻す

  // 折りたたんだ見出しは Webview の状態に覚えておく（パネルを閉じても残る）
  const saved = vscode.getState() || {};
  const collapsed = new Set(Array.isArray(saved.collapsed) ? saved.collapsed : []);
  const saveCollapsed = () => vscode.setState({ ...(vscode.getState() || {}), collapsed: [...collapsed] });

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const show = v => (v === null || v === undefined ? '（なし）' : typeof v === 'string' ? v : JSON.stringify(v));
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  function el(tag, props, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') e[k] = v;
      else if (k === 'disabled') e.disabled = true;
      else if (k === 'hidden') e.hidden = true;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    e.append(...children.filter(c => c !== null && c !== undefined && c !== false));
    return e;
  }

  // アイコン（16x16 の線画）。CSP のため外部ファイルやフォントは使わない
  const ICONS = {
    chevron: { d: ['M4 6l4 4 4-4'] },
    reset: { d: ['M3 8a5 5 0 1 0 1.5-3.6', 'M3 2v3h3'] },
    warning: { d: ['M8 2l6.5 11.5h-13z', 'M8 6.5v3', 'M8 11.5v.2'] },
    play: { d: ['M4.5 2.5l9 5.5-9 5.5z'], filled: true },
    minus: { d: ['M3.5 8h9'] },
    plus: { d: ['M3.5 8h9', 'M8 3.5v9'] }
  };
  function icon(name) {
    const def = ICONS[name];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', def.filled ? 'icon filled' : 'icon');
    for (const d of def.d) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function showError(text) {
    error.textContent = text || '';
    error.hidden = !text;
  }

  // 一時的な案内（エラーではない）。次に描き直すと消える
  function showHint(text) {
    hint.textContent = text || '';
    hint.hidden = !text;
  }

  function send(message) {
    showError('');
    const active = document.activeElement;
    pendingFocus = active && active.getAttribute ? active.getAttribute('data-focus') || active.id || null : null;
    document.querySelectorAll('button, select, input').forEach(e => { e.disabled = true; });
    vscode.postMessage(message);
  }

  const setValue = (item, value) => send({ type: 'set', id: item.id, value, target: state.target, language: state.language });
  const resetValue = item => send({ type: 'set', id: item.id, reset: true, target: state.target, language: state.language });

  // 種類ごとの描き方。戻り値は { control: 右側の部品, labelFor: 名前を control のラベルにするか, wide: 右側を広く取るか }
  // または { line: 行の代わりに置く要素 }（区切り線など）。名前と結びつける部品には引数の id を付ける
  const renderers = {
    toggle(item, id) {
      const on = same(item.effective, item.on), off = same(item.effective, item.off);
      const control = el('button', {
        id, type: 'button', class: 'switch', role: 'switch', 'aria-checked': on ? 'true' : off ? 'false' : 'mixed',
        title: on ? 'オン' : off ? 'オフ' : `今の値 ${show(item.effective)} は on/off のどちらでもありません。押すと on にします。`,
        'data-focus': item.id + ':toggle',
        onclick: () => setValue(item, on ? item.off : item.on)
      }, el('span', { class: 'knob' }));
      return { control, labelFor: true };
    },

    select(item, id) {
      const control = el('select', { id, 'data-focus': item.id + ':select' });
      const current = item.options.find(o => same(o.value, item.effective));
      const now = current ? current.label : item.effective === null || item.effective === undefined ? '' : show(item.effective);
      control.append(el('option', { value: '', text: now ? `未設定（${now}）` : '未設定' }));
      item.options.forEach((o, i) => control.append(el('option', { value: String(i), text: o.label })));
      if (item.ownSet) {
        const i = item.options.findIndex(o => same(o.value, item.own));
        if (i >= 0) control.value = String(i);
        else { control.append(el('option', { value: 'other', text: 'その他: ' + show(item.own), disabled: true })); control.value = 'other'; }
      } else control.value = '';
      control.onchange = () => (control.value === '' ? resetValue(item) : setValue(item, item.options[Number(control.value)].value));
      return { control, labelFor: true };
    },

    number(item, id) {
      const input = el('input', {
        id, type: 'number', 'data-focus': item.id + ':input',
        min: item.min, max: item.max, step: item.step !== undefined ? item.step : 'any',
        placeholder: isNum(item.effective) ? item.effective : ''
      });
      input.defaultValue = item.ownSet && isNum(item.own) ? String(item.own) : '';
      input.onchange = () => {
        if (input.value.trim() === '') return resetValue(item);
        const n = Number(input.value);
        if (!Number.isFinite(n)) { showError('数値を入れてください。'); return; }
        setValue(item, n);
      };
      // − と + は step（省略時 1）ずつ動かす。範囲の外には出さない
      const step = isNum(item.step) ? item.step : 1;
      const base = item.ownSet && isNum(item.own) ? item.own : isNum(item.effective) ? item.effective : 0;
      const clamp = n => Math.min(isNum(item.max) ? item.max : Infinity, Math.max(isNum(item.min) ? item.min : -Infinity, n));
      const nudge = dir => setValue(item, clamp(Number((base + dir * step).toFixed(10))));
      const minus = el('button', {
        type: 'button', class: 'step', 'aria-label': item.label + ' を減らす', 'data-focus': item.id + ':minus',
        disabled: isNum(item.min) && base <= item.min, onclick: () => nudge(-1)
      }, icon('minus'));
      const plus = el('button', {
        type: 'button', class: 'step', 'aria-label': item.label + ' を増やす', 'data-focus': item.id + ':plus',
        disabled: isNum(item.max) && base >= item.max, onclick: () => nudge(1)
      }, icon('plus'));
      return { control: el('div', { class: 'stepper' }, minus, input, plus), labelFor: true };
    },

    text(item, id) {
      const input = el('input', {
        id, type: 'text', 'data-focus': item.id + ':input',
        placeholder: item.placeholder || (typeof item.effective === 'string' ? item.effective : '')
      });
      input.defaultValue = item.ownSet && typeof item.own === 'string' ? item.own : '';
      // 空にして確定すると「未設定に戻す」と同じ
      input.onchange = () => (input.value === '' ? resetValue(item) : setValue(item, input.value));
      return { control: input, labelFor: true, wide: true };
    },

    command(item, id) {
      const control = el('button', {
        id, type: 'button', class: 'run', 'aria-label': item.label + ' を実行', 'data-focus': item.id + ':run',
        onclick: () => send({ type: 'run', id: item.id })
      }, icon('play'), el('span', { text: '実行' }));
      return { control, labelFor: false };
    },

    // 区切り線。行ではなく線（と小さな見出し）だけを描く
    splitter(item) {
      return {
        line: el('div', { class: 'splitter', role: 'separator', 'aria-label': item.label || undefined, title: item.description || undefined },
          item.label ? el('span', { text: item.label }) : null)
      };
    },

    // すき間。何も描かず、高さだけを取る
    spacer(item) {
      const size = ['small', 'medium', 'large'].includes(item.size) ? item.size : 'medium';
      return { line: el('div', { class: 'spacer ' + size, 'aria-hidden': 'true', title: item.description || undefined }) };
    }
  };

  // 見た目だけの項目（件数に数えない）
  const DECORATIONS = new Set(['splitter', 'spacer']);

  function note(text) {
    return el('div', { class: 'note' }, icon('warning'), el('span', { text }));
  }

  function renderItem(item, index) {
    const renderer = renderers[item.type];
    if (!renderer) return el('div', { class: 'item' }, note(`"${item.label}": この画面は種類 "${item.type}" の表示に対応していません。`));
    const id = 'qc-item-' + index;
    const r = renderer(item, id);
    if (r.line) return r.line;

    // 説明・設定キー・今の値は、行の高さが変わらないようにツールチップ（title）に入れる
    const tip = [];
    if (item.description) tip.push(item.description);
    if (item.setting) tip.push(`${item.setting} = ${show(item.effective)}${item.ownSet ? '（この保存先で設定済み）' : ''}`);
    if (item.type === 'command') tip.push('コマンド: ' + item.command);
    const text = el('div', { class: 'text' },
      el(r.labelFor ? 'label' : 'div', { class: 'label', for: r.labelFor ? id : undefined, text: item.label }));
    const actions = el('div', { class: 'actions' });
    if (item.setting) {
      if (item.winner) text.append(note(`「${item.winner}」の値が優先されています（ここで変えても効きません）`));
      if (item.unknownSetting) text.append(note('この設定が見つかりません。設定名の書き間違いか、対応する拡張が入っていない可能性があります。'));
      if (item.ownSet) {
        actions.append(el('button', {
          type: 'button', class: 'reset', title: '未設定に戻す（この保存先の値を消して、上位の設定を使います）',
          'aria-label': item.label + ' を未設定に戻す', 'data-focus': item.id + ':reset', onclick: () => resetValue(item)
        }, icon('reset')));
      }
    }
    if (item.source && item.source.startsWith('workspace:')) tip.push('ワークスペース用コンフィグの項目');
    actions.append(r.control);
    const classes = ['item'];
    if (item.ownSet) classes.push('own');
    if (r.wide) classes.push('wide');
    const tipText = tip.join('\n');
    return el('div', { class: classes.join(' '), 'data-id': item.id, title: tipText || undefined, 'aria-description': tipText || undefined }, text, actions);
  }

  function commandButton(command, text) {
    return el('button', { type: 'button', text, onclick: () => vscode.postMessage({ type: 'command', command }) });
  }

  function sourceLabel(s) {
    if (s === 'user') return 'ユーザー';
    if (s === 'default') return '初期コンフィグ';
    if (s && s.startsWith('workspace:')) return 'ワークスペース ' + s.slice(10);
    return s || '';
  }

  function renderNotices(m) {
    const boxes = [];
    if (m.usingExample) {
      boxes.push(el('div', { class: 'notice' },
        el('span', { text: 'まだコンフィグがないので、初期のコンフィグを表示しています。コンフィグを作ると、項目を自由に足したり消したりできます。' }),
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
    const chosen = m.lists.find(l => l.id === m.list);
    const shown = m.items.filter(i => !DECORATIONS.has(i.type)).length;
    if (chosen && chosen.count === 0) {
      // 「何もなし」のように、わざと空にしたリスト。何も出さない
    } else if (!m.usingExample && shown === 0 && !errors.length) {
      boxes.push(el('div', { class: 'notice', text: m.list && m.totalItems
        ? 'このリストには表示できる項目がありません。コンフィグの "lists" で項目の id を足してください。'
        : '項目がありません。右上の「コンフィグを開く」から items に項目を足してください。' }));
    }
    notices.replaceChildren(...boxes);
  }

  // 見出しごとのまとまり。見出しのボタンで本体を折りたたむ（描き直さずにその場で切り替える）
  function makeGroup(name) {
    const body = el('div', { class: 'group-body', hidden: !!name && collapsed.has(name) });
    if (!name) return { section: el('section', {}, body), body };
    const header = el('button', {
      type: 'button', class: 'sec', 'aria-expanded': collapsed.has(name) ? 'false' : 'true', 'data-focus': 'sec:' + name,
      onclick: () => {
        const open = header.getAttribute('aria-expanded') !== 'true';
        header.setAttribute('aria-expanded', String(open));
        body.hidden = !open;
        if (open) collapsed.delete(name); else collapsed.add(name);
        saveCollapsed();
      }
    }, icon('chevron'), el('span', { text: name }));
    return { section: el('section', {}, header, body), body };
  }

  function renderItems(m) {
    const groups = new Map();
    const order = [];
    let current = null;
    m.items.forEach((item, index) => {
      if (item.category) {
        // 同じ見出しの項目は、離れて書かれていても1つのまとまりに入れる
        if (!groups.has(item.category)) { groups.set(item.category, makeGroup(item.category)); order.push(groups.get(item.category)); }
        current = groups.get(item.category);
      } else if (!current) {
        // 見出しを書かない区切り線・すき間が先頭に来たとき
        current = makeGroup('');
        order.push(current);
      }
      current.body.append(renderItem(item, index));
    });
    items.replaceChildren(...order.map(g => g.section));
  }

  function render(m) {
    showHint('');
    // 描き直してもフォーカスと入力中の文字が消えないように覚えておく
    const active = document.activeElement;
    let focusKey = active && active !== document.body && active.getAttribute ? active.getAttribute('data-focus') || active.id : null;
    const typing = active && active.tagName === 'INPUT' && active.value !== active.defaultValue ? active.value : null;
    if (!focusKey) focusKey = pendingFocus;
    pendingFocus = null;

    // リストはいつも一番上に出す。「すべての項目」のあとにコンフィグの lists を並べる。
    // リストがまだ無いときは、作り方の案内を選べない行で見せる
    list.replaceChildren(el('option', { value: '', text: `すべての項目（${m.totalItems}）` }),
      ...m.lists.map(l => el('option', { value: l.id, title: l.description, text: `${l.label}（${l.count}）` })),
      m.lists.length ? null : el('option', { value: '__hint', text: '（リストはコンフィグの "lists" で作れます）', disabled: true }));
    list.value = m.list;
    list.disabled = language.disabled = false;
    for (const tab of tabs) {
      const target = tab.getAttribute('data-target');
      const unavailable = target === 'workspace' && !m.hasWorkspace;
      tab.setAttribute('aria-selected', String(target === m.target));
      // disabled にするとツールチップが出ないことがあるので、aria-disabled にして押されたら理由を出す
      tab.disabled = false; // send() で一時的に止めたのを戻す
      tab.setAttribute('aria-disabled', String(unavailable));
      tab.title = unavailable ? 'フォルダを開いていないので選べません（ファイルだけ開いた状態ではワークスペースの設定がありません）' : target === 'workspace' ? 'このワークスペースの設定に保存します' : 'ユーザー設定（すべてのウィンドウ）に保存します';
    }
    language.replaceChildren(el('option', { value: '', text: '全言語' }), ...m.languages.map(l => el('option', { value: l, text: l })));
    language.value = m.language;

    renderNotices(m);
    renderItems(m);

    if (focusKey) {
      const again = document.getElementById(focusKey) || document.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
      if (again && !again.disabled) {
        if (typing !== null && again.tagName === 'INPUT') again.value = typing;
        again.focus();
      }
    }
  }

  for (const tab of tabs) {
    tab.onclick = () => {
      if (tab.getAttribute('aria-disabled') === 'true') {
        showHint('ワークスペースに保存するには、フォルダを開いてください（ファイルだけ開いた状態では選べません）。');
        return;
      }
      if (tab.getAttribute('aria-selected') === 'true') return;
      send({ type: 'scope', target: tab.getAttribute('data-target'), language: language.value });
    };
  }
  language.onchange = () => send({ type: 'scope', target: state.target, language: language.value });
  list.onchange = () => send({ type: 'list', id: list.value });

  window.addEventListener('message', ({ data: m }) => {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'error') { showError(m.message); return; }
    if (m.type !== 'state') return;
    state = m;
    render(m);
  });

  vscode.postMessage({ type: 'ready' });
})();
