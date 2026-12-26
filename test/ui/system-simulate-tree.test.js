// UI (#5581's part 3): a multi-device project's Simulate. The Silinx interface's Simulate task shows the System's tree (its
// row: Simulation Properties… and Simulate Bench; a row per node: Simulate Device), its page saying so; the FPGA's Simulate
// Node runs it alone in a document of its own in the Simulate task, the Uno's end of their link a terminal (its warning
// exact), for the Simulation Properties' time (100 ms, its status line); Simulation Properties… ticks the FPGA alone, 30
// ms, a new stimulus file (made, said, silinx.json), a line typed at 2 ms written into it: Simulate Bench runs the FPGA
// alone for 30 ms, the line echoed. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const TREE = '.task-sim-system';
const DOC = '.doc:not([hidden]) .sys-sim-doc';
const WARN = 'WARNING: Simulate Device fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)';
// the tree's rows, indented by their depth: each its name and its meta, as the Design pane's (#7660)
const rows = (page) => page.eval((b) => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll(`${b} li`)].map((li) => `${'  '.repeat(depth(li))}${((r) => `${r.querySelector('.lbl').textContent}${r.querySelector(':scope > .meta') ? ` ${r.querySelector(':scope > .meta').textContent}` : ''}`)(li.querySelector(':scope > .row'))}`);
}, TREE);
const run = (page, label, k = 0) => page.eval((b, l, i) => [...document.querySelectorAll(`${b} .row`)].filter((x) => x.querySelector('.lbl').textContent === l)[i]
  .dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), TREE, label, k);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const problems = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
const status = (page) => page.eval((d) => document.querySelector(`${d} .doc-status`)?.textContent ?? null, DOC);
const term = (page) => page.eval((d) => document.querySelector(`${d} .sys-term-out`)?.textContent ?? null, DOC);
// (the Design pane's rows, #6537: the project, its System, its Bench, its boards on it)
// (the FPGA's modules' hierarchy before its runs, as a single device's Simulation tab, #8650: its top, their instances; the
// names not translated)
// (the FPGA's test benches under its row, none in this example: no longer its design's hierarchy, #8875)
const FPGA_HIER = [];
// (no Try it row of a device, #8966: no process tree has one, #8444)
const EN = ['SysSim', '  Simulation Properties…', '  Simulate Bench', '  uno (Arduino Uno)', '    Simulate Device', '  fpga (Digilent Basys2)', ...FPGA_HIER, '    Simulate Device'];

uiTest('#5581 a System\'s Simulate: its tree, a node simulated alone in a document of its own, the Simulation Properties (the nodes, the time, a stimulus file); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysSim', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('SysSim');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor((b) => [...document.querySelectorAll(`${b} .lbl`)].some((l) => l.textContent === 'uno'), [TREE], { what: 'the tree, its nodes' });
  assert.deepEqual(await rows(page), EN);
  assert.equal(await page.eval(() => document.querySelector('#task-empty p').textContent), 'Simulate the bench: Simulate Bench runs its devices together, a device\'s Simulate Device that device alone; the run opens here.');
  await run(page, 'Simulate Device', 1);   // (the FPGA's)
  // the FPGA alone, for 100 ms, the Simulation tab in front (#8545: the Simulate task before)
  await page.waitFor((d) => document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent === 't = 100 ms', [DOC], { what: 'its run', timeout: 60000 });
  assert.deepEqual(await page.eval(() => [window.SilinxApp.S.active.id, window.SilinxApp.S.active.title, document.getElementById('left').dataset.page ?? null]),
    ['syssim:bench.circ.json', 'Simulate (uart_avr: fpga)', 'sim']);
  assert.deepEqual(await problems(page), [WARN]);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-run-for`).textContent, DOC), 'Run 100 ms');
  // the Simulation Properties: the FPGA alone, 30 ms, a new stimulus file
  await page.click('#task-switch .task-btn[data-task="sim"]'); await run(page, 'Simulation Properties…');
  await page.waitFor(() => document.querySelector('.dlg .sys-sim-props'), [], { what: 'the dialog' });
  assert.deepEqual(await page.eval(() => [[...document.querySelectorAll('.dlg .sys-sim-props input[type=checkbox]')].map((b) => [b.value, b.checked]), document.querySelector('.dlg .sys-sim-ms').value,
    [...document.querySelector('.dlg .sys-sim-stimulus').options].map((o) => o.textContent)]), [[['uno', true], ['fpga', true]], '100', ['(none)', 'New: uart_avr.stim.json']]);
  // (a time out of range: refused beside its fields)
  await page.eval(() => { document.querySelector('.dlg .sys-sim-ms').value = '0'; [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click(); });
  assert.equal(await page.eval(() => document.querySelector('.dlg .sys-sim-props .dlg-err').textContent), 'its run\'s time: more than 0 and at most 10000 ms (10 s)');
  // (no node ticked: core's refusal, the MCP's, #6257)
  await page.eval(() => { document.querySelector('.dlg .sys-sim-ms').value = '30'; for (const b of document.querySelectorAll('.dlg .sys-sim-props input[type=checkbox]')) b.checked = false; [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click(); });
  assert.equal(await page.eval(() => document.querySelector('.dlg .sys-sim-props .dlg-err').textContent), 'no device of uart_avr is chosen to run');
  await page.eval(() => { for (const b of document.querySelectorAll('.dlg .sys-sim-props input[type=checkbox]')) b.checked = true; });
  // (both in Portuguese)
  assert.deepEqual(await page.eval(async () => { const i = await import('/js/i18n.js'); i.setLanguage('pt'); try { return ['no device of uart_avr is chosen to run', 'its run\'s time: more than 0 and at most 10000 ms (10 s)'].map(i.t); } finally { i.setLanguage('en'); } }),
    ['nenhum dispositivo de uart_avr está escolhido para correr', 'o tempo da sua corrida: mais de 0 e no máximo 10000 ms (10 s)']);
  await page.eval(() => {
    document.querySelector('.dlg input[value=uno]').checked = false;
    document.querySelector('.dlg .sys-sim-ms').value = '30';
    document.querySelector('.dlg .sys-sim-stimulus').value = 'new:uart_avr.stim.json';
    [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click();
  });
  await page.waitConsole(/^Simulation Properties: Simulate Bench runs fpga for 30 ms, its stimulus uart_avr\.stim\.json$/m);
  assert.ok((await lines(page)).includes('Simulation Properties: uart_avr.stim.json made, the bench\'s stimulus file (its controls and the text typed, at their times).'));
  const ws = (f) => path.join(env.server.workspace, 'SysSim', f);
  assert.deepEqual(JSON.parse(fs.readFileSync(ws('uart_avr.stim.json'), 'utf8')), { format: 'silinx-stimulus', version: 1, controls: [], type: [], expect: [] });
  for (let k = 0; k < 50 && !JSON.parse(fs.readFileSync(ws('silinx.json'), 'utf8')).system; k++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(JSON.parse(fs.readFileSync(ws('silinx.json'), 'utf8')).system, { simulate: { nodes: ['fpga'], ms: 30, stimulus: 'uart_avr.stim.json' } });
  // a line typed at 2 ms; Simulate Bench: the FPGA alone for 30 ms, the line echoed
  fs.writeFileSync(ws('uart_avr.stim.json'), JSON.stringify({ format: 'silinx-stimulus', version: 1, controls: [], type: [{ terminal: 'serial', text: 'A\n', at_ns: 2e6 }] }));
  await page.click('#task-switch .task-btn[data-task="sim"]'); await run(page, 'Simulate Bench');
  await page.waitFor((d) => document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent === 't = 30 ms', [DOC], { what: 'its run', timeout: 60000 });
  assert.deepEqual([await page.eval(() => window.SilinxApp.S.active.title), await term(page)], ['Simulate (uart_avr)', 'A\n']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-run-for`).textContent, DOC), 'Run 30 ms');
  // (one node ticked: its run named as Simulate Device's, as Emulate's, #5581)
  assert.deepEqual(await problems(page), [WARN, WARN]);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor((b) => [...document.querySelectorAll(`${b} .lbl`)].some((l) => l.textContent === 'Propriedades da Simulação…'), [TREE], { what: 'Portuguese' });
  assert.deepEqual(await rows(page), ['SysSim', '  Propriedades da Simulação…', '  Simular a Bancada', '  uno (Arduino Uno)', '    Simular Dispositivo', '  fpga (Digilent Basys2)', ...FPGA_HIER, '    Simular Dispositivo']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
