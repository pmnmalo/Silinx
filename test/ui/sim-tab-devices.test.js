// UI (#11282): the Simulation tab of a bench of several devices. Its rows are indented as a single device's: each level one
// step to the right of its parent's, whatever the row's kind (their icons' left edges measured), the Implementation tab's
// too, a process's state after its name. With a test bench simulated the tree stays: the project's row with its [Circuit]
// badge, Simulation Properties… and Simulate Bench, each device's row and its runs; the simulated test bench's row, under
// its own FPGA's (two FPGAs' too; one of the Library's under the Library's), opens into its
// instances and processes, the Objects under the tree; the same again once it is closed. From the keyboard; the project
// loaded again; a source in front; Simulate Device meanwhile. A single device's tab the same tree, its device's row in it.
// Portuguese. No warnings. The three tabs' rows alike, and test benches in every place: test/ui/trees-alike.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = 'module fsm(input clk, input rst, output reg q);\n  always @(posedge clk) begin : state_register\n    if (rst) q <= 0; else q <= ~q;\n  end\nendmodule\n';
const tb = (name, uut = 'fsm') => `\`timescale 1ns/1ps\nmodule ${name};\n  reg clk = 0, rst = 1; wire q;\n  ${uut} uut(.clk(clk), .rst(rst), .q(q));\n  always #5 clk = ~clk;\n  initial begin : stim\n    #20 rst = 0; #100 $finish;\n  end\nendmodule\n`;

// the tab's rows shown: each its depth, its name and its meta, its badges and its icon's left edge
const tree = (page, box = '#task-sim-page') => page.eval((s) => [...document.querySelectorAll(`${s} .tree li > .row`)].filter((r) => r.getClientRects().length && r.querySelector('.lbl')).map((r) => {
  let d = 0; for (let p = r.parentElement.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++;
  const meta = r.querySelector(':scope > .meta, :scope > .isim-mod')?.textContent;
  return { d, text: `${r.querySelector('.lbl').textContent}${meta ? ` ${meta}` : ''}`, badges: [...r.querySelectorAll('.badge')].map((b) => b.textContent), x: Math.round(r.querySelector('.ico').getBoundingClientRect().left * 10) / 10, sel: r.classList.contains('sel') };
}), box);
const names = (rows) => rows.map((r) => `${'  '.repeat(r.d)}${r.text}`);
/** Every row one step to the right of its parent's, the same step. */
function indented(rows, what) {
  const step = Math.min(...rows.filter((r) => r.d === 1).map((r) => r.x)) - rows[0].x;
  assert.ok(step > 8 && step < 20, `${what}: a step of ${step}`);
  assert.deepEqual(rows.map((r) => [r.text, r.x]), rows.map((r) => [r.text, Math.round((rows[0].x + r.d * step) * 10) / 10]), `${what}: each level one step`);
}
const act = (page, label, type = 'dblclick', k = 0) => page.eval((l, t, i) => {
  const row = [...document.querySelectorAll('#task-sim-page .row')].filter((r) => r.getClientRects().length && r.querySelector('.lbl')?.textContent === l)[i];
  row.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: 60, clientY: 200 }));
}, label, type, k);
const simulated = (page, mod) => page.waitFor((m) => window.Silinx.active?.id === `isim:${m}` && window.Silinx.active.view && !window.Silinx.active.view.state.running && document.querySelector('#task-sim-host .isim-objs tbody tr'), [mod], { what: `${mod} simulated`, timeout: 60000 });
const objects = (page) => page.eval(() => [...document.querySelectorAll('#task-sim-host .isim-objs tbody tr')].filter((r) => r.getClientRects().length).map((r) => r.textContent.match(/clk|rst|q/)?.[0]));
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const shown = (page, text) => page.waitFor((t) => [...document.querySelectorAll('#task-sim-page .lbl')].some((l) => l.getClientRects().length && l.textContent === t), [text], { what: text });

// (the Uno alone: the link's other end is not run, the bench's: exact)
const WARN = ['WARNING: Simulate Device uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)'];
const TOP = ['Devs', '  Simulation Properties…', '  Simulate Bench', '  uno (Arduino Uno)', '    Simulate Device', '  fpga (Digilent Basys2)'];
const LIST = [...TOP, '    tb_fsm : fsm', '      uut : fsm', '    tb_two : fsm', '      uut : fsm', '    Simulate Device'];
const OPEN = [...TOP, '    tb_fsm : fsm', '      uut : fsm', '        always_2', '      always_5', '      initial_6', '    tb_two : fsm', '      uut : fsm', '    Simulate Device'];

uiTest('#11282 several devices: the rows one step a level, the devices\' rows and runs before, during and after a simulation; the keyboard; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Devs', template: 'uart-avr', files: { 'fpga/src/fsm.v': FSM, 'fpga/sim/tb_fsm.v': tb('tb_fsm'), 'fpga/sim/tb_two.v': tb('tb_two') }, roles: { 'fpga/sim/tb_fsm.v': 'sim', 'fpga/sim/tb_two.v': 'sim' } });
  await page.openProject('Devs');
  await page.task('sim');
  await shown(page, 'tb_fsm : fsm');
  const before = await tree(page);
  assert.deepEqual(names(before), LIST);
  indented(before, 'nothing simulated');
  // simulated: the same tree, its row open into its instances and processes, its badges
  await act(page, 'tb_fsm : fsm');
  await simulated(page, 'tb_fsm');
  const during = await tree(page);
  assert.deepEqual(names(during), OPEN);
  indented(during, 'simulated');
  assert.deepEqual(during.filter((r) => r.badges.length).map((r) => [r.text, r.badges]), [['Devs', ['Circuit']], ['tb_fsm : fsm', ['Waveform', 'Verilog']], ['tb_two : fsm', ['Waveform', 'Verilog']]]);
  assert.deepEqual(during.filter((r) => r.sel).map((r) => r.text), ['tb_fsm : fsm']);
  assert.deepEqual(await objects(page), ['clk', 'rst', 'q']);
  // the keyboard: down to its unit under test, its process, folded and unfolded; the Objects the selected instance's
  const key = (k) => page.eval((x) => { const t = document.querySelector('#task-sim-host .isim-tree .tree'); t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: x, bubbles: true, cancelable: true })); }, k);
  const sel = async () => (await tree(page)).filter((r) => r.sel).map((r) => r.text);
  await key('ArrowDown'); assert.deepEqual(await sel(), ['uut : fsm']);
  await key('ArrowDown'); assert.deepEqual(await sel(), ['always_2']);
  await key('ArrowLeft'); await key('ArrowLeft');
  assert.deepEqual([await sel(), names(await tree(page))], [['uut : fsm'], OPEN.filter((r) => !/always_2/.test(r))]);
  await key('ArrowRight'); assert.deepEqual(names(await tree(page)), OPEN);
  for (const k of ['ArrowUp', 'ArrowUp']) await key(k);
  assert.deepEqual(await sel(), ['fpga (Digilent Basys2)']);
  // an instance's menu, SSim's; the test bench's its commands too
  const menu = async (label) => { await act(page, label, 'contextmenu'); const m = await page.eval(() => [...document.querySelector('.isim-menu-root').querySelectorAll('.mi, .item, .lbl, li, button')].map((x) => x.textContent)); await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))); return m.join('|'); };
  assert.match(await menu('uut : fsm'), /Add to Wave Window/);
  assert.match(await menu('tb_fsm : fsm'), /Mutation Check…/);
  // the other test bench simulated from its row, then the first one's brought to the front from its own: not run again
  await act(page, 'tb_two : fsm');
  await simulated(page, 'tb_two');
  const two = await tree(page);
  assert.deepEqual(names(two), [...TOP, '    tb_fsm : fsm', '      uut : fsm', '    tb_two : fsm', '      uut : fsm', '        always_2', '      always_5', '      initial_6', '    Simulate Device']);
  indented(two, 'the other one simulated');
  await page.eval(() => { window.SilinxApp.findDoc('isim:tb_fsm')._mine = true; });
  await act(page, 'tb_fsm : fsm');
  await simulated(page, 'tb_fsm');
  assert.equal(await page.eval(() => window.Silinx.active._mine), true, 'the same simulation');
  assert.deepEqual([names(await tree(page)), await sel()], [OPEN, ['tb_fsm : fsm']]);
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tb_two')));
  // a source in front: the tree stays
  await page.eval(() => window.SilinxApp.openFile('fpga/src/fsm.v'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:fpga/src/fsm.v', [], { what: 'the source' });
  await page.click('#left-tabs .tab[data-page="sim"]');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_fsm', [], { what: 'the simulation in front again' });
  assert.deepEqual(names(await tree(page)), OPEN);
  // Portuguese: the runs' names, not the design's
  await setLang(page, 'pt'); await shown(page, 'Simular a Bancada');
  assert.deepEqual(names(await tree(page)), OPEN.map((r) => r.replace('Simulation Properties…', 'Propriedades da Simulação…').replace('Simulate Bench', 'Simular a Bancada').replace('Simulate Device', 'Simular Dispositivo')));
  await setLang(page, 'en'); await shown(page, 'Simulate Bench');
  // the page loaded again, the simulation open: the same tree
  await page.reload(); await page.booted({ startup: true });
  await page.waitFor(() => window.SilinxApp.findDoc('isim:tb_fsm')?.view, [], { what: 'the simulation open again', timeout: 60000 });
  await page.simulation(); await simulated(page, 'tb_fsm');
  assert.deepEqual(names(await tree(page)), OPEN);
  // a device and the bench simulated meanwhile: each in a document of its own, the tree as it is
  for (const label of ['Simulate Device', 'Simulate Bench']) {
    await act(page, label);
    await page.waitFor((l) => window.Silinx.active?.id === 'syssim:bench.circ.json' && /^t = 100 ms$/.test(window.Silinx.active.el.querySelector('.doc-status')?.textContent) && window.Silinx.active.title.includes(':') === (l === 'Simulate Device'), [label], { what: label, timeout: 90000 });
    assert.deepEqual(names(await tree(page)), OPEN, label);
  }
  // closed: the list as it was
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tb_fsm')));
  await page.simulation(); await shown(page, 'uut : fsm');
  const after = await tree(page);
  assert.deepEqual(names(after), LIST);
  indented(after, 'closed');
  assert.deepEqual(await problems(page), WARN);
}, { timeout: 240000 });

uiTest('#11282 two FPGAs, a test bench each: the simulated one\'s row opens under its own; the Library\'s under the Library\'s row; a design module\'s under its device', E, async (page) => {
  await makeProject(env, { name: 'TwoF', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/TwoF/file?path=${encodeURIComponent(f)}`, text);
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/TwoF/file?path=bench.circ.json', undefined, { text: true }));
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'fa', 0), part('N2', 'fb', 400)], wires: [] }, null, 2), 'fa/src/fsm.v': FSM, 'fb/src/fsm.v': FSM.replace('state_register', 'other'), 'fb/src/lone.v': FSM.replace('module fsm', 'module lone'),
    'fa/sim/tb_a.v': tb('tb_a'), 'fb/sim/tb_b.v': tb('tb_b'), 'lib/src/common.v': FSM.replace('module fsm', 'module common'), 'lib/sim/tb_common.v': tb('tb_common', 'common') };
  for (const [f, text] of Object.entries(files)) await put(f, text);
  await page.openProject('TwoF');
  await page.task('sim'); await shown(page, 'tb_b : fsm');
  const LIB = ['  Library (lib/)', '    tb_common : common', '      uut : common'];
  const own2 = ['      uut : fsm', '        always_2', '      always_5', '      initial_6'], runs = ['TwoF', '  Simulation Properties…', '  Simulate Bench'];
  const dev = (id, rows) => [`  ${id} (Digilent Basys2)`, ...rows, '    Simulate Device'], shut = (n) => [`    ${n} : fsm`, '      uut : fsm'], opened = (n) => [`    ${n} : fsm`, ...own2];
  assert.deepEqual(names(await tree(page)), [...runs, ...dev('fa', shut('tb_a')), ...dev('fb', shut('tb_b')), ...LIB]);
  for (const n of ['tb_b', 'tb_a']) {
    await act(page, `${n} : fsm`);
    await simulated(page, n);
    const rows = await tree(page);
    assert.deepEqual(names(rows), [...runs, ...dev('fa', (n === 'tb_a' ? opened : shut)('tb_a')), ...dev('fb', (n === 'tb_b' ? opened : shut)('tb_b')), ...LIB], n);
    indented(rows, n);
  }
  // the Library's test bench: under the Library's row
  await page.eval(() => { window.SilinxApp.runSimulation('tb_common'); });
  await simulated(page, 'tb_common');
  const lib = await tree(page);
  assert.deepEqual(names(lib), [...runs, ...dev('fa', shut('tb_a')), ...dev('fb', shut('tb_b')), '  Library (lib/)', '    tb_common : common', '      uut : common', '        always_2', '      always_5', '      initial_6']);
  indented(lib, 'the Library\'s');
  // a design module simulated: the first row under its device
  await page.eval(() => { window.SilinxApp.runSimulation('lone'); });
  await simulated(page, 'lone');
  assert.deepEqual(names(await tree(page)), [...runs, ...dev('fa', shut('tb_a')), ...dev('fb', ['    lone', '      always_2', ...shut('tb_b')]), ...LIB]);
  assert.deepEqual(await problems(page), []);
}, { timeout: 240000 });

uiTest('#11282 the Implementation tab: one step a level, a process\'s state after its name; several devices\' too; a single device\'s Simulation tab its device\'s row', E, async (page) => {
  const impl = async (name) => {
    await page.openProject(name); await page.implementation(); await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent.startsWith('Generate Programming File')), [], { what: 'the processes' });
    indented(await tree(page, '#procs'), name);
  };
  await makeProject(env, { name: 'ImplDevs', template: 'uart-avr' });
  await impl('ImplDevs');
  await makeProject(env, { name: 'One', board: 'basys2', top: 'fsm', files: { 'basys2/src/fsm.v': FSM, 'basys2/sim/tb_fsm.v': tb('tb_fsm') }, roles: { 'basys2/sim/tb_fsm.v': 'sim' } });
  await impl('One');
  await page.eval(() => { Object.assign(window.SilinxApp.S.status, { synth: 'ok', impl: 'stale' }); window.SilinxApp.renderProcesses(); });
  indented(await tree(page, '#procs'), 'with states');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#procs .status')].map((s) => [s.previousElementSibling.textContent, s.dataset.status, s.getAttribute('aria-label'), s.getClientRects().length > 0 && s.getBoundingClientRect().width])),
    [['Synthesize - Yosys', 'ok', 'Done', 16], ['Implement Design', 'stale', 'Out of date', 16]]);
  // a single device's Simulation tab: the project, its device, its test bench
  await page.simulation(); await shown(page, 'tb_fsm : fsm');
  assert.deepEqual(names(await tree(page)), ['One', '  Basys2 (xc3s250e-4-cp132)', '    tb_fsm : fsm', '      uut : fsm', '    Simulate Device']);
  await act(page, 'tb_fsm : fsm', 'click');
  await simulated(page, 'tb_fsm');
  const one = await tree(page);
  assert.deepEqual(names(one), ['One', '  Basys2 (xc3s250e-4-cp132)', '    tb_fsm : fsm', '      uut : fsm', '        always_2', '      always_5', '      initial_6', '    Simulate Device']);
  indented(one, 'a single device\'s');
  assert.deepEqual(await problems(page), []);
}, { timeout: 240000 });
