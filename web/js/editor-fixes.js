// The HDL editor's quick fixes (#6425: out of createEditor in editor.js, as editor-complete.js, #405): the fixes of an
// error (core/quickfix.js), in the lint tooltip, on a click on the marker of the line, with Ctrl+. (Cmd+.) on the line;
// one undoable edit, then the lint runs again (onFix); the lint tooltip, its messages with their help and their fixes.
import { quickFixes } from '/core/quickfix.js';
import { t } from './i18n.js';
import { popupMenu, message } from './ui.js';

/** { fixesOf, replaceRanges, applyFix, fixesOnLine, showFixMenu, hideLintTip, showLintTip } of createEditor (view(),
 *  anns(): its current values; ro(): read only; offsetOf, getCursor: its positions; onFix(fix): a fix applied). */
export function mountQuickFixes(ctx) {
  const {
    lang, project, view, anns, ro, offsetOf, getCursor, onFix
  } = ctx;

  // ---- quick fixes of the errors (core/quickfix.js): in the lint tooltip, on a click on the
  // marker of the line, with Ctrl+. (Cmd+.) on the line; one undoable edit, then the lint runs again
  const modules = () => (project()?.modules || []).map(m => ({ name: m.name, ports: (m.portList || []).map(p => p.name), params: m.paramList || [] }));
  const fixesOf = d => (d && !ro() ? quickFixes(view().state.doc.toString(), lang, d, { modules: modules() }) : []);
  const fixLabel = f => `${t('Fix:')} ${t(f.title)}`;
  /** Replace ranges [{ from: { line, ch }, to, text }] of the current text in one undoable step. */
  function replaceRanges(edits, userEvent = 'input') {
    if (ro()) return;
    view().dispatch({ changes: edits.map(e => ({ from: offsetOf(e.from), to: offsetOf(e.to), insert: e.text })), userEvent });
  }
  function applyFix(fix) {
    if (ro()) return;
    replaceRanges(fix.edits.map(e => ({ from: { line: e.line - 1, ch: e.col - 1 }, to: { line: (e.endLine ?? e.line) - 1, ch: (e.endCol ?? e.col) - 1 }, text: e.text })), 'input.quickfix');
    hideLintTip();
    view().focus();
    onFix(fix);
  }
  function fixesOnLine(line) {
    const out = [], seen = new Set();
    for (const a of anns().filter(x => x.line === line)) {
      for (const f of fixesOf(a.diag)) if (!seen.has(f.title)) { seen.add(f.title); out.push(f); }
    }
    return out;
  }
  function showFixMenu(line = getCursor().line, at = null) {
    const fixes = fixesOnLine(line);
    if (!fixes.length) { message('No quick fix here.'); return; }
    const c = at || view().coordsAtPos(line === getCursor().line ? view().state.selection.main.head : offsetOf({ line, ch: 0 }));
    popupMenu(fixes.map(f => ({ label: `Fix: ${f.title}`, action: () => applyFix(f) })), c.left, c.bottom);
  }

  // the lint tooltip: the messages with their help and their fixes (buttons)
  // It opens just above the pointer (its bottom-left corner there, not covering what is pointed
  // at): the pointer goes from the marker into it without crossing anything else, and it closes
  // as soon as the pointer is on neither.
  let lintTip = null, lintTipFor = null;
  function hideLintTip() {
    lintTipFor?.removeEventListener('mouseout', leave);
    lintTip?.remove();
    lintTip = lintTipFor = null;
  }
  function leave(e) { if (!(lintTip?.contains(e.relatedTarget) || lintTipFor?.contains(e.relatedTarget))) hideLintTip(); }
  function showLintTip(ev, target, list) {
    if (lintTip && lintTipFor === target && lintTip.isConnected) return;
    hideLintTip();
    const tt = document.createElement('div');
    tt.className = 'xl-lint-tip';
    for (const a of list) {
      const m = document.createElement('div');
      m.className = `xl-lint-msg xl-lint-msg-${a.severity}`;
      m.setAttribute('data-no-i18n', '');
      m.textContent = a.message;
      tt.append(m);
      for (const f of fixesOf(a.diag)) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'xl-fix'; b.setAttribute('data-no-i18n', '');
        b.textContent = fixLabel(f);
        b.addEventListener('click', e => { e.preventDefault(); applyFix(f); });
        tt.append(b);
      }
    }
    document.body.append(tt);
    tt.style.left = `${Math.max(0, Math.min(ev.clientX - 4, innerWidth - tt.offsetWidth))}px`;
    tt.style.top = `${Math.max(0, ev.clientY - tt.offsetHeight - 1)}px`;
    tt.addEventListener('mouseout', leave);
    target.addEventListener('mouseout', leave);
    lintTip = tt; lintTipFor = target;
  }

  return { fixesOf, replaceRanges, applyFix, fixesOnLine, showFixMenu, hideLintTip, showLintTip };
}
