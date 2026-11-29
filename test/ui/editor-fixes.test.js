// UI: the HDL editor's quick fixes (#6425: web/js/editor-fixes.js out of createEditor in editor.js, as editor-complete.js,
// #405), mounted alone in the page on a CodeMirror state of its own: an error's fixes (core/quickfix.js's), none read
// only; a fix applied as one edit, onFix told; a line's fixes from its lint annotations; the lint tooltip, its message and
// its fix's button, which applies it, hidden again; Ctrl+.'s menu, "No quick fix here." on a line with none. In the
// editor: test/ui/refactor.test.js, test/ui/dark-contrast.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const SRC = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is\n  port (en : in std_logic; q : out std_logic);\nend top;\narchitecture rtl of top is\nbegin\n  q <= enn;\nend rtl;\n';

uiTest('#6425 the quick fixes mounted alone: an error\'s fixes, applied, by line; the lint tooltip; the fix menu', E, async (page) => {
  await page.showMessages();
  const out = await page.eval(async (src) => {
    const { mountQuickFixes } = await import('/js/editor-fixes.js');
    const { EditorState } = await import('@codemirror/state');
    const d = { line: 8, col: 8, severity: 'error', message: "'enn' is not declared" };
    const mount = (readOnly = false) => {
      let state = EditorState.create({ doc: src, extensions: EditorState.readOnly.of(readOnly) });
      const view = { get state() { return state; }, dispatch: (tr) => { state = state.update(tr).state; }, focus: () => {}, coordsAtPos: () => ({ left: 40, bottom: 40 }) };
      const offsetOf = ({ line, ch }) => { const l = state.doc.line(Math.min(state.doc.lines, Math.max(1, line + 1))); return l.from + Math.min(l.length, Math.max(0, ch)); };
      const fixed = [];
      const q = mountQuickFixes({ lang: 'vhdl', project: () => null, view: () => view, anns: () => [{ line: 7, diag: d, severity: 'error', message: d.message }],
        ro: () => view.state.readOnly, offsetOf, getCursor: () => ({ line: 0, ch: 0 }), onFix: (f) => fixed.push(f.title) });
      return { q, text: () => state.doc.toString(), fixed };
    };
    const r = {};
    let m = mount();
    r.titles = m.q.fixesOf(d).map((f) => f.title);
    r.none = m.q.fixesOf(null);
    r.line7 = m.q.fixesOnLine(7).map((f) => f.title);
    r.line0 = m.q.fixesOnLine(0);
    m.q.applyFix(m.q.fixesOf(d)[0]);
    r.applied = m.text().split('\n')[7];
    r.fixed = m.fixed;
    // read only: no fix, no edit
    const ro = mount(true);
    r.roTitles = ro.q.fixesOf(d);
    ro.q.replaceRanges([{ from: { line: 7, ch: 7 }, to: { line: 7, ch: 10 }, text: 'en' }]);
    r.roText = ro.text() === src;
    // the lint tooltip: its message, its fix's button
    m = mount();
    const target = document.createElement('span');
    document.body.append(target);
    m.q.showLintTip({ clientX: 100, clientY: 200 }, target, [{ severity: 'error', message: d.message, diag: d }]);
    const tip = document.querySelector('.xl-lint-tip');
    r.tip = tip && [...tip.children].map((c) => `${c.className}|${c.textContent}`);
    tip.querySelector('.xl-fix').click();
    r.tipApplied = m.text().split('\n')[7];
    r.tipGone = !document.querySelector('.xl-lint-tip');
    m.q.showLintTip({ clientX: 100, clientY: 200 }, target, [{ severity: 'error', message: d.message, diag: d }]);
    m.q.hideLintTip();
    r.hidden = !document.querySelector('.xl-lint-tip');
    target.remove();
    // Ctrl+.'s menu: its fixes; on a line with none, the console says so
    m = mount();
    m.q.showFixMenu(7, { left: 40, bottom: 40 });
    const menu = document.querySelector('.menu-popup');
    r.menu = menu && [...menu.querySelectorAll('[role="menuitem"], .mi, button, div')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 1);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    menu?.remove();
    m.q.showFixMenu(0, { left: 40, bottom: 40 });
    return r;
  }, SRC);
  assert.deepEqual(out.titles, ["Change 'enn' to 'en'"]);
  assert.deepEqual(out.none, []);
  assert.deepEqual(out.line7, ["Change 'enn' to 'en'"]);
  assert.deepEqual(out.line0, []);
  assert.equal(out.applied, '  q <= en;');
  assert.deepEqual(out.fixed, ["Change 'enn' to 'en'"]);
  assert.deepEqual(out.roTitles, []);
  assert.equal(out.roText, true);
  assert.deepEqual(out.tip, ["xl-lint-msg xl-lint-msg-error|'enn' is not declared", "xl-fix|Fix: Change 'enn' to 'en'"]);
  assert.equal(out.tipApplied, '  q <= en;');
  assert.equal(out.tipGone, true);
  assert.equal(out.hidden, true);
  assert.deepEqual(out.menu, ["Fix: Change 'enn' to 'en'"]);
  await page.waitConsole(/No quick fix here\./);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
