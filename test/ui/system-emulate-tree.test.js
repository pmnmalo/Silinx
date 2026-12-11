// UI (#5581, #8051 phase 5): a multi-device project's Emulate task, until it goes: the System's tree (its row: Try it
// Properties… and its Try it, the bench's; a row per node, its options and its run only (#5597: no source file, no Build): the
// Uno's Try it, the FPGA's I/O Pin Planning and Try it, its models under it), where it said "No top module is set"; Emulate
// Bench and Emulate Node gone (#8051). The FPGA's Try it runs it alone in the System Emulator, the Uno's end of their link a
// terminal (its warning exact, a byte typed echoed); Try it Properties… ticks the FPGA alone (silinx.json), which the bench's
// Try it then runs, on the bench's drawing; Portuguese.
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
const BOX = '#task-emu-panel';
const EMU = '.doc:not([hidden]) .sys-emu';
const WARN = 'WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)';
// the tree's rows, indented by their depth: each its name and its meta, as the Design pane's (#7660)
const rows = (page) => page.eval((b) => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll(`${b} .task-emu-tree li`)].map((li) => `${'  '.repeat(depth(li))}${((r) => `${r.querySelector('.lbl').textContent}${r.querySelector(':scope > .meta') ? ` ${r.querySelector(':scope > .meta').textContent}` : ''}`)(li.querySelector(':scope > .row'))}`);
}, BOX);
// a row of the tree double-clicked: the `k`th of that label
const run = (page, label, k = 0) => page.eval((b, l, i) => {
  const r = [...document.querySelectorAll(`${b} .task-emu-tree .row`)].filter((x) => x.querySelector('.lbl').textContent === l)[i];
  r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
}, BOX, label, k);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const nodes = (page) => page.eval((e) => [...new Set([...document.querySelectorAll(`${e} [data-node]`)].map((n) => n.dataset.node))], EMU);   // (its board and its FPGA's parts each tagged, #8051 phase 3)
const title = (page) => page.eval(() => window.SilinxApp.findDoc('sysemu:bench.circ.json')?.title ?? null);
// (the Design pane's rows, #6537: the project its Bench (#7660), its boards on it)
const MODELS = ['Behavioral Model (RTL)', 'Post-Synthesis Model', 'Post-Translate Model', 'Post-Map Model', 'Post-Place & Route Model'];
const EN = ['SysEmuTree', '  Try it Properties…', '  Try it', '  uno (Arduino Uno)', '    Try it', '  fpga (Digilent Basys2)', '    I/O Pin Planning', '    Try it', ...MODELS.map((m) => `      ${m}`)];

uiTest('#5581 #8051 a System\'s Emulate task: its tree of Try it, a device tried alone (its link\'s other end a terminal, said), the Try it Properties\' devices; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysEmuTree', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('SysEmuTree');
  await page.click('#task-switch .task-btn[data-task="emu"]');
  await page.waitFor((b) => [...document.querySelectorAll(`${b} .task-emu-tree .lbl`)].some((l) => l.textContent === 'uno'), [BOX], { what: 'the tree, its nodes' });
  assert.deepEqual(await rows(page), EN);
  // (its runs' icon the board's, as the Design pane's Try it)
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .task-emu-tree .row`)].map((r) => `${r.querySelector('.lbl').textContent}:${r.querySelector('.ico')?.dataset.ico}`)
    .filter((t) => /^(Try it|uno)\b/.test(t)), BOX), ['Try it Properties…:process', 'Try it:board', 'uno:board', 'Try it:board', 'Try it:board']);
  assert.equal(await page.eval((b) => document.querySelector(`${b} .task-no-top`), BOX), null, 'no "No top module is set"');
  // (the bench's Try it: its System's row's menu's)
  assert.deepEqual(await rowItems(page, BOX, 'SysEmuTree'), ['Try it']);
  await run(page, 'Try it', 2);   // (the FPGA's)
  // the FPGA alone: its board, the terminal in the Uno's place, said
  await page.waitFor((e) => document.querySelector(`${e} [data-node=fpga] .emu-pcb`) && document.querySelector(`${e} .sys-term-in`), [EMU], { what: 'the FPGA alone', timeout: 90000 });
  assert.deepEqual([await nodes(page), await title(page)], [['fpga'], 'Try it (uart_avr: fpga)']);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), [WARN]);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .sys-term-cap span`)?.textContent, EMU), 'serial · 9600 8N1');
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-run`)?.textContent === '⏸ Pause', [EMU], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.click(`${EMU} .sys-term-in`);
  await page.type('A');
  await page.key('Enter');
  await page.waitFor((e) => document.querySelector(`${e} .sys-term-out`)?.textContent === 'A\n', [EMU], { what: 'the echo', timeout: 60000 });
  // the Try it Properties: the FPGA alone, in silinx.json
  await page.click('#task-switch .task-btn[data-task="emu"]'); await run(page, 'Try it Properties…');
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
  // the bench's Try it: on its drawing, the FPGA alone
  await runRowItem(page, BOX, 'SysEmuTree', 'Try it');
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.simulating(), [], { what: 'the bench\'s Try it', timeout: 90000 });
  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click('#task-switch .task-btn[data-task="emu"]');
  await page.waitFor((b) => [...document.querySelectorAll(`${b} .task-emu-tree .lbl`)].some((l) => l.textContent === 'Propriedades do Experimentar…'), [BOX], { what: 'Portuguese' });
  assert.deepEqual(await rows(page), ['SysEmuTree', '  Propriedades do Experimentar…', '  Experimentar', '  uno (Arduino Uno)', '    Experimentar', '  fpga (Digilent Basys2)', '    Planeamento de Pinos de E/S', '    Experimentar', '      Modelo Comportamental (RTL)', '      Modelo Pós-Síntese', '      Modelo Pós-Translate', '      Modelo Pós-Map', '      Modelo Pós-Place & Route']);
  assert.deepEqual(await rowItems(page, BOX, 'SysEmuTree'), ['Experimentar']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (the bench's Try it of the FPGA alone said it again)
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), [WARN, WARN]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
