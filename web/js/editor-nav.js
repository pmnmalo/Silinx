// The text editor's navigation in C, C++, assembly and Python (#6518; VHDL's and Verilog's: editor.js's gotoDef): Go to
// Definition of a name (its definition in the file, else in the other files of the same node: a sketch's header, a
// module imported) and Go to Symbol… (a window over the code listing the file's symbols, filtered as a name is typed,
// ↑ ↓ Enter, Esc). The symbols core/source-symbols.js's.
//
//   const nav = mountNav({ view, syntax, path, project, onGotoDefinition });   // view(): the editor's
//   nav.gotoDefinition(word)    // true when it went somewhere
//   nav.goToSymbol()            // the window opened
import { EditorView } from '@codemirror/view';
import { symbolsOf } from '/core/source-symbols.js';
import { editorLangOf } from '/core/editor-langs.js';
import { t } from './i18n.js';

// the languages whose files define each other's names (a sketch, its .c, .cpp and .h; a node's .py modules)
const FAMILY = { c: 'c', cpp: 'c', arduino: 'c', python: 'python', 'asm-avr': 'asm-avr', 'asm-avr-gnu': 'asm-avr-gnu', 'asm-pic24': 'asm-pic24', 'asm-msp430': 'asm-msp430', 'asm-mips': 'asm-mips' };
const KIND = { function: 'ƒ', method: 'ƒ', variable: '▪', macro: '#', struct: '◇', enum: '◇', union: '◇', type: '◇', class: '◇', label: '⌖', constant: '#', register: 'R' };

export function mountNav({ view, syntax, path, project, onGotoDefinition }) {
  const goTo = (line, col = 1) => {
    const v = view(), l = v.state.doc.line(Math.min(Math.max(1, line), v.state.doc.lines));
    v.dispatch({ selection: { anchor: Math.min(l.to, l.from + col - 1) }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) });
    v.focus();
  };

  // the other files of the node (its folder: the path's first) in the language's family, their text read
  async function elsewhere(word) {
    const pj = project?.(), dir = path.includes('/') ? path.slice(0, path.indexOf('/') + 1) : '';
    const others = (pj?.files ?? []).filter((f) => f !== path && f.startsWith(dir) && FAMILY[editorLangOf(f)] === FAMILY[syntax]);
    for (const f of others) {
      let text;
      try { text = await pj.read(f); } catch { continue; }
      const s = symbolsOf(text, editorLangOf(f)).find((x) => x.name === word);
      if (s) return { file: f, line: s.line };
    }
    return null;
  }

  /** Goes to the definition of `word`: in this file, else in the node's others (opened at its line). */
  async function gotoDefinition(word) {
    const here = symbolsOf(view().state.doc.toString(), syntax).find((x) => x.name === word);
    if (here) { goTo(here.line, here.col); return true; }
    const there = await elsewhere(word);
    if (there) onGotoDefinition?.(there);
    return !!there;
  }

  // ---- Go to Symbol…: a window over the code
  let win = null;
  // (closed by Esc, Enter, a symbol chosen or a click outside it: not by its input's blur, which an editor's focus given
  // late, its tab just shown, would take, #6518)
  const outside = (e) => { if (win && !win.contains(e.target)) close(); };
  // (while it is open the keys are its own: the editor's focus, given late, given back to its input)
  const keep = () => { if (win) win.querySelector('input')?.focus(); };
  function close() {
    win?.remove(); win = null;
    document.removeEventListener('mousedown', outside, true);
    view().contentDOM.removeEventListener('focus', keep);
  }
  function goToSymbol() {
    close();
    const list = symbolsOf(view().state.doc.toString(), syntax);
    const input = Object.assign(document.createElement('input'), { type: 'text', className: 'xl-symbols-input', placeholder: t('Go to a symbol of this file'), spellcheck: false });
    input.setAttribute('aria-label', t('Go to Symbol…'));
    const ul = Object.assign(document.createElement('div'), { className: 'xl-symbols-list' });
    ul.setAttribute('role', 'listbox');
    win = Object.assign(document.createElement('div'), { className: 'xl-symbols' });
    win.append(input, ul);
    let shown = [], at = 0;
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = list.filter((x) => x.name.toLowerCase().includes(q)).sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1));
      at = Math.min(at, Math.max(0, shown.length - 1));
      ul.replaceChildren(...(shown.length ? shown.map((x, i) => {
        const row = document.createElement('div');
        row.className = `xl-symbol${i === at ? ' on' : ''}`;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(i === at));
        row.setAttribute('data-no-i18n', '');
        row.append(Object.assign(document.createElement('span'), { className: 'xl-symbol-kind', textContent: KIND[x.kind] ?? '·' }), ` ${x.name}`,
          Object.assign(document.createElement('span'), { className: 'xl-symbol-line', textContent: `:${x.line}` }));
        row.addEventListener('mousedown', (e) => { e.preventDefault(); choose(i); });
        return row;
      }) : [Object.assign(document.createElement('div'), { className: 'xl-symbol none', textContent: t(list.length ? 'No symbol of that name' : 'No symbol in this file') })]));
      ul.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    };
    const choose = (i) => { const x = shown[i]; close(); if (x) goTo(x.line, x.col); };
    input.addEventListener('input', () => { at = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(at); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); view().focus(); }
    });
    document.addEventListener('mousedown', outside, true);
    view().contentDOM.addEventListener('focus', keep);
    view().dom.append(win);
    draw();
    input.focus();
  }

  return { gotoDefinition, goToSymbol, close };
}
