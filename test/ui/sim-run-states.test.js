// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#11307): the Simulation tab's marks, each test bench's last run's right after its name. Two devices with a tb each, in
// Verilog and in VHDL, each its own; done, failed, one that does not compile; out of date once a source it uses is
// edited, up to date again when undone; running, and a run the user stops (Break, its window closed) leaving the mark there was; Simulate
// Device and Simulate Bench; the project opened again; the MCP server's run shown, the page's told by it. A single device's
// tab. Portuguese. The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const GATE = 'module gate(input a, output y);\n  assign y = ~a;\nendmodule\n';
const TB = (bad = false) => `\`timescale 1ns/1ps\nmodule tb;\n  reg a = 0; wire y;\n  gate uut(.a(a), .y(y));\n  initial begin\n    #10 if (y !== 1'b${bad ? 0 : 1}) $display("TEST FAILED: 1 mismatch(es)");\n    $finish;\n  end\nendmodule\n`;
const VGATE = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity gate is\n  port (a : in std_logic; y : out std_logic);\nend entity;\narchitecture r of gate is\nbegin\n  y <= not a;\nend architecture;\n';
const VTB = `library ieee;\nuse ieee.std_logic_1164.all;\nentity tb is\nend entity;\narchitecture t of tb is\n  signal a, y : std_logic := '0';\nbegin\n  uut : entity work.gate port map (a => a, y => y);\n  a <= not a after 10 ns;\nend architecture;\n`;
const LONG = '`timescale 1ns/1ps\nmodule tb_long;\n  reg clk = 0;\n  always #1 clk = ~clk;\nendmodule\n';

// the tab's marks: each row's device (its nearest `… (board)` row's name), its name, its state, its tip; the mark right after the name
const marks = (page) => page.eval(() => [...document.querySelectorAll('#task-sim-page .tree li > .row > .status')].filter((s) => s.getClientRects().length).map((s) => {
  const row = s.parentElement, up = row.parentElement.parentElement.closest('li')?.querySelector(':scope > .row > .lbl')?.textContent;
  return [up, row.querySelector('.lbl').textContent, s.dataset.status, s.title, s.previousElementSibling === row.querySelector('.lbl')];
}));
const states = async (page) => { const m = await marks(page); assert.ok(m.every((x) => x[4]), 'right after the name'); return Object.fromEntries(m.map(([up, name, st]) => [`${up}/${name}`, st])); };
const waitState = (page, dev, name, st) => page.waitFor((d, n, x) => [...document.querySelectorAll('#task-sim-page .tree li > .row')].some((r) => r.getClientRects().length && r.querySelector(':scope > .lbl')?.textContent === n
  && r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row > .lbl')?.textContent === d && (r.querySelector(':scope > .status')?.dataset.status ?? null) === x), [dev, name, st], { what: `${dev}/${name} ${st}`, timeout: 60000 });
const act = (page, dev, name, type = 'dblclick') => page.eval((d, n, t) => {
  const r = [...document.querySelectorAll('#task-sim-page .tree li > .row')].find((x) => x.getClientRects().length && x.querySelector(':scope > .lbl')?.textContent === n && x.parentElement.parentElement.closest('li')?.querySelector(':scope > .row > .lbl')?.textContent === d);
  r.querySelector('.lbl').dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }));
}, dev, name, type);
const edit = (page, file, text) => page.eval(async (f, t) => { await window.SilinxApp.openFile(f); const d = window.SilinxApp.findDoc(`file:${f}`); d.editor.setValue(t); await window.SilinxApp.saveAll(); }, file, text);
const sim = async (page) => { await page.click('#left-tabs .tab[data-page="sim"]'); };
const closeSims = (page) => page.eval(async () => { for (const d of [...window.SilinxApp.S.docs ?? window.Silinx.docs]) if (/^(isim|syssim):/.test(d.id)) await window.SilinxApp.closeDoc(d); });
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

uiTest('#11307 two devices, a tb each: each its own state, done, failed, out of date, running, stopped; opened again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Marks', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/Marks/file?path=${encodeURIComponent(f)}`, text);
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/Marks/file?path=bench.circ.json', undefined, { text: true }));
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'fa', 0), part('N2', 'fb', 400)], wires: [] }, null, 2),
    'fa/src/gate.v': GATE, 'fa/sim/tb.v': TB(), 'fa/sim/tb_long.v': LONG, 'fb/src/gate.vhd': VGATE, 'fb/sim/tb.vhd': VTB })) await put(f, text);
  await page.openProject('Marks');
  await page.task('sim');
  await waitState(page, 'fa', 'tb : gate', null);
  assert.deepEqual(await marks(page), []);
  // one simulated: its own mark, not the other device's tb's
  await act(page, 'fa', 'tb : gate');
  await waitState(page, 'fa', 'tb : gate', 'ok');
  assert.deepEqual(await marks(page), [['fa', 'tb : gate', 'ok', 'Done: finished at 10 ns, no errors', true]]);
  // the VHDL one never ends: done, its tip saying so
  await act(page, 'fb', 'tb : gate');
  await waitState(page, 'fb', 'tb : gate', 'ok');
  assert.deepEqual((await marks(page)).map((m) => m.slice(0, 4)), [['fa', 'tb : gate', 'ok', 'Done: finished at 10 ns, no errors'], ['fb', 'tb : gate', 'ok', 'Done: no errors up to 1 us, not finished']]);
  // a source of one edited: that one alone out of date; undone, up to date again
  await edit(page, 'fa/src/gate.v', `${GATE}// edited\n`); await sim(page);
  await waitState(page, 'fa', 'tb : gate', 'stale');
  assert.deepEqual((await marks(page)).map((m) => m.slice(0, 4)), [['fa', 'tb : gate', 'stale', 'Out of date: fa/src/gate.v changed since its last run'], ['fb', 'tb : gate', 'ok', 'Done: no errors up to 1 us, not finished']]);
  await edit(page, 'fa/src/gate.v', GATE); await sim(page);
  await waitState(page, 'fa', 'tb : gate', 'ok');
  // failed: by its printed line; then one that does not compile
  await closeSims(page);
  await edit(page, 'fa/sim/tb.v', TB(true)); await sim(page);
  await waitState(page, 'fa', 'tb : gate', 'stale');
  await act(page, 'fa', 'tb : gate');
  await waitState(page, 'fa', 'tb : gate', 'err');
  assert.equal((await marks(page))[0][3], 'Failed (run to 10 ns)');
  // running, then stopped: the mark there was before (none, then done)
  await act(page, 'fa', 'tb_long');
  await waitState(page, 'fa', 'tb_long', 'ok');
  const run = () => page.eval(() => { const v = window.SilinxApp.findDoc('isim:tb_long').view; v.runFor(1e12); });
  await run();
  await waitState(page, 'fa', 'tb_long', 'running');
  await page.eval(() => { window.SilinxApp.findDoc('isim:tb_long').view.state.breakReq = true; });
  await waitState(page, 'fa', 'tb_long', 'ok');
  assert.equal((await marks(page)).find((m) => m[1] === 'tb_long')[3], 'Done: no errors up to 1 us, not finished');
  await run();
  await waitState(page, 'fa', 'tb_long', 'running');
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tb_long')));
  await sim(page);
  await waitState(page, 'fa', 'tb_long', 'ok');
  // the page loaded again: the marks as they were (its windows closed: one left open is opened again and runs again, #11496)
  await closeSims(page);
  const kept = await marks(page);
  await page.reload(); await page.booted({ startup: true });
  await page.simulation();
  await waitState(page, 'fa', 'tb_long', 'ok');
  assert.deepEqual(await marks(page), kept);
  // Portuguese
  await setLang(page, 'pt');
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-page .status')].some((s) => s.title === 'Falhou (correu até 10 ns)'), [], { what: 'Portuguese' });
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#task-sim-page .status')].map((s) => [s.title, s.getAttribute('aria-label')]))).filter(([t]) => t),
    [['Falhou (correu até 10 ns)', 'Falhou'], ['Feito: sem erros até 1 us, não terminou', 'Feito'], ['Feito: sem erros até 1 us, não terminou', 'Feito']]);
  await setLang(page, 'en');
  assert.deepEqual(await problems(page), []);
}, { timeout: 240000 });

uiTest('#11307 Simulate Device and Simulate Bench: their own marks, a program edited; paused, the mark there was', E, async (page) => {
  await makeProject(env, { name: 'MarkDevs', template: 'uart-avr' });
  await page.openProject('MarkDevs');
  await page.task('sim');
  await waitState(page, 'uno', 'Simulate Device', null);
  await act(page, 'uno', 'Simulate Device');
  await waitState(page, 'uno', 'Simulate Device', 'ok');
  assert.deepEqual(await states(page), { 'uno/Simulate Device': 'ok' });
  await act(page, 'MarkDevs', 'Simulate Bench');
  await waitState(page, 'MarkDevs', 'Simulate Bench', 'ok');
  assert.deepEqual((await marks(page)).map((m) => m.slice(0, 4)), [['MarkDevs', 'Simulate Bench', 'ok', 'Done: no errors up to 100 ms, not finished'], ['uno', 'Simulate Device', 'ok', 'Done: no errors up to 100 ms, not finished']]);
  await page.eval(() => { window.SilinxApp.findDoc('syssim:bench.circ.json').sim.runFor(1e15); });
  await waitState(page, 'MarkDevs', 'Simulate Bench', 'running');
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('syssim:bench.circ.json')));
  await waitState(page, 'MarkDevs', 'Simulate Bench', 'ok');
  // a board moved on the bench, saved: nothing out of date (where things are drawn changes no result)
  const x = () => env.server.api('GET', '/api/projects/MarkDevs/file?path=bench.circ.json', undefined, { text: true }).then((t) => JSON.parse(t).parts[1].x);
  const from = await x();
  await page.eval(async () => {
    await window.SilinxApp.openFile('bench.circ.json');
    const ed = window.SilinxApp.findDoc('circ:bench.circ.json').circuitEditor, m = structuredClone(ed.getModel());
    m.parts[1].x += 6; ed.applyModel(m, { mine: true });
    await window.SilinxApp.saveAll();
  });
  assert.equal(await x(), from + 6);
  await sim(page);
  await page.eval(async () => (await import('/js/sim-status.js')).loadSimStatus());
  assert.deepEqual(await states(page), { 'MarkDevs/Simulate Bench': 'ok', 'uno/Simulate Device': 'ok' });
  const uno = await page.eval(() => window.SilinxApp.S.fileTree.find((f) => /^uno\/.*\.(ino|asm|s|c)$/i.test(f)));
  await edit(page, uno, `${await env.server.api('GET', `/api/projects/MarkDevs/file?path=${encodeURIComponent(uno)}`, undefined, { text: true })}\n`); await sim(page);
  await waitState(page, 'uno', 'Simulate Device', 'stale');
  assert.deepEqual(await states(page), { 'MarkDevs/Simulate Bench': 'stale', 'uno/Simulate Device': 'stale' });
}, { timeout: 240000 });

uiTest('#11307 a single device: its test bench\'s mark; one that does not compile; the same state for the MCP server, its run shown here', E, async (page) => {
  await makeProject(env, { name: 'MarkOne', board: 'basys2', top: 'gate', files: { 'basys2/src/gate.v': GATE, 'basys2/sim/tb.v': TB() }, roles: { 'basys2/sim/tb.v': 'sim' } });
  await page.openProject('MarkOne');
  await page.simulation();
  const DEV = 'Basys2 (xc3s250e-4-cp132)';
  const dev = await page.eval(() => document.querySelector('#task-sim-page li[data-proc="sim-device"] > .row > .lbl').textContent);
  assert.ok(DEV.startsWith(dev), dev);
  await waitState(page, dev, 'tb : gate', null);
  await act(page, dev, 'tb : gate', 'click');
  await waitState(page, dev, 'tb : gate', 'ok');
  await closeSims(page);
  await edit(page, 'basys2/sim/tb.v', TB().replace('.y(y)', '.nothere(y)')); await sim(page);
  await waitState(page, dev, 'tb : gate', 'stale');
  await act(page, dev, 'tb : gate', 'click');
  await waitState(page, dev, 'tb : gate', 'err');
  assert.equal((await marks(page))[0][3], 'Failed: it did not start');
  const kept = JSON.parse(await env.server.api('GET', '/api/projects/MarkOne/file?path=build%2Fsimulation.json', undefined, { text: true }));
  assert.deepEqual(Object.entries(kept.runs).map(([k, r]) => [k, r.state, r.at]), [['basys2/tb', 'err', null]]);
  // (written by another process, as the MCP server's simulate writes it: read again)
  await env.server.api('PUT', '/api/projects/MarkOne/file?path=build%2Fsimulation.json', JSON.stringify({ runs: { 'basys2/tb': { ...kept.runs['basys2/tb'], state: 'ok', at: 10000, finished: true } } }));
  await page.eval(async () => (await import('/js/sim-status.js')).loadSimStatus());
  await waitState(page, dev, 'tb : gate', 'ok');
}, { timeout: 240000 });
