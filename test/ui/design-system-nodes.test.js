// UI (#5414, #5416's phase 2): a multi-device project's nodes as branches of the Design pane (core/project-device-info.js). Under the
// bench's row (the project's, its System document of before migrated onto it when it opens, #7925): the Arduino with its
// firmware, the FPGA node with its module's hierarchy, the terminal; the circuit node the bench itself, no row of its own.
// Their processes: the bench's View/Edit, Check and Emulate;
// an FPGA node's Check Syntax (run: its line) and RTL schematic; a microcontroller's View/Edit Bench. Portuguese; no
// warnings. Both interfaces. (A project with one node, an FPGA or a design project, is drawn as before: its own tests.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BENCH = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
  parts: [{ id: 'S1', type: 'logic-switch', x: 8, y: 25 }, { id: 'D2', type: 'led', x: 12, y: 26, color: 'green' }], wires: [] };
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'lab', nodes: [
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/hello.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
  { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { clk: 'B8', rx: 'J3', tx: 'A3' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 },
  { id: 'term', kind: 'terminal', interfaces: [], x: 0, y: 200 },
  { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 300, y: 200 },
], links: [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' }] }, null, 2);
const HEX = ':00000001FF\n';
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// the bench's branches (its row the project's, #7925): each node's label and meta, and its children's labels
const branches = (page) => page.eval(() => {
  const sys = [...document.querySelectorAll('#hier li')].find((li) => li.querySelector(':scope > .row .lbl')?.textContent.trim() === 'Nodes');
  return [...sys.querySelectorAll(':scope > ul > li')].map((li) => [li.querySelector(':scope > .row .lbl').textContent.trim(), li.querySelector(':scope > .row .meta')?.textContent.trim() || '',
    [...li.querySelectorAll(':scope > ul > li > .row .lbl')].map((l) => l.textContent.trim())]);
});
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent.trim()).filter((t) => t !== 'Design Summary/Reports' && t !== 'Resumo do Projeto/Relatórios'));

uiTest('#5414 a multi-device project\'s nodes as the Design pane\'s branches, each with its files and processes; Portuguese', E, async (page) => {
  // (a multi-device project of before format 6, its System document migrated onto its bench, its circuit node's, when it opens:
  // the only reader of a System document, #7925)
  await makeProject(env, { name: 'Nodes', template: 'uart-fpga', files: { 'lab.sys.json': SYS, 'bench.circ.json': JSON.stringify(BENCH, null, 2), 'fw/hello.hex': HEX } });
  oldSystemProject(env, 'Nodes');
  await page.openProject('Nodes');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'the nodes' });
  const b = await branches(page);
  assert.deepEqual(b.map(([l, m]) => [l, m]), [['uno', '(Arduino Uno)'], ['fpga', '(Digilent Basys2)'], ['term', '']]);   // (#8302: no constraints rows; before, the project's constraints, in no device's folder: under the bench, #8069)
  assert.deepEqual(b[0][2], ['hello.hex']);
  assert.equal(b[1][2][0], 'uart');
  assert.deepEqual(b[2][2], []);
  // (the circuit node the bench itself, #7925: its row the project's, a circuit's, no branch of its own nor a row among the
  // project's other rows (nor the bench's own modules, #7666))
  assert.deepEqual(await page.eval(() => { const r = document.querySelector('#hier li > .row'); return [r.querySelector('.lbl').textContent.trim(), r.querySelector('.badge')?.textContent]; }), ['Nodes', 'Circuit']);
  assert.equal(await page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].filter((l) => l.textContent.trim() === 'bench').length), 0);
  // the processes: the bench's, a microcontroller's, an FPGA node's
  await page.treeRow('#hier', 'Nodes', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Check Bench'), [], { what: 'the System\'s processes' });
  assert.deepEqual(await procs(page), ['View/Edit Bench', 'Check Bench', 'Try it', 'Simulate Bench', 'Simulation Properties…', 'Try it Properties…', 'Implement Bench', 'Build Plan', 'Build All', 'Connected Boards', 'Program All']);   // (Implement Bench, #5446; Build Plan, Build All, #5489)
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => ![...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Check Bench'), [], { what: 'the node\'s processes' });
  assert.deepEqual(await procs(page), ['View/Edit Bench', 'Build', 'View Memory Report', 'Program', 'Try it', 'Simulate Node']);   // (its sketch's, #5503)
  await page.treeRow('#hier', 'fpga', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Check Syntax'), [], { what: 'the FPGA node\'s processes' });
  assert.deepEqual(await procs(page), ['View/Edit Bench', 'I/O Pin Planning', 'Check Syntax', 'View RTL Schematic', 'Synthesize', 'View Synthesis Report', 'Implement Design', 'View Static Timing Report', 'Generate Programming File', 'Program Node', 'Try it', 'Behavioral Model (RTL)', 'Post-Synthesis Model', 'Post-Translate Model', 'Post-Map Model', 'Post-Place & Route Model', 'Simulate Node']);   // (on its own board, #5446)
  await page.treeRow('#procs', 'Check Syntax', { exact: true, dbl: true });
  await page.waitConsole(/^Process "Check Syntax" completed successfully$/m);
  // (its module's row: its node's processes, no flow on the project's default device, #5443)
  await page.treeRow('#hier', 'uart', { exact: true });
  await page.waitFor(() => ![...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'View/Edit Bench'), [], { what: 'the module\'s processes' });
  assert.deepEqual(await procs(page), ['Check Syntax', 'View RTL Schematic']);
  await page.treeRow('#hier', 'fpga', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'View/Edit Bench'), [], { what: 'the node\'s processes again' });
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Ver/Editar Bancada'), [], { what: 'the processes in Portuguese' });
  assert.deepEqual(await procs(page), ['Ver/Editar Bancada', 'Planeamento de Pinos de E/S', 'Verificar Sintaxe', 'Ver Esquemático RTL', 'Sintetizar', 'Ver o Relatório de Síntese', 'Implementar Projeto', 'Ver o Relatório de Temporização Estática', 'Gerar Ficheiro de Programação', 'Programar Nó', 'Experimentar', 'Modelo Comportamental (RTL)', 'Modelo Pós-Síntese', 'Modelo Pós-Translate', 'Modelo Pós-Map', 'Modelo Pós-Place & Route', 'Simular o Nó']);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
