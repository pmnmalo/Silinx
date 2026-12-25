// Refactoring in the HDL editor: Rename Symbol (F2, or the editor's right-click menu) renames the
// name under the cursor everywhere it means the same object in the file (core/rename.js), as one
// edit that one Undo reverts; a port or generic of a module also follows in the instances of the
// module in the other files of the project, and a declaration of a package in the files that use the package.
import { badName } from '/core/rename.js';
import { notChanged, renamedText, renamesText, renameUses, symbolUses } from '/core/rename-symbol.js';
import { h, dialog, toast } from './ui.js';
import { logError, logInfo } from './console.js';

/** Replace [{ line, col, len }] (1-based, of the current text) by `name` in one undoable step. */
export function applyEdits(editor, edits, name) {
  editor.replaceRanges(edits.map(e => ({ from: { line: e.line - 1, ch: e.col - 1 }, to: { line: e.line - 1, ch: e.col - 1 + e.len }, text: name })), 'input.rename');
}

/**
 * Rename the name at the cursor of an editor.
 * ctx: { editor (web/js/editor.js), lang, path, sources: () => [{ path, lang, text }] (the other HDL files of the project),
 *        writeSource: async (path, text, edits, name), renameModule: (name) (the project-wide
 *        rename of a module / entity) }
 */
export async function renameSymbolAtCursor(ctx) {
  const { editor, lang } = ctx;
  if (lang !== 'vhdl' && lang !== 'verilog') return;
  const cur = editor.getCursor();
  const uses = symbolUses({ path: ctx.path, lang, text: editor.getValue() }, cur.line + 1, cur.ch + 1, { sources: ctx.sources(), drawings: ctx.drawings?.() || [], isModule: ctx.isModule });
  if (uses.error) { logInfo(uses.error); return; }
  const { sym, unit, pkg, others, drawings } = uses;
  // a module / entity (and a component of one) is renamed in the whole project, with its file
  if (uses.module) { ctx.renameModule(sym.name); return; }
  const input = h('input', { type: 'text', value: sym.name, spellcheck: 'false', style: { width: '100%' }, 'data-no-i18n': true });
  const err = h('div', { class: 'hint rename-error', style: { color: 'var(--error-fg)', minHeight: '16px' } });
  const also = others.length ? h('input', { type: 'checkbox', checked: true }) : null;
  const check = () => {
    const nm = input.value.trim();
    if (nm === sym.name) return null;
    return renameUses(uses, nm, { text: editor.getValue(), others: !!also?.checked }).error || null;
  };
  input.addEventListener('input', () => { err.textContent = input.value.trim() === sym.name ? '' : badName(input.value.trim(), lang) || ''; });
  const r = await dialog({
    title: 'Rename Symbol', width: 480, className: 'rename-dlg',
    body: h('div', {},
      h('div', { class: 'form-grid' }, h('label', {}, 'New name:'), input),
      h('div', { class: 'hint', style: { marginTop: '8px' } }, renamesText(uses)),
      also ? h('label', { style: { display: 'block', marginTop: '6px' } }, also, pkg ? ` Also in the files that use the package '${pkg.name}' (${others.map(s => s.path).join(', ')})`
        : ` Also in the instances of '${unit.name}' in the other files (${others.map(s => s.path).join(', ')})`)
        : unit && !drawings.length ? h('div', { class: 'hint' }, `No other file of the project instantiates '${unit.name}'.`) : null,
      drawings.length ? h('div', { class: 'hint' }, notChanged(uses)) : null,
      err),
    buttons: [{ label: 'Rename', primary: true, value: true, validate: () => { const m = check(); err.textContent = m || ''; return !m; } }, { label: 'Cancel', value: null }],
    onOpen: () => setTimeout(() => input.select(), 0),
  });
  if (!r) { editor.focus(); return; }
  const name = input.value.trim();
  if (name === sym.name) { editor.focus(); return; }
  const res = renameUses(uses, name, { text: editor.getValue(), others: !!also?.checked });
  if (res.error) { logError(res.error); return; }
  applyEdits(editor, res.edits, name);
  for (const f of res.files) await ctx.writeSource(f.path, f.text, f.edits, name);
  editor.focus();
  toast(renamedText(sym, name, res), 'info', 4000);
}
