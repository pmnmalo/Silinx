// UI (#5581, #8051): a multi-device project's Try it, its Emulate task's tree retired (#8051: its System's row's Try it
// Properties… and Try it, a row per node with its I/O Pin Planning and Try it): no Emulate task, tab nor tree; no Try it row
// in the bench's Processes (#8444: its row's menu's); the FPGA's
// Try it (its row's menu, in the Design pane and in Implement's tree) runs it alone in the System Emulator, in the Design
// task, the Uno's end of their link a terminal (its warning exact, a byte typed echoed); Try it Properties… (the bench's
// Processes, web/js/bench-processes.js) ticks the FPGA alone (silinx.json), which the bench's Try it (the project's row's
// menu) then runs, on the bench's drawing; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rowItems, runRowItem } from './row-menu.js';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const EMU = '.doc:not([hidden]) .sys-emu';
const WARN = 'WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const nodes = (page) => page.eval((e) => [...new Set([...document.querySelectorAll(`${e} [data-node]`)].map((n) => n.dataset.node))], EMU);   // (its board and its FPGA's parts each tagged, #8051 phase 3)
const title = (page) => page.eval(() => window.SilinxApp.findDoc('sysemu:bench.circ.json')?.title ?? null);
// the bench's Processes' row `id` double-clicked (the project's row selected in the Design pane: the bench's Processes)
const runProc = (page, id) => page.eval((x) => document.querySelector(`#procs li[data-proc="${x}"] > .row`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), id);

uiTest('#5581 #8051 a System\'s Try it with no Emulate task: a device tried alone (its link\'s other end a terminal, said), the Try it Properties\' devices, the bench\'s Try it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysEmuTree', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('SysEmuTree');
  // no Emulate task, tab nor tree (#8051)
  assert.deepEqual(await page.eval(() => [!!document.querySelector('#task-switch .task-btn[data-task="emu"]'), !!document.getElementById('task-emu-panel'), document.querySelectorAll('.task-emu-tree').length]), [false, false, 0]);
  // the FPGA's Try it, its row's menu's: in Implement's tree as in the Design pane
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent === 'fpga' && l.getClientRects().length), [], { what: 'Implement\'s nodes' });
  assert.deepEqual(await rowItems(page, '#procs', 'fpga'), ['Try it', 'Add Source…', 'I/O Pin Planning', 'Properties…']);
  assert.deepEqual(await rowItems(page, '#procs', 'uno'), ['Try it', 'Add Source…', 'Properties…']);
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#hier .row-tag[data-tag=add]').length === 3, [], { what: 'the Design pane\'s nodes' });
  assert.equal((await rowItems(page, '#hier', 'fpga')).filter((i) => i === 'Try it').length, 1);
  // (its Try it in the System Emulator's view, whose terminal is tested here: the row's runs on the bench's drawing since
  // #8372, the view kept until #8372's phase 6)
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'fpga' } }, { emu: true }));
  // the FPGA alone: its board, in Design, the terminal in the Uno's place, said
  await page.waitFor((e) => document.querySelector(`${e} [data-node=fpga] .emu-pcb`) && document.querySelector(`${e} .sys-term-in`), [EMU], { what: 'the FPGA alone', timeout: 90000 });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  assert.deepEqual([await nodes(page), await title(page)], [['fpga'], 'Try it (uart_avr: fpga)']);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), [WARN]);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .sys-term-cap span`)?.textContent, EMU), 'serial · 9600 8N1');
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-run`)?.textContent === '⏸ Pause', [EMU], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.click(`${EMU} .sys-term-in`);
  await page.type('A');
  await page.key('Enter');
  await page.waitFor((e) => document.querySelector(`${e} .sys-term-out`)?.textContent === 'A\n', [EMU], { what: 'the echo', timeout: 60000 });
  // the Try it Properties (the bench's Processes, the project's row's): the FPGA alone, in silinx.json
  await page.treeRow('#hier', 'SysEmuTree', { exact: true });
  await page.waitFor(() => !!document.querySelector('#procs li[data-proc="sys-emu-props"]'), [], { what: 'the bench\'s Processes' });
  assert.deepEqual(await page.eval(() => ['sys-emu-props', 'sys-try'].map((x) => document.querySelector(`#procs li[data-proc="${x}"] > .row .lbl`)?.textContent ?? null)), ['Try it Properties…', null]);   // (no Try it row, #8444: the row's menu's)
  await runProc(page, 'sys-emu-props');
  await page.waitFor(() => document.querySelector('.dlg .sys-emu-props'), [], { what: 'the dialog' });
  assert.equal(await page.eval(() => document.querySelector('.dlg .dlg-title span')?.textContent), 'Try it Properties');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .sys-emu-props input')].map((b) => [b.value, b.checked])), [['uno', true], ['fpga', true]]);
  // (none ticked: refused beside its fields)
  await page.eval(() => { for (const b of document.querySelectorAll('.dlg .sys-emu-props input')) b.checked = false; [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click(); });
  assert.equal(await page.eval(() => { const e = document.querySelector('.dlg .sys-emu-props .dlg-err'); return e.hidden ? null : e.textContent; }), 'no node of uart_avr is chosen to run');   // (core's refusal, the MCP's, #6257)
  await page.eval(() => { document.querySelector('.dlg .sys-emu-props input[value=fpga]').checked = true; [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click(); });
  await page.waitConsole(/^Try it Properties: Try it runs fpga$/m);
  const json = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'SysEmuTree/silinx.json'), 'utf8'));
  for (let k = 0; k < 50 && !json().system; k++) await new Promise((r) => setTimeout(r, 100));   // (saved by the server, under its key of before, #8051's D5)
  assert.deepEqual(json().system, { emulate: { nodes: ['fpga'] } });
  // the bench's Try it (the project's row's menu): on its drawing, the FPGA alone
  await runRowItem(page, '#hier', 'SysEmuTree', 'Try it');
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.simulating(), [], { what: 'the bench\'s Try it', timeout: 90000 });
  // Portuguese: the rows' menus, the bench's Processes
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#procs li[data-proc="sys-emu-props"] > .row .lbl')?.textContent === 'Propriedades do Experimentar…', [], { what: 'Portuguese' });
    assert.equal(await page.eval(() => document.querySelector('#procs li[data-proc="sys-try"]')), null);   // (#8444)
    assert.ok((await rowItems(page, '#hier', 'SysEmuTree')).includes('Experimentar'));
    assert.equal((await rowItems(page, '#hier', 'fpga')).filter((i) => i === 'Experimentar').length, 1);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // (the bench's Try it of the FPGA alone said it again)
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), [WARN, WARN]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
