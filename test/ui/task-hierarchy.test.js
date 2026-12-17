// UI (#5789): the Tasks interface's Implement and Simulate side panels (Emulate's too until #8051), one layout
// (web/js/task-hierarchy.js): the project, its device (a Circuit project's Design, #6537), then the task's own rows:
// Implement's, the top module (no source's badge) and its processes; Simulate's, the project's test benches, each with its
// instances under it, its unit under test (`uut : module`) first (#8840: the device's modules' hierarchy with each test bench
// under the module it tests before, #8650), with none the module and model prompts under the device. The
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

uiTest('#5789 Implement and Simulate: the project, its device, the top (no badge) and its processes; the test benches, each with its unit under test (#8840); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Hier', board: 'basys2', top: 'top', files: { 'src/top.v': TOP, 'src/inv.v': INV, 'sim/tb_top.v': TB }, roles: { 'sim/tb_top.v': 'sim' } });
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
  // Simulate: the test bench under the device, its unit under test under it, its submodule under that (#8840: not the design's
  // hierarchy)
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench')?.getClientRects().length > 0, [], { what: 'Simulate\'s test benches' });
  const SIM = ['Hier', `  ${DEV}`, '    tb_top', '      uut : top', '        u1 : inv'];
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), SIM);
  assert.equal(await badges(page, '#task-sim-panel'), 0, 'no source\'s badge');
  // the test bench's twisty folds its rows; a click on its row simulates it, as before
  const fold = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-benches .row')].find((r) => r.querySelector('.lbl')?.textContent === 'tb_top').querySelector('.twisty').click());
  await fold();
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), ['Hier', `  ${DEV}`, '    tb_top']);
  await fold();
  // in Portuguese: the names as they are, the processes translated
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), SIM);
  await task(page, 'impl');
  assert.deepEqual((await rows(page, '#procs')).slice(0, 5), ['Hier', `  ${DEV}`, '    top', '      Resumo do Projeto/Relatórios', '      Planeamento de Pinos de E/S']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
});

uiTest('#5789 Simulate with no test bench: the project and its device, the prompts under it (no hierarchy, #8840); a Circuit project: its Design row (#6537), no device', E, async (page) => {
  await makeProject(env, { name: 'HierNoTb', board: 'basys2', top: 'top', files: { 'src/top.v': TOP, 'src/inv.v': INV } });
  await tasksInterface(page);
  await page.openProject('HierNoTb');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-choice')?.getClientRects().length > 0, [], { what: 'the prompts' });
  const r = await rows(page, '#task-sim-panel .task-sim-benches');
  assert.deepEqual(r.slice(0, 2), ['HierNoTb', `  ${DEV}`]);
  assert.equal(r.length, 4, String(r));
  assert.ok(r.slice(2).every((x) => /^ {4}\S/.test(x)), `the prompts under the device, no module's row: ${r}`);
  // (what to do: the page beside it, not a hint line)
  assert.match(await page.eval(() => document.querySelector('#task-empty p').textContent), /no test bench yet/);
  // a Circuit project: its Design, no device
  await makeProject(env, { name: 'HierCircuit', kind: 'design', files: { 'src/m.fsm.json': FSM }, top: 'm' });
  await page.openProject('HierCircuit');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-benches li')?.getClientRects().length > 0, [], { what: 'Simulate\'s tree' });
  const c = await rows(page, '#task-sim-panel .task-sim-benches');
  // (its Design row, as the Design pane's, #6537: no device)
  assert.deepEqual(c.slice(0, 2), ['HierCircuit', '  Design']);
  assert.ok(c.slice(2).every((x) => x.startsWith('    ') && !x.includes('xc')), `no device: ${c}`);
  await noWarnings(page);
});

// a design whose top holds mid (its inv under it) and inv (u2: no test bench of its own); spare no one's, in src/ the bench's
// own (the Design pane's bench row's, not the device's); a test bench of each level, one of nothing
const MID = 'module mid(input a, output y);\n  inv i1(.a(a), .y(y));\nendmodule\n';
const TOP3 = 'module top(input clk, input [3:0] sw, output [3:0] led, output x, output z);\n  assign led = sw;\n  mid m1(.a(clk), .y(x));\n  inv u2(.a(clk), .y(z));\nendmodule\n';
const SPARE = 'module spare(input a, output y);\n  assign y = a;\nendmodule\n';
const TB3 = 'module tb_top;\n  reg clk = 0; reg [3:0] sw = 0; wire [3:0] led; wire x, z;\n  top uut(.clk(clk), .sw(sw), .led(led), .x(x), .z(z));\n  initial #100 $finish;\nendmodule\n';
const TBMID = 'module tb_mid;\n  reg a = 0; wire y;\n  mid dut(.a(a), .y(y));\n  initial #10 $finish;\nendmodule\n';
const TBINV = 'module tb_inv;\n  reg a = 0; wire y;\n  inv x(.a(a), .y(y));\n  initial #10 $finish;\nendmodule\n';
const TBNONE = 'module tb_none;\n  initial #10 $finish;\nendmodule\n';
// (#8840: a list of the test benches, in natural order, each with its instances, its unit under test first; not the
// design's hierarchy with each under the module it tests, #8650)
const LEVELS = ['Levels', `  ${DEV}`, '    tb_inv', '      x : inv', '    tb_mid', '      dut : mid', '        i1 : inv', '    tb_none', '    tb_top', '      uut : top', '        m1 : mid', '          i1 : inv', '        u2 : inv'];

uiTest('#8840 the Simulation tab: the test benches, each with its unit under test and its instances under it, one with none listed too; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Levels', board: 'basys2', top: 'top', files: { 'src/top.v': TOP3, 'src/mid.v': MID, 'src/inv.v': INV, 'src/spare.v': SPARE, 'sim/tb_top.v': TB3, 'sim/tb_mid.v': TBMID, 'sim/tb_inv.v': TBINV, 'sim/tb_none.v': TBNONE },
    roles: { 'sim/tb_top.v': 'sim', 'sim/tb_mid.v': 'sim', 'sim/tb_inv.v': 'sim', 'sim/tb_none.v': 'sim' } });
  await tasksInterface(page);
  await page.openProject('Levels');
  await task(page, 'sim');
  await page.waitFor(() => document.querySelectorAll('#task-sim-panel .task-sim-bench').length === 4, [], { what: 'the four test benches' });
  // (under the device, the design's modules not rows of their own: spare none)
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), LEVELS);
  // the test benches' rows (simulated when clicked), the modules' names; the one Simulate runs selected
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-bench')].map((li) => li.dataset.bench)), ['tb_inv', 'tb_mid', 'tb_none', 'tb_top']);
  assert.equal(await page.eval(() => document.querySelector('#task-sim-panel li.task-sim-bench > .row.sel')?.closest('li').dataset.bench), 'tb_top');
  assert.equal(await badges(page, '#task-sim-panel'), 0, 'no source\'s badge');
  // in Portuguese: the names as they are
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  assert.deepEqual(await rows(page, '#task-sim-panel .task-sim-benches'), LEVELS);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
});
