// UI (#1204, #8051): a single device's Try it in the Tasks interface, where Tasks ▸ Emulate's Processes were (its tab named
// Emulate, #1212: the top module's I/O Pin Planning and Emulate with its models, under the design's hierarchy, #5789) until
// the Emulate task was retired (#8051): no Emulate task, tab, panel nor tree; Implement's tree has the top's Try it beside
// its I/O Pin Planning (#5642: its Text view and Check button), no Emulate nor its models (web/js/processes.js tryProcs),
// run by a double-click, its board (Try it's, sysemu:…) in the Design task; the toolbar's flow step Try it the same; I/O
// Pin Planning opened on the Design page (#8085); in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const SYS = `sysemu:${BENCH_PATH}`;

async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
}
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// Implement's tree: its rows' labels, shown
const implRows = (page) => page.eval(() => [...document.querySelectorAll('#procs li')].filter((li) => li.getClientRects().length).map((li) => li.querySelector(':scope > .row .lbl').textContent));
const go = async (page, t) => { await page.click(`#task-switch .task-btn[data-task="${t}"]`); await page.waitFor((x) => document.documentElement.dataset.task === x, [t]); };
// Try it's board opened, in front, in the Design task; closed
async function tried(page, what) {
  await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what, timeout: 120000 });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit', `${what}: in Design`);
  await page.eval((d) => window.SilinxApp.closeDoc(window.SilinxApp.findDoc(d)), SYS);
}

uiTest('#1204 #5642 #8051 Tasks: no Emulate; the top\'s Try it in Implement\'s tree beside its I/O Pin Planning and the toolbar\'s, run from there, its board in Design; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryProcs', template: 'blinky-fpga' });
  await page.setViewport(1680, 1050);
  await tasksInterface(page);
  await page.openProject('TryProcs');
  // no Emulate task, nor its tab, panel and tree (#8051): Design, Simulate, Implement
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.dataset.task)), ['edit', 'sim', 'impl']);
  assert.deepEqual(await page.eval(() => [...['task-emu-tab', 'task-emu-panel', 'task-emu-files', 'task-emu-bar'].map((id) => !!document.getElementById(id)), document.querySelectorAll('.task-emu-tree').length]),
    [false, false, false, false, 0]);
  // Implement's tree: the top's I/O Pin Planning and Try it, no Emulate nor its models
  await go(page, 'impl');
  await page.waitFor(() => document.querySelector('#procs li[data-proc="try"]')?.getClientRects().length > 0, [], { what: 'Implement\'s Try it' });
  const rows = await implRows(page);
  assert.ok(rows.includes('I/O Pin Planning') && rows.includes('Try it'), rows.join(', '));
  for (const p of ['Emulate', 'Emulate Behavioral Model (RTL)', 'Emulate Post-Synthesis Model', 'Behavioral Model (RTL)']) assert.ok(!rows.includes(p), `${p} in Implement`);
  // (its icon the board's)
  assert.equal(await page.eval(() => document.querySelector('#procs li[data-proc="try"] > .row .ico')?.dataset.ico), 'board');
  // Try it double-clicked: the top on its board, in Design, said
  await page.dblclick('#procs li[data-proc="try"] > .row');
  await tried(page, 'Try it from Implement');
  await page.waitConsole(/^Try it: top on its board$/m);
  // the toolbar's flow step: Try it, the same
  assert.deepEqual(await page.eval(() => { const b = document.querySelector('#toolbar .m-step[data-step="try"]'); return [b?.textContent.trim(), b?.title]; }), ['Try it', 'Try it: the design on its board']);
  assert.equal(await page.eval(() => document.querySelector('#toolbar .m-step[data-step="emulate"]')), null, 'no Emulate step');
  await page.eval(() => document.querySelector('#toolbar .m-step[data-step="try"]').click());
  await tried(page, 'Try it from the toolbar');
  // I/O Pin Planning from Implement: on the Design page, brought forward (#8085)
  await go(page, 'impl');
  await page.dblclick('#procs li[data-proc="pins"] > .row');
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'pins', [], { what: 'the pin planner' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  // in Portuguese: Implement's row, the toolbar's step
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await go(page, 'impl');
    await page.waitFor(() => document.querySelector('#procs li[data-proc="try"] > .row .lbl')?.textContent === 'Experimentar', [], { what: 'Portuguese' });
    assert.equal(await page.eval(() => document.querySelector('#procs li[data-proc="pins"] > .row .lbl').textContent), 'Planeamento de Pinos de E/S');
    assert.equal(await page.eval(() => document.querySelector('#toolbar .m-step[data-step="try"]').title), 'Experimentar: o projeto na sua placa');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .lbl')].map((l) => l.textContent)), ['Projetar', 'Simular', 'Implementar']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await noWarnings(page);
}, { build: DEV, timeout: 300000 });
