// UI (#9398, the audit #9330's C6, C7 and C9): the main window's panes from the keyboard. The Implementation's process
// tree (one tab stop, the Design tree's keys: ↑ ↓, → ←, Enter runs, Shift+F10 its menu; its states named; the focus and
// the row kept when it is drawn again), the console's Errors and Warnings (their tabs by Tab and Enter, a message by ↑ ↓,
// Home, End, opened by Enter with the keyboard in its editor, its explanation and its fix by Tab), the side panel's and
// the messages' dividers (← →, ↑ ↓, their size said and kept). The mouse as before. In Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const top = (...body) => `library ieee;
use ieee.std_logic_1164.all;

entity top is
  port (a : in std_logic; q, r : out std_logic);
end top;

architecture rtl of top is
begin
${body.map((l) => `  ${l}\n`).join('')}end rtl;
`;
const FILE = 'basys2/src/top.vhd';
const noProblems = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
const setLang = (page, l) => page.eval(async (x) => { const i = await import('/js/i18n.js'); await i.lateDictionaries; i.setLanguage(x); }, l);
/** The Tab key until the focus is on `sel` (at most `max` times). */
async function tabTo(page, sel, max = 80) {
  for (let k = 0; k < max; k++) {
    if (await page.eval((s) => !!document.activeElement?.matches(s), sel)) return;
    await page.key('Tab');
  }
  assert.fail(`${sel} not reached by Tab`);
}
async function open(page, name, text) {
  await makeProject(env, { name, board: 'basys2', top: 'top', files: { [FILE]: text } });
  await page.openProject(name);
  await page.showMessages();
}
const tree = (page) => page.eval(() => {
  const t = document.querySelector('#procs .tree'), sel = t.querySelectorAll('.row.sel'), li = sel[0]?.parentElement;
  return { focus: document.activeElement === t, n: sel.length, row: sel[0]?.querySelector('.lbl').textContent, said: !!li && t.getAttribute('aria-activedescendant') === li.id && li.getAttribute('aria-selected') === 'true',
    expanded: li?.getAttribute('aria-expanded') ?? null, state: sel[0]?.querySelector('.status')?.getAttribute('aria-label') ?? null };
});
async function downTo(page, label) {
  for (let k = 0; k < 40 && (await tree(page)).row !== label; k++) await page.key('ArrowDown');
  assert.equal((await tree(page)).row, label);
}
const message = (page) => page.eval(() => {
  const a = document.activeElement, row = a?.closest('.diag');
  return { cls: a?.classList[0] ?? null, text: row ? /'(\w+)' is not declared/.exec(row.textContent)?.[1] : null };
});

uiTest('#9398 the process tree from the keyboard: reached by Tab, the Design tree\'s keys, its states named, the focus kept when it is drawn again', E, async (page) => {
  await open(page, 'KbProcs', top('q <= a;', 'r <= a;'));
  await page.implementation();
  await page.waitFor(() => document.querySelector('#procs .row')?.getClientRects().length, [], { what: 'the process tree' });
  await tabTo(page, '#procs .tree');
  assert.deepEqual(await page.eval(() => { const t = document.querySelector('#procs .tree'); return { role: t.getAttribute('role'), name: t.getAttribute('aria-label'), items: [...t.querySelectorAll('li')].every((l) => l.getAttribute('role') === 'treeitem'), groups: [...t.querySelectorAll('ul')].every((u) => u.getAttribute('role') === 'group') }; }),
    { role: 'tree', name: 'Processes', items: true, groups: true });
  await downTo(page, 'Implement Design');
  assert.deepEqual(await tree(page), { focus: true, n: 1, row: 'Implement Design', said: true, expanded: 'true', state: null });
  // ← collapses, → expands, → again its first child, ← its parent
  await page.key('ArrowLeft');
  assert.equal((await tree(page)).expanded, 'false');
  assert.equal(await page.eval(() => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === 'Translate').getClientRects().length), 0);
  await page.key('ArrowRight');
  assert.equal((await tree(page)).expanded, 'true');
  await page.key('ArrowRight');
  assert.equal((await tree(page)).row, 'Translate');
  await page.key('ArrowLeft');
  assert.equal((await tree(page)).row, 'Implement Design');
  // its menu, and back
  await page.key('F10', { modifiers: 8 });
  await page.waitFor(() => document.querySelector('body > .menu-popup'), [], { what: 'the process\'s menu' });
  await page.key('Escape');
  await page.waitFor(() => !document.querySelector('body > .menu-popup'), [], { what: 'the menu closed' });
  // Enter runs it: the tree drawn again, the focus and the row kept, the state named
  await page.eval(() => document.querySelector('#procs .tree').focus());
  for (let k = 0; k < 10 && (await tree(page)).row !== 'Check Syntax'; k++) await page.key('ArrowUp');
  await page.eval(() => { window.__tree = document.querySelector('#procs .tree'); });
  await page.key('Enter');
  await page.waitFor(() => document.querySelector('#procs .row.sel .status')?.dataset.status === 'ok', [], { what: 'Check Syntax done' });
  assert.equal(await page.eval(() => document.querySelector('#procs .tree') !== window.__tree), true, 'drawn again');
  assert.deepEqual(await tree(page), { focus: true, n: 1, row: 'Check Syntax', said: true, expanded: null, state: 'Done' });
  // the focus seen: an outline in the interface's colour, not the row's background's
  assert.deepEqual(await page.eval(() => { const c = getComputedStyle(document.querySelector('#procs .row.sel')); return [c.outlineStyle, c.outlineWidth, c.outlineColor !== 'rgb(255, 255, 255)']; }), ['solid', '2px', true]);
  // the mouse as before: a click selects, a click on the twisty collapses
  await page.treeRow('#procs', 'Implement Design');
  assert.equal((await tree(page)).row, 'Implement Design');
  await page.eval(() => document.querySelector('#procs .row.sel .twisty').click());
  assert.equal((await tree(page)).expanded, 'false');
  await setLang(page, 'pt');
  assert.deepEqual(await page.eval(() => [document.querySelector('#procs .tree').getAttribute('aria-label'), document.querySelector('#procs .status[data-status=ok]').getAttribute('aria-label')]), ['Processos', 'Feito']);
  await setLang(page, 'en');
  noProblems(page);
});

uiTest('#9398 the Errors and Warnings from the keyboard: their tabs, a message by the arrows, opened by Enter, its explanation and its fix by Tab, kept when the list is drawn again', E, async (page) => {
  await open(page, 'KbErrors', top('q <= aa;', 'r <= bb;'));
  await page.implementation();
  await page.treeRow('#procs', 'Check Syntax', { dbl: true });
  await page.waitFor(() => document.querySelectorAll('#console-errors .diag').length === 2, [], { what: 'two errors' });
  await page.eval(() => document.querySelector('#console-tabs .tab[data-page=console]').click());
  // the tab by Tab and Enter
  await tabTo(page, '#console-tabs .tab[data-page=errors]');
  await page.key('Enter');
  assert.deepEqual(await page.eval(() => [document.getElementById('console-errors').hidden, ...[...document.querySelectorAll('#console-tabs .tab')].map((t) => t.getAttribute('aria-selected'))]), [false, 'false', 'true', 'false']);
  assert.deepEqual(await page.eval(() => ['console-errors', 'console-warnings'].map((i) => { const e = document.getElementById(i); return [e.getAttribute('role'), e.getAttribute('aria-label')]; })), [['list', 'Errors'], ['list', 'Warnings']]);
  // one tab stop, its current message; the arrows, Home and End
  assert.equal(await page.eval(() => document.querySelectorAll('#console-errors .diag[tabindex="0"]').length), 1);
  await page.eval(() => document.querySelector('#console-errors .diag[tabindex="0"]').focus());
  assert.deepEqual(await message(page), { cls: 'diag', text: 'aa' });
  await page.key('ArrowDown');
  assert.deepEqual(await message(page), { cls: 'diag', text: 'bb' });
  await page.key('Home');
  assert.equal((await message(page)).text, 'aa');
  await page.key('End');
  assert.equal((await message(page)).text, 'bb');
  // its explanation: Enter opens it, the document not
  await page.key('Tab');
  assert.deepEqual(await message(page), { cls: 'diag-more', text: 'bb' });
  const docs = await page.eval(() => window.Silinx.docs.length);
  await page.key('Enter');
  assert.deepEqual(await page.eval(() => [document.activeElement.getAttribute('aria-expanded'), document.activeElement.closest('.diag').nextElementSibling.hidden, window.Silinx.docs.length]), ['true', false, docs]);
  // the list drawn again: the focus on the same message
  await page.key('ArrowDown');
  await page.eval(() => document.querySelector('#console-errors .diag[tabindex="0"]').focus());
  await page.eval(async () => { window.__row = document.activeElement; (await import('/js/console.js')).renderDiagnostics({ quiet: true }); });
  assert.equal(await page.eval(() => document.activeElement !== window.__row), true, 'drawn again');
  assert.deepEqual(await message(page), { cls: 'diag', text: 'bb' });
  // Enter: its line, the keyboard in the editor
  await page.key('Enter');
  await page.waitFor(() => document.activeElement?.closest('.cm-editor') && window.Silinx.active?.editor?.getCursor().line === 10, [], { what: 'the error\'s line with the keyboard in it' });
  // the mouse as before: a click opens it
  await page.eval(() => document.querySelector('#console-errors .diag').click());
  await page.waitFor(() => window.Silinx.active?.editor?.getCursor().line === 9, [], { what: 'the first error\'s line' });
  await setLang(page, 'pt');
  assert.deepEqual(await page.eval(() => ['console-errors', 'console-warnings', 'console-tabs'].map((i) => document.getElementById(i).getAttribute('aria-label'))), ['Erros', 'Avisos', 'Mensagens']);
  await setLang(page, 'en');
  noProblems(page);
});

uiTest('#9398 the two main dividers from the keyboard: reached by Tab, moved by the arrows, their size said and kept', E, async (page) => {
  await open(page, 'KbSplit', top('q <= a;', 'r <= a;'));
  const size = () => page.eval(() => [document.getElementById('left').offsetWidth, document.getElementById('console-wrap').offsetHeight]);
  const said = (id) => page.eval((i) => { const e = document.getElementById(i); return [e.getAttribute('role'), e.getAttribute('aria-orientation'), e.title, +e.getAttribute('aria-valuemin'), +e.getAttribute('aria-valuenow'), +e.getAttribute('aria-valuemax')]; }, id);
  const [w, c] = await size();
  await tabTo(page, '#v-split');
  await page.key('ArrowRight');
  await page.key('ArrowRight');
  await page.key('ArrowLeft');
  assert.deepEqual(await size(), [w + 10, c]);
  assert.deepEqual(await said('v-split'), ['separator', 'vertical', 'Drag to resize the panel (← → with the keyboard)', 180, w + 10, 700]);
  await tabTo(page, '#h-split');
  await page.key('ArrowUp');
  await page.key('ArrowUp');
  await page.key('ArrowDown');
  assert.deepEqual(await size(), [w + 10, c + 10]);
  assert.deepEqual(await said('h-split'), ['separator', 'horizontal', 'Drag to resize the panel (↑ ↓ with the keyboard)', 60, c + 10, 700]);
  assert.deepEqual(await page.eval(() => [parseFloat(localStorage.getItem('xl.leftW')), parseFloat(localStorage.getItem('xl.consoleH'))]), [w + 10, c + 10]);
  await setLang(page, 'pt');
  assert.deepEqual([(await said('v-split'))[2], (await said('h-split'))[2]], ['Arraste para redimensionar o painel (← → com o teclado)', 'Arraste para redimensionar o painel (↑ ↓ com o teclado)']);
  await setLang(page, 'en');
  noProblems(page);
});
