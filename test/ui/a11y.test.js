// UI (#4761): the interface's accessibility. No menu bar (#1321): F10 or Alt alone leave the focus where it is; a
// command run from a menu acts where the focus was; a context menu (Shift+F10 on the Design tree, role menu, its entries
// menuitems) entered by ↓, left by Esc. A dialog: role dialog, aria-modal, named by its title, Tab and Shift+Tab kept inside
// it, Ctrl+P not reaching the document behind, the focus back where it was when it closes. The document tabs (tablist,
// tab, aria-selected), the Design tree (tree, treeitem, aria-selected, aria-expanded, aria-activedescendant), the
// console a polite live log, the toasts a live status kept while focused or hovered. The Silinx interface; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, tick } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'entity top is end;\narchitecture a of top is begin end;\n';
const focused = (page) => page.eval(() => {
  const a = document.activeElement;
  return a ? { tag: a.tagName, role: a.getAttribute('role'), text: (a.querySelector?.('.lbl') || a).textContent.trim(), tree: !!a.closest('#hier .tree') } : null;
});
const menuOpen = (page) => page.eval(() => {
  const m = document.querySelector('body > .menu-popup');
  return m ? { role: m.getAttribute('role'), rows: [...m.querySelectorAll(':scope > .mi')].map((r) => r.getAttribute('role')).every((r) => r === 'menuitem' || r === 'menuitemcheckbox') } : null;
});
const focusTree = (page) => page.eval(() => document.querySelector('#hier .tree').focus());
const noProblems = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);

uiTest('#4761 the menus from the keyboard: F10 or Alt, the arrows, Esc back where the focus was', E, async (page) => {
  await makeProject(env, { name: 'A11yMenu', top: 'top', files: { 'xc3s250e/src/top.vhd': TOP } });
  await page.openProject('A11yMenu');
  // (the Silinx interface has no menu bar, #1321: F10 and Alt leave the focus where it is)
  await focusTree(page);
  for (const k of ['F10', 'Alt']) { await page.key(k); assert.equal((await focused(page)).tree, true, k); }
  // a context menu (Shift+F10 on the tree's row): ↓ takes the keyboard into it, Esc closes it, back in the tree
  await page.key('ArrowDown');
  await page.key('F10', { modifiers: 8 });
  await page.waitFor(() => document.querySelector('body > .menu-popup'), [], { what: 'the row\'s menu' });
  assert.deepEqual(await menuOpen(page), { role: 'menu', rows: true });
  await page.key('ArrowDown');
  assert.ok(await page.eval(() => document.activeElement.matches('body > .menu-popup > .mi')));
  await page.key('Escape');
  assert.equal(await menuOpen(page), null);
  assert.equal((await focused(page)).tree, true);
  noProblems(page);
});

uiTest('#4761 a dialog: role dialog, named by its title, Tab kept inside, Ctrl+P not reaching the document, the focus back', E, async (page) => {
  await makeProject(env, { name: 'A11yDlg', top: 'top', files: { 'xc3s250e/src/top.vhd': TOP } });
  await page.openProject('A11yDlg');
  await focusTree(page);
  await page.eval(() => {
    window.__dlg = import('/js/ui.js').then(({ dialog, h }) => dialog({ title: 'Test Dialog', body: h('div', {}, h('input', { type: 'text', id: 'a11y-a' }), h('input', { type: 'text', id: 'a11y-b' })) }));
  });
  await page.waitFor(() => document.querySelector('.dlg-overlay [role=dialog]'), [], { what: 'the dialog' });
  const d = await page.eval(() => {
    const el = document.querySelector('.dlg-overlay [role=dialog]');
    return { modal: el.getAttribute('aria-modal'), name: document.getElementById(el.getAttribute('aria-labelledby'))?.textContent, x: el.querySelector('.dlg-x').getAttribute('aria-label'), at: document.activeElement.id };
  });
  assert.deepEqual(d, { modal: 'true', name: 'Test Dialog', x: 'Close', at: 'a11y-a' });
  // Tab through its fields and buttons, then round to its first again; Shift+Tab the other way
  const seen = [];
  for (let i = 0; i < 5; i++) { await page.key('Tab'); seen.push(await page.eval(() => document.activeElement.id || document.activeElement.textContent)); }
  assert.deepEqual(seen, ['a11y-b', 'OK', 'Cancel', '✕', 'a11y-a']);
  await page.key('Tab', { modifiers: 8 });
  assert.equal(await page.eval(() => document.activeElement.textContent), '✕');
  // Ctrl+P: prevented in the dialog (the app prints nothing behind it)
  await page.eval(() => { window.__p = null; addEventListener('keydown', (e) => { if (e.key === 'p') window.__p = e.defaultPrevented; }, { once: true }); });
  await page.key('p', { modifiers: 2 });
  assert.equal(await page.eval(() => window.__p), true);
  await page.key('Escape');
  assert.equal(await page.eval(() => window.__dlg), null);
  assert.equal((await focused(page)).tree, true);
  noProblems(page);
});

uiTest('#4761 the document tabs, the Design tree, the console and the toasts: their roles; a toast kept while focused; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'A11yTabs', top: 'top', files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/b.vhd': 'entity b is end;\narchitecture a of b is begin end;\n' } });
  await page.openProject('A11yTabs');
  for (const f of ['xc3s250e/src/top.vhd', 'xc3s250e/src/b.vhd']) await page.eval((x) => window.SilinxApp.openFile(x), f);
  await page.waitFor(() => window.Silinx.docs.length >= 2, [], { what: 'two documents' });
  const tabs = () => page.eval(() => ({ list: document.getElementById('doc-tabs').getAttribute('role'), tabs: window.Silinx.docs.map((d) => [d.tab.getAttribute('role'), d.tab.getAttribute('aria-selected'), d === window.Silinx.active]) }));
  let t = await tabs();
  assert.equal(t.list, 'tablist');
  for (const [role, sel, active] of t.tabs) assert.deepEqual([role, sel], ['tab', String(active)]);
  await page.eval(() => window.SilinxApp.activateDoc(window.Silinx.docs[0]));
  t = await tabs();
  assert.deepEqual(t.tabs.map((x) => x[1]), ['true', ...t.tabs.slice(1).map(() => 'false')]);
  // the Design tree: its rows treeitems, the selected one said
  await focusTree(page);
  await page.key('ArrowDown');
  const tree = await page.eval(() => {
    const el = document.querySelector('#hier .tree'), sel = el.querySelector('.row.sel').parentElement;
    return { role: el.getAttribute('role'), active: el.getAttribute('aria-activedescendant') === sel.id, item: sel.getAttribute('role'), selected: sel.getAttribute('aria-selected'),
      others: [...el.querySelectorAll('[role=treeitem][aria-selected=true]')].length, root: el.querySelector('[role=treeitem]').getAttribute('aria-expanded'),
      groups: [...el.querySelectorAll('[role=treeitem] > ul')].every((u) => u.getAttribute('role') === 'group') };
  });
  assert.deepEqual(tree, { role: 'tree', active: true, item: 'treeitem', selected: 'true', others: 1, root: 'true', groups: true });
  // collapsed: aria-expanded follows
  await page.eval(() => document.querySelector('#hier .tree [role=treeitem] > .row .twisty').click());
  assert.equal(await page.eval(() => document.querySelector('#hier .tree [role=treeitem]').getAttribute('aria-expanded')), 'false');
  // the console and the toasts: live regions
  assert.deepEqual(await page.eval(() => [document.getElementById('console-log').getAttribute('role'), document.getElementById('console-log').getAttribute('aria-live')]), ['log', 'polite']);
  await page.eval(() => import('/js/ui.js').then(({ toast }) => toast('Done (#4761)', 'info', 300, { label: 'Undo', run: () => {} })));
  assert.deepEqual(await page.eval(() => [document.querySelector('.toasts').getAttribute('role'), document.querySelector('.toasts').getAttribute('aria-live')]), ['status', 'polite']);
  const MINE = 'Done (#4761)';
  await page.eval((t) => [...document.querySelectorAll('.toasts .toast')].find((x) => x.textContent.startsWith(t)).querySelector('.toast-action').focus(), MINE);
  await tick(700);
  assert.equal(await page.eval((t) => [...document.querySelectorAll('.toasts .toast')].some((x) => x.textContent.startsWith(t)), MINE), true, 'kept while its button has the focus');
  await page.eval(() => document.activeElement.blur());
  await page.waitFor((t) => ![...document.querySelectorAll('.toasts .toast')].some((x) => x.textContent.startsWith(t)), [MINE], { what: 'the toast gone once the focus left it' });
  // Portuguese: the tabs' list named in it
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  assert.equal(await page.eval(() => document.getElementById('doc-tabs').getAttribute('aria-label')), 'Documentos');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  noProblems(page);
});

// (#9861: the widths', the defaults' and the sheet's fields had no name, or a label not tied to them)
uiTest('#9861 the drawing editors\' Properties: every control named for a screen reader, a table\'s by its signal; Portuguese', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'A11yProps', template: 'lock-fpga' });
  await page.openProject('A11yProps');
  await page.send('Accessibility.enable');
  // the controls of the active document as the accessibility tree has them: the names of those named, the elements of the others
  const controls = async (file) => {
    await page.eval((f) => window.SilinxApp.openFile(f), file);
    await page.waitFor((f) => window.Silinx.active?.id?.endsWith(`:${f}`) && !!document.querySelector('.doc:not([hidden]) .asm-table, .doc:not([hidden]) .se-field'), [file], { what: file });
    const names = [], unnamed = [];
    for (const n of (await page.send('Accessibility.getFullAXTree')).nodes) {
      if (n.ignored || !/^(textbox|spinbutton|combobox|searchbox|checkbox|button)$/i.test(n.role?.value ?? '')) continue;
      if (n.name?.value?.trim()) { names.push(n.name.value.trim()); continue; }
      const { node } = await page.send('DOM.describeNode', { backendNodeId: n.backendDOMNodeId });
      unnamed.push(`${file}: ${n.role.value} ${node.localName} ${(node.attributes ?? []).join(' ')}`);
    }
    assert.deepEqual(unnamed, []);
    return names;
  };
  const has = (names, want) => assert.deepEqual(want.filter((w) => !names.includes(w)), [], names.join(' | '));
  const src = (f) => `basys2/src/${f}`;
  has(await controls(src('lock.fsm.json')), ['Width of enter', 'Width of pos', 'Default of pos']);
  has(await controls(src('timer.asm.json')), ['Width of start', 'Width of secs', 'Default of done', 'Width of cnt', 'Reset value of cnt']);
  has(await controls(src('alarm.pn.json')), ['Width of fail', 'Width of fails', 'Width of alarm']);
  has(await controls(src('control.sch.json')), ['Categories', 'Language', 'Sheet width', 'Sheet height', 'Context clause', 'Generics', 'Declarations']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    has(await controls(src('lock.fsm.json')), ['Largura de enter', 'Largura de pos', 'Valor por omissão de pos']);
    has(await controls(src('control.sch.json')), ['Categorias', 'Largura da folha', 'Altura da folha', 'Declarações']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  noProblems(page);
});
