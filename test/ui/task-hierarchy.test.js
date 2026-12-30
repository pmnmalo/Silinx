// UI (#5789): the Tasks interface's Implement and Simulate side panels (Emulate's too until #8051), one layout
// (web/js/task-hierarchy.js): the project, its device (a Circuit project's Design, #6537), then the task's own rows:
// Implement's, the top module (no source's badge) and its processes. Simulate's (#8875): the project's test benches alone, no
// project's nor device's row above them, each named with the module it tests (`tb_top (top)`), its instances under it, its
// unit under test (`uut : module`) among them (#8840: under the project and its device; the device's modules' hierarchy with
// each test bench under the module it tests before, #8650), with none the module and model prompts alone; a bench of
// several devices' FPGA device's test benches under that device's row, one level. The
// hierarchy's names not translated, no process's menu on them; in Portuguese. No warnings. (Try it no row of
// Implement's, #8444: test/ui/tasks-emu-procs.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input clk, input [3:0] sw, output [3:0] led, output x);\n  assign led = sw;\n  inv u1(.a(clk), .y(x));\nendmodule\n';
const INV = 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n';
const TB = 'module tb_top;\n  reg clk = 0; reg [3:0] sw = 0; wire [3:0] led; wire x;\n  top uut(.clk(clk), .sw(sw), .led(led), .x(x));\n  always #5 clk = ~clk;\n  initial #100 $finish;\nendmodule\n';
// (its board's name, its device beside it, #6895)
const DEV = 'Basys2 (xc3s250e-4-cp132)';
const TBINV = 'module tb_inv;\n  reg a = 0; wire y;\n  inv x(.a(a), .y(y));\n  initial #10 $finish;\nendmodule\n';
const FSM = JSON.stringify({ format: 'silinx-fsm', version: 1, name: 'm', inputs: [{ name: 'a', width: 1 }], outputs: [], states: [{ id: 's0', name: 'S0', x: 100, y: 100 }], transitions: [], reset: 's0', clock: 'clk' });

async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
  await page.setViewport(1680, 1050);
}
// a side panel's rows, indented by their depth (shown ones): a row's name, then its meta (a device's, #7660)
const rows = (page, sel) => page.eval((s) => {
  const box = document.querySelector(s);
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p && box.contains(p); p = p.parentElement.closest('li')) d++; return d; };
  return [...box.querySelectorAll('li')].filter((li) => li.getClientRects().length).map((li) => `${'  '.repeat(depth(li))}${li.querySelector(':scope > .row .lbl, :scope > .row select option:checked')?.textContent ?? '?'}${li.querySelector(':scope > .row > .meta') ? ` ${li.querySelector(':scope > .row > .meta').textContent}` : ''}`);
}, sel);
// the badges and metas below the hierarchy's two rows (the bench's [Circuit], the device's meta, #7660: the top and its
// processes have none)
const badges = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .badge, ${s} .meta`)].filter((b) => !!b.closest('li').parentElement.closest('li')?.parentElement.closest('li')).length, sel);
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
}
const task = (page, t) => page.task(t);   // (impl: Design's Implementation tab, #8388)

uiTest('#5789 Implement: the project, its device, the top (no badge) and its processes; Simulate: the project\'s row (#9129), the test benches under it, each naming the module it tests (#9131), its unit under test under it (#8875); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Hier', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP, 'basys2/src/inv.v': INV, 'sim/tb_top.v': TB }, roles: { 'sim/tb_top.v': 'sim' } });
  await tasksInterface(page);
  await page.openProject('Hier');
  // Implement: its processes under the top, under the device, under the project
  await task(page, 'impl');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'Design Summary/Reports'), [], { what: 'Implement\'s processes' });
  const impl = await rows(page, '#procs');
  assert.deepEqual(impl.slice(0, 5), ['Hier', `  ${DEV}`, '    top', '      Design Summary/Reports', '      I/O Pin Planning']);
  for (const p of ['Implement Design', 'Generate Programming File']) assert.ok(impl.includes(`      ${p}`), `${p}: ${impl}`);
  assert.equal(await badges(page, '#procs'), 0, 'no source\'s badge');
  // (the hierarchy's rows: no process's menu)
  await page.eval(() => document.querySelector('#procs .row.proc-hier').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 120 })));
  assert.equal(await page.eval(() => !!document.querySelector('.menu-popup')?.getClientRects().length), false, 'no menu');
  // Simulate: the project's row (#9129), the test bench under it named with the module it tests (#9131), its unit under test
  // under it, its submodule under that (sim/ the bench's own, at the device's step, #11282; #8840: not the design's hierarchy)
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench')?.getClientRects().length > 0, [], { what: 'Simulate\'s test benches' });
  const SIM = ['Hier', `  ${DEV}`, '    Simulate Device', '  tb_top : top', '    uut : top', '      u1 : inv'], PT = SIM.map((r) => r.replace('Simulate Device', 'Simular Dispositivo'));
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), SIM);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .badge')].map((b) => b.textContent)), ['Waveform', 'Verilog'], 'each test bench\'s own (#11737), its instances none');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-bench')].map((li) => li.dataset.uut)), ['top']);
  // (the project's row: the Design pane's and the Implementation tab's, its [Add] New Test Bench…; translated)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-top > .row .row-tag')].map((t) => [t.textContent, t.title])), [['Add', 'New Test Bench…']]);
  // (clicked: the Test Bench Wizard; nothing simulated)
  await page.click('#task-sim-panel li.task-sim-top > .row .row-tag');
  await page.waitDialog('Test Bench Wizard');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => window.SilinxApp.S.docs.some((d) => /^isim:/.test(d.id))), false, 'not simulated');
  // the test bench's twisty folds its rows; a click on its row simulates it, as before
  const fold = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-benches .row')].find((r) => r.querySelector('.lbl')?.textContent === 'tb_top : top').querySelector('.twisty').click());
  await fold();
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), ['Hier', `  ${DEV}`, '    Simulate Device', '  tb_top : top']);
  await fold();
  // in Portuguese: the names as they are, the processes and the [Add] tag translated
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), PT);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-top > .row .row-tag')].map((t) => [t.textContent, t.title])), [['Adicionar', 'Nova Bancada de Teste…']]);
  await task(page, 'impl');
  assert.deepEqual((await rows(page, '#procs')).slice(0, 5), ['Hier', `  ${DEV}`, '    top', '      Resumo do Projeto/Relatórios', '      Planeamento de Pinos de E/S']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
});

uiTest('#5789 Simulate with no test bench: the project\'s row, its device\'s, the prompts under it (#9129, #11282; no hierarchy, #8840); a Circuit project\'s test benches under its row too', E, async (page) => {
  await makeProject(env, { name: 'HierNoTb', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP, 'basys2/src/inv.v': INV } });
  await tasksInterface(page);
  await page.openProject('HierNoTb');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-choice')?.getClientRects().length > 0, [], { what: 'the prompts' });
  const r = await rows(page, '#task-sim-panel .task-sim-benches');
  assert.equal(r.length, 5, String(r));
  assert.equal(r[0], 'HierNoTb');
  assert.equal(r[1], `  ${DEV}`);
  assert.ok(r.slice(2, 4).every((x) => /^    \S/.test(x)) && r[4] === '    Simulate Device', `the prompts under the device's row, no module's row: ${r}`);
  // (what to do: the page beside it, not a hint line)
  assert.match(await page.eval(() => document.querySelector('#task-empty p').textContent), /no test bench yet/);
  // a Circuit project: its test benches under its row, no Design row
  await makeProject(env, { name: 'HierCircuit', start: 'circuit', files: { 'src/m.fsm.json': FSM, 'src/inv.v': INV, 'sim/tb_inv.v': TBINV }, top: 'm', roles: { 'sim/tb_inv.v': 'sim' } });
  await page.openProject('HierCircuit');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench')?.getClientRects().length > 0, [], { what: 'Simulate\'s test benches' });
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), ['HierCircuit', '  tb_inv : inv', '    x : inv']);
  await noWarnings(page);
});

// a design whose top holds mid (its inv under it) and inv (u2: no test bench of its own); spare no one's, in src/ the bench's
// own (the Design pane's bench row's, not the device's); a test bench of each level, one of nothing
const MID = 'module mid(input a, output y);\n  inv i1(.a(a), .y(y));\nendmodule\n';
const TOP3 = 'module top(input clk, input [3:0] sw, output [3:0] led, output x, output z);\n  assign led = sw;\n  mid m1(.a(clk), .y(x));\n  inv u2(.a(clk), .y(z));\nendmodule\n';
const SPARE = 'module spare(input a, output y);\n  assign y = a;\nendmodule\n';
const TB3 = 'module tb_top;\n  reg clk = 0; reg [3:0] sw = 0; wire [3:0] led; wire x, z;\n  top uut(.clk(clk), .sw(sw), .led(led), .x(x), .z(z));\n  initial #100 $finish;\nendmodule\n';
const TBMID = 'module tb_mid;\n  reg a = 0; wire y;\n  mid dut(.a(a), .y(y));\n  initial #10 $finish;\nendmodule\n';
const TBNONE = 'module tb_none;\n  initial #10 $finish;\nendmodule\n';
// (#8840: a list of the test benches, in natural order, each with its instances, its unit under test first; not the
// design's hierarchy with each under the module it tests, #8650)
// (#8875: each naming the module it tests, `tb : module` since #9131; the device's row before them, sim/ the bench's own, #11282; under the project's row, #9129)
const LEVELS = ['Levels', `  ${DEV}`, '    Simulate Device', '  tb_inv : inv', '    x : inv', '  tb_mid : mid', '    dut : mid', '      i1 : inv', '  tb_none', '  tb_top : top', '    uut : top', '      m1 : mid', '        i1 : inv', '      u2 : inv'];

uiTest('#8840 #8875 #9131 the Simulation tab: the test benches under the project\'s row, each naming the module it tests, its unit under test and its instances under it, one with none listed too; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Levels', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP3, 'basys2/src/mid.v': MID, 'basys2/src/inv.v': INV, 'src/spare.v': SPARE, 'sim/tb_top.v': TB3, 'sim/tb_mid.v': TBMID, 'sim/tb_inv.v': TBINV, 'sim/tb_none.v': TBNONE },
    roles: { 'sim/tb_top.v': 'sim', 'sim/tb_mid.v': 'sim', 'sim/tb_inv.v': 'sim', 'sim/tb_none.v': 'sim' } });
  await tasksInterface(page);
  await page.openProject('Levels');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelectorAll('#task-sim-panel .task-sim-bench').length === 4, [], { what: 'the four test benches' });
  // (the design's modules not rows of their own: spare none)
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), LEVELS);
  // the test benches' rows (simulated when clicked), the modules' names; the one Simulate runs selected
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-bench')].map((li) => li.dataset.bench)), ['tb_inv', 'tb_mid', 'tb_none', 'tb_top']);
  assert.equal(await page.eval(() => document.querySelector('#task-sim-panel li.task-sim-bench > .row.sel')?.closest('li').dataset.bench), 'tb_top');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .badge')].map((b) => b.textContent)), Array(4).fill(['Waveform', 'Verilog']).flat(), 'each test bench\'s own (#11737), its instances none');
  // (each test bench's module after its name, no meta: its name alone for the one that tests none, #9131)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-bench')].map((li) => [li.dataset.uut ?? null, li.querySelector(':scope > .row .lbl').textContent, li.querySelector(':scope > .row .meta')?.textContent ?? null])),
    [['inv', 'tb_inv : inv', null], ['mid', 'tb_mid : mid', null], [null, 'tb_none', null], ['top', 'tb_top : top', null]]);
  // in Portuguese: the names as they are
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), LEVELS.map((r) => r.replace('Simulate Device', 'Simular Dispositivo')));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
});

// (a test bench of the FPGA's debounce, in VHDL as its sources)
const TBDEB = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity tb_debounce is\nend tb_debounce;\narchitecture sim of tb_debounce is\n  signal clk, i, o : std_logic := \'0\';\nbegin\n  uut: entity work.debounce generic map (STABLE => 2) port map (clk => clk, btn => i, press => o);\nend sim;\n';

uiTest('#8875 a bench of several devices: its FPGA\'s test benches under its row, one level (no module\'s row), each naming the module it tests; Portuguese', E, async (page) => {
  const tbUart = (await import('node:fs')).readFileSync(new URL('../../examples/uart-fpga/sim/tb_uart.vhd', import.meta.url), 'utf8');
  await makeProject(env, { name: 'HierTwo', template: 'uart-fpga-pico', files: { 'fpga/sim/tb_uart.vhd': tbUart, 'fpga/sim/tb_debounce.vhd': TBDEB },
    roles: { 'fpga/sim/tb_uart.vhd': 'sim', 'fpga/sim/tb_debounce.vhd': 'sim' } });
  await tasksInterface(page);
  await page.openProject('HierTwo');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel [data-proc="sim-tb-fpga-tb_uart"]')?.getClientRects().length > 0, [], { what: 'the FPGA\'s test benches' });
  // the FPGA's row's own rows: its test benches, each its module beside it, then its runs; no module's row (#8650's tree gone)
  const own = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel [data-proc="sim-n-fpga"] > ul > li')].map((li) => {
    const r = li.querySelector(':scope > .row'), meta = r.querySelector('.meta')?.textContent;
    return `${r.querySelector('.lbl').textContent}${meta ? ` ${meta}` : ''}`;
  }));
  assert.deepEqual((await own()).slice(0, 2), ['tb_debounce : debounce', 'tb_uart : uart']);
  assert.equal(await page.eval(() => document.querySelectorAll('#task-sim-panel [data-proc^="sim-m-"]').length), 0, 'no module\'s row');
  // (under each test bench its unit under test)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel [data-proc="sim-tb-fpga-tb_uart"] > ul > li > .row .lbl')].map((l) => l.textContent)), ['uut : uart']);
  // in Portuguese: the names as they are
  const en = await own();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  assert.deepEqual((await own()).slice(0, 2), en.slice(0, 2));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
});

// #9135 (the maintainer's decision): the bench is a design module of the simulation: a Circuit project's (the example
// gates-circuit) listed in the Simulation tab's "Select design module to simulate…" by the Design pane's name (the
// project's); chosen, it is simulated (its HDL made in memory, no file), and the project row's [Add] makes its test bench
uiTest('#9135 the Simulation tab: a Circuit project\'s bench among the design modules to simulate, by the project\'s name; simulated; the [Add] wizard\'s module; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'GatesSim', template: 'gates-circuit' });
  await tasksInterface(page);
  await page.openProject('GatesSim');
  // (the task bar's buttons on once it has seen the project: refreshed each second)
  await page.waitFor(() => !document.querySelector('#task-switch .task-btn[data-task="sim"]')?.disabled, [], { what: 'Simulate on' });
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-choice')?.getClientRects().length > 0, [], { what: 'the prompts' });
  const options = () => page.eval(() => [...document.getElementById('task-bench').options].map((o) => [o.value, o.textContent]));
  assert.deepEqual(await options(), [['', 'Select design module to simulate...'], ['bench', 'GatesSim']]);
  // (no HDL file made of it, no Design pane row of its own: the project's row is the bench's)
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.project.files.map((f) => f.path)), []);
  // in Portuguese: its name as it is
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  assert.deepEqual((await options())[1], ['bench', 'GatesSim']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // chosen: the module the project row's [Add] makes a test bench for
  await page.eval(() => { const s = document.getElementById('task-bench'); s.value = 'bench'; s.dispatchEvent(new Event('change')); });
  await page.waitFor(() => window.SilinxApp.S.project.simTop === 'bench', [], { what: 'the bench chosen' });
  await page.click('#task-sim-panel li.task-sim-top > .row .row-tag');
  await page.waitDialog('Test Bench Wizard');
  assert.match(await page.eval(() => [...document.querySelectorAll('select')].find((s) => s.id !== 'task-bench' && s.getClientRects().length && [...s.options].some((o) => /^bench\b/.test(o.textContent)))?.selectedOptions[0]?.textContent ?? ''), /^bench \(bench\.circ\.json\)$/);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // with the model chosen: simulated, its ports the circuit's switches and LED
  await page.eval(() => { const s = document.getElementById('task-model'); s.value = ''; s.dispatchEvent(new Event('change')); });
  await page.waitFor(() => window.Silinx.active?.title === 'SSim (bench)' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim of the bench', timeout: 120000 });
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.project.files.map((f) => f.path)), []);
  await noWarnings(page);
});
