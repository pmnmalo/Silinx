// UI (#8661, the verification roadmap's phase 1, #8659; covergroups, #8829; the summary after the run's own lines, #9181): a simulation's Coverage report. traffic-fpga's test bench: the
// Simulation tab's Coverage Report runs its simulation (SSim's first 1000 ns) and opens the report, its instances in the
// hierarchy's order (the test bench's row muted), each part covered, the design's totals, the instance chosen's lines never
// run (a link to its source); its summary in the console, its warning of the states never reached; the lines never run
// marked in their HDL editor and the states never reached and transitions never taken on the state diagram; more run in
// SSim, the report made again; closed, the marks taken off. Portuguese: its headings, its title, its summary in the console (its warnings' translations: test/i18n-coverage.test.js). The
// counts are core/coverage.js's on the same run (test/coverage.test.js checks them by hand on small designs).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const D = '.doc:not([hidden])';
const SUMMARY = 'Coverage of tb_traffic: statements 63/102 (61%), branches 24/70 (34%), toggles 35/170 (20%), states 1/7 (14%), transitions 0/8 (0%), cover points 0/3 (0%)';
const WARNINGS = [
  'WARNING: cover point walk_request (DIR/sim/tb_traffic.vhd line 137) was never reached in tb_traffic',
  'WARNING: cover point night_on (DIR/sim/tb_traffic.vhd line 152) was never reached in tb_traffic',
  'WARNING: cover point all_checks_passed (DIR/sim/tb_traffic.vhd line 159) was never reached in tb_traffic',
  'WARNING: states s_cars_yellow, s_all_red, s_walk, s_walk_end, s_all_red_2, s_night of state_reg in tb_traffic.uut.u_fsm never reached',
];
// (the whole run, to its end)
const ALL = 'Coverage of tb_traffic: statements 97/102 (95%), branches 65/70 (92%), toggles 125/170 (73%), states 7/7 (100%), transitions 8/8 (100%), cover points 3/3 (100%)';
const rows = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .cov-units tr`)].map((r) => [...r.children].map((c) => c.textContent)), D);
const open = (page, path) => page.eval(async (f) => (await import('/js/app.js')).app.openFile(f), path);

uiTest('#8661 Coverage Report: traffic-fpga\'s test bench, its instances and totals, its console lines, the marks in the editors; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'Cov', template: 'traffic-fpga' });
  await page.openProject('Cov');
  const dir = 'basys2';
  await page.waitFor(() => ['traffic', 'timer', 'tb_traffic'].every((n) => window.SilinxApp.S.modules.some((m) => m.name === n)), [], { what: 'the modules' });
  // (the state diagram and the timer's HDL open first: marked once the report is)
  await open(page, `${dir}/src/traffic.fsm.json`);
  await open(page, `${dir}/src/timer.vhd`);
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_traffic');
  await page.treeRow('#procs', 'Coverage Report', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.id === 'coverage:tb_traffic' && !!document.querySelector('.doc:not([hidden]) .cov-report[data-ready]'), [], { what: 'the Coverage report' });
  // (SSim's first run ended: the report made again)
  await page.waitFor((d) => document.querySelector(`${d} .cov-totals`)?.textContent.includes('1/7 (14%)'), [D], { what: 'the report after the first run', timeout: 30000 });
  assert.equal(await page.eval(() => document.querySelector('#doc-tabs > .tab.active')?.textContent.trim().replace(/[×✕]$/, '')), 'Coverage (tb_traffic)');
  assert.deepEqual(await rows(page), [
    ['Instance', 'Statements', 'Branches', 'Toggles', 'States', 'Transitions', 'Cover points'],
    ['tb_traffic (tb_traffic)', '17/82 (20%)', '4/25 (16%)', '–', '–', '–', '0/3 (0%)'],
    ['uut (top)', '12/13 (92%)', '4/5 (80%)', '11/48 (22%)', '–', '–', '–'],
    ['u_display (sevenseg)', '8/19 (42%)', '2/13 (15%)', '10/66 (15%)', '–', '–', '–'],
    ['u_fsm (traffic)', '10/32 (31%)', '7/35 (20%)', '5/16 (31%)', '1/7 (14%)', '0/8 (0%)', '–'],
    ['u_lamps (lamps)', '5/5 (100%)', '–', '2/18 (11%)', '–', '–', '–'],
    ['u_timer (timer)', '28/33 (84%)', '11/17 (64%)', '7/22 (31%)', '–', '–', '–'],
    ['Design under test', '63/102 (61%)', '24/70 (34%)', '35/170 (20%)', '1/7 (14%)', '0/8 (0%)', '0/3 (0%)'],
  ]);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .cov-bench`)?.dataset.unit, D), 'tb_traffic');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .doc-status .ds-f`)].map((f) => f.textContent), D),
    ['Statements 61%', 'Branches 34%', 'Toggles 20%', 'States 14%', 'Transitions 0%', 'Cover points 0%']);
  // (its summary and its warnings in the console)
  const text = await page.consoleText();
  assert.ok(text.includes(SUMMARY), text);
  for (const w of WARNINGS) assert.ok(text.includes(w.replace('DIR', dir)), `${w}: ${text}`);
  // (an instance chosen: its lines never run, a link to its source)
  await page.click(`${D} .cov-units tr[data-unit="tb_traffic.uut.u_timer"]`);
  const lines = await page.eval((d) => [...document.querySelectorAll(`${d} .cov-list[data-kind="lines"] li`)].map((l) => l.textContent), D);
  assert.ok(lines.length > 0 && lines.every((l) => l.startsWith(`${l.split(':')[0]}:`) && /timer\.vhd:\d+$/.test(l)), lines.join(', '));
  // (the timer's editor: the lines never run marked, the same; the state diagram: its states never reached, its transitions never taken)
  const marked = await page.eval((f) => window.SilinxApp.findDoc(`file:${f}`).editor.uncoveredLines(), `${dir}/src/timer.vhd`);
  assert.deepEqual(marked, lines.map((l) => Number(l.split(':').pop())));
  const fsm = () => page.eval(() => ({ states: [...document.querySelectorAll('.fsm-state.uncovered')].map((s) => s.dataset.state),
    edges: [...document.querySelectorAll('.fsm-edge.uncovered')].map((s) => s.dataset.trans) }));
  await open(page, `${dir}/src/traffic.fsm.json`);
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .fsm-state').length === 7, [], { what: 'the state diagram' });
  assert.deepEqual(await fsm(), { states: ['s2', 's3', 's4', 's5', 's6', 's7'], edges: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'] });
  // (SSim run to its end: the report made again, everything reached; the timer's lines all run)
  await page.eval(() => window.SilinxApp.findDoc('isim:tb_traffic').view.runAll());
  await page.waitFor(() => !window.SilinxApp.findDoc('isim:tb_traffic').view.state.running, [], { what: 'Run All', timeout: 60000 });
  await page.eval(async () => (await import('/js/app.js')).openDoc({ id: 'coverage:tb_traffic' }));
  await page.waitFor((d) => document.querySelector(`${d} .cov-totals`)?.textContent.includes('7/7 (100%)'), [D], { what: 'the report after Run All' });
  assert.deepEqual((await rows(page)).at(-1), ['Design under test', '97/102 (95%)', '65/70 (92%)', '125/170 (73%)', '7/7 (100%)', '8/8 (100%)', '3/3 (100%)']);
  assert.ok((await page.consoleText()).includes(ALL));
  assert.deepEqual(await page.eval((f) => window.SilinxApp.findDoc(`file:${f}`).editor.uncoveredLines(), `${dir}/src/timer.vhd`), []);
  await open(page, `${dir}/src/traffic.fsm.json`);
  assert.deepEqual(await fsm(), { states: [], edges: [] });
  // (an editor opened while the report is open: marked; the report closed: the marks taken off)
  await open(page, `${dir}/src/sevenseg.v`);
  const seg = () => page.eval((f) => window.SilinxApp.findDoc(`file:${f}`).editor.uncoveredLines(), `${dir}/src/sevenseg.v`);
  await page.waitFor((f) => window.SilinxApp.findDoc(`file:${f}`)?.editor?.uncoveredLines().length > 0, [`${dir}/src/sevenseg.v`], { what: 'sevenseg.v marked' });
  await page.eval(async () => { const a = await import('/js/app.js'); await a.closeDoc(a.findDoc('coverage:tb_traffic')); });
  assert.deepEqual(await seg(), []);
  // Portuguese: its title, its headings, its console's lines
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.setView('sim');
    await page.treeRow('#hier', 'tb_traffic');
    await page.treeRow('#procs', 'Relatório de Cobertura', { dbl: true, exact: true });
    await page.waitFor(() => window.Silinx.active?.id === 'coverage:tb_traffic' && !!document.querySelector('.doc:not([hidden]) .cov-report[data-ready]'), [], { what: 'the report, in Portuguese' });
    assert.equal(await page.eval(() => document.querySelector('#doc-tabs > .tab.active')?.textContent.trim().replace(/[×✕]$/, '')), 'Cobertura (tb_traffic)');
    assert.deepEqual((await rows(page))[0], ['Instância', 'Instruções', 'Ramos', 'Comutações', 'Estados', 'Transições', 'Pontos de cobertura']);
    assert.equal((await rows(page)).at(-1)[0], 'Projeto em teste');
    const pt = await page.consoleText();
    assert.ok(pt.includes('Cobertura de tb_traffic: instruções 97/102 (95%), ramos 65/70 (92%), comutações 125/170 (73%), estados 7/7 (100%), transições 8/8 (100%), pontos de cobertura 3/3 (100%)'), pt);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});

// #8829: a SystemVerilog test bench's covergroup: its table under the instances (each coverpoint's and cross's bins
// hit, its coverage, its bins never hit; a cross of a variable, rst: its implicit coverpoint), its bins in the status line, its warning in the console; Portuguese: its headings
const CNT = 'module cnt (input logic clk, input logic rst, output logic [1:0] q);\n  always_ff @(posedge clk) if (rst) q <= 0; else q <= q + 1;\nendmodule\n';
const CG_TB = 'module tb;\n  logic clk = 0, rst = 1;\n  logic [1:0] q;\n  cnt uut (.clk(clk), .rst(rst), .q(q));\n  always #5 clk = ~clk;\n  covergroup cg @(posedge clk);\n    cq: coverpoint q { bins low = {[0:1]}; bins two = {2}; bins three = {3}; }\n    x: cross cq, rst;\n  endgroup\n  cg c = new;\n  initial begin #12 rst = 0; #30 $finish; end\nendmodule\n';
const cgRows = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .cov-cg tr`)].map((r) => [...r.children].map((c) => c.textContent)), D);

uiTest('#8829 Coverage Report: a covergroup\'s coverpoints and bins, the status line, the console\'s warning; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CovCg', board: 'basys2', top: 'cnt', simTop: 'tb', files: { 'basys2/src/cnt.sv': CNT, 'basys2/sim/tb.sv': CG_TB }, roles: { 'basys2/sim/tb.sv': 'sim' } });
  await page.openProject('CovCg');
  await page.waitFor(() => ['cnt', 'tb'].every((n) => window.SilinxApp.S.modules.some((m) => m.name === n)), [], { what: 'the modules' });
  await page.setView('sim');
  await page.treeRow('#hier', 'tb');
  await page.treeRow('#procs', 'Coverage Report', { dbl: true, exact: true });
  await page.waitFor((d) => document.querySelector(`${d} .cov-cg-point`), [D], { what: 'the covergroup\'s rows', timeout: 30000 });
  assert.deepEqual(await cgRows(page), [
    ['Group / coverpoint', 'Bins hit', 'Coverage', 'Bins never hit'],
    ['cg (tb)', '', '66.67%', ''],
    ['cq', '2/3 (66%)', '66.67%', 'three'],
    ['rst', '2/2 (100%)', '100%', ''],
    ['x (cq × rst)', '2/6 (33%)', '33.33%', '<low,auto[1]>, <two,auto[1]>, <three,auto[0]>, <three,auto[1]>'],
  ]);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .cov-groups h3`)?.textContent, D), 'Functional coverage (covergroups)');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .doc-status .ds-f`)].map((f) => f.textContent), D),
    ['Statements 100%', 'Branches 100%', 'Toggles 75%', 'Covergroup bins 54%']);
  const text = await page.consoleText();
  assert.ok(text.includes('Coverage of tb: statements 3/3 (100%), branches 2/2 (100%), toggles 6/8 (75%), covergroup bins 6/11 (54%)'), text.slice(-1500));
  assert.ok(text.includes('WARNING: covergroup cg in tb: bins cq.three, x.<low,auto[1]>, x.<two,auto[1]>, x.<three,auto[0]>, x.<three,auto[1]> never hit'), text.slice(-1500));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.treeRow('#procs', 'Relatório de Cobertura', { dbl: true, exact: true });
    await page.waitFor((d) => document.querySelector(`${d} .cov-groups h3`)?.textContent === 'Cobertura funcional (covergroups)', [D], { what: 'the covergroups in Portuguese' });
    assert.deepEqual((await cgRows(page))[0], ['Grupo / coverpoint', 'Bins atingidos', 'Cobertura', 'Bins nunca atingidos']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});

uiTest('#9181 the coverage summary in the console after the run\'s own lines: written in SSim\'s console, copied in order', E, async (page) => {
  await makeProject(env, { name: 'CovOrder', template: 'gates-fpga' });
  await page.openProject('CovOrder');
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_gates');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim', timeout: 30000 });
  const cov = 'Coverage of tb_gates: statements 21/21 (100%), toggles 11/12 (91%)';
  // (SSim's own console: the run's lines, then the summary)
  const ssim = await page.eval((d) => [...document.querySelectorAll(`${d} .isim-console .isim-ln`)].map((l) => l.textContent), D);
  assert.deepEqual(ssim.slice(-3), ['SSim> run 1 us', 'at 160 ns: Note: Simulation finished OK (tb_gates.vhd:49)', cov]);
  // (the main console, its copy: the same order, the summary once)
  await page.waitFor((c) => window.__console().includes(c), [cov], { what: 'the summary in the console' });
  const text = (await page.consoleText()).split('\n').map((l) => l.trim()).filter(Boolean);
  const from = text.findLastIndex((l) => l.startsWith('SSim (Silinx behavioural simulator)'));
  assert.deepEqual(text.slice(from).filter((l) => l.startsWith('Coverage of') || l.startsWith('SSim') || l.startsWith('at 160 ns')),
    ['SSim (Silinx behavioural simulator)', 'SSim> run 1 us', 'at 160 ns: Note: Simulation finished OK (tb_gates.vhd:49)', cov]);
  assert.equal(text.filter((l) => l.startsWith('Coverage of')).length, 1);
});

// an inverter and its test bench, whose `run` drives `a`; its simulation and its report's toggles
const INV = 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n', TB = 'xc3s250e/sim/tb.v';
const benchOf = (run, extra = '') => `\`timescale 1ns/1ps\nmodule tb;\n  reg a = 0; wire y;\n  inv u (.a(a), .y(y));\n${extra}  initial begin ${run} #10 $finish; end\nendmodule\n`;
async function invProject(page, name, run) {
  await makeProject(env, { name, files: { 'xc3s250e/src/inv.v': INV, [TB]: benchOf(run) }, top: 'inv' });
  await page.openProject(name);
}
const simulate = async (page) => {
  await page.eval(() => { const d = window.SilinxApp.findDoc('isim:tb'); if (d) d.was = true; return window.SilinxApp.runSimulation('tb'); });
  await page.waitFor(() => { const d = window.SilinxApp.findDoc('isim:tb'); return d?.view && !d.was && !d.view.state.running && d.view.now > 0; }, [], { what: 'SSim', timeout: 30000 });
};
const report = (page) => page.eval(async () => { await (await import('/js/coverage-ui.js')).openCoverage('tb', () => { throw new Error('simulated again'); }); });
const toggles = (page) => page.eval(() => window.SilinxApp.findDoc('coverage:tb').el.querySelector('.cov-totals').children[3].textContent);
const said = async (page) => /toggles (\S+ \(\d+%\))/.exec((await page.consoleText()).split('\n').filter((l) => /Coverage of tb/.test(l)).pop())?.[1];
const refresh = (page) => page.eval(() => window.SilinxApp.findDoc('coverage:tb').el.querySelector('[data-cmd="coverage-refresh"]').click());
const tagged = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
// (SSim's Restart, then so many ps of it)
const restart = (page, ps) => page.eval(async (t) => { const { view } = window.SilinxApp.findDoc('isim:tb'); view.restart(); await view.runFor(t); }, ps);

uiTest('#11735 a Coverage Report left open, its test bench simulated again: the new run\'s, by itself, by Refresh and by its row; one not run leaves it', E, async (page) => {
  await invProject(page, 'CovAgain', '#10;');
  const write = async (text) => { await env.server.api('PUT', `/api/projects/CovAgain/file?path=${encodeURIComponent(TB)}`, text); await page.eval(() => window.SilinxApp.reloadProject()); };
  await simulate(page);
  await report(page);
  assert.equal(await toggles(page), '0/4 (0%)');
  // `a` changed twice: every edge seen
  await write(benchOf('#10 a = 1; #10 a = 0;'));
  await simulate(page);
  assert.deepEqual([await toggles(page), await said(page)], ['4/4 (100%)', '4/4 (100%)']);
  await refresh(page);
  assert.equal(await toggles(page), '4/4 (100%)');
  await report(page);
  assert.equal(await toggles(page), '4/4 (100%)');
  // the new one restarted in place: its report still
  await restart(page, 15000);
  assert.equal(await toggles(page), '2/4 (50%)');
  assert.deepEqual(await tagged(page), []);
  // one that is not run, its errors refused: the last one's still
  await write(benchOf('#10;', '  nowhere n (.a(a));\n'));
  await page.eval(() => { window.refused = window.SilinxApp.runSimulation('tb').then(() => 'ended'); });
  await page.waitConsole(/ERROR.*nowhere/);
  await page.eval(() => Promise.race([window.refused, new Promise((r) => { const t = setInterval(() => { const b = [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].pop(); if (b) { clearInterval(t); b.click(); r(); } }, 20); })]));
  assert.equal(await page.eval(() => window.refused), 'ended');
  await refresh(page);
  assert.equal(await toggles(page), '2/4 (50%)');
}, { timeout: 180000 });

uiTest('#11735 a Coverage Report left open, its SSim restarted in place: counted again from time 0, made again after its next run', E, async (page) => {
  await invProject(page, 'CovRestart', '#10 a = 1; #10 a = 0;');
  await simulate(page);
  await report(page);
  assert.equal(await toggles(page), '4/4 (100%)');
  await restart(page, 15000);
  assert.deepEqual([await toggles(page), await said(page)], ['2/4 (50%)', '2/4 (50%)']);
  await page.eval(() => window.SilinxApp.findDoc('isim:tb').view.runAll());
  assert.deepEqual([await toggles(page), await said(page)], ['4/4 (100%)', '4/4 (100%)']);
  assert.deepEqual(await tagged(page), []);
}, { timeout: 120000 });
