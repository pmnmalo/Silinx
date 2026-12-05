// UI (#6650, #6541's phase 2): HDL breakpoints in the FPGA's Simulate. blinky-fpga (VHDL and Verilog): a breakpoint set in
// the gutter of a Verilog file of the design; Simulate Behavioral Model stops there, said in SSim's console with its
// process, time and delta (a link to its line), the status line saying where, its instance shown in Instances and
// Processes and Objects, its line marked in its editor; its steps (Step Into, Step Over, Step Out, Run to Cursor) shown
// while stopped, Pause while it runs; each step's stop said, into the VHDL; Run All goes on from a stop; no warnings.
// Portuguese (the buttons, the lines). A VHDL test bench of its own: its process's variables in Objects at the stop, Pause.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const D = '.doc:not([hidden])';
const ssimLines = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => d.textContent));
// the gutter of the editor in front clicked at the line `n`
const gutter = async (page, n) => {
  const at = await page.eval((k) => {
    const g = document.querySelector('.doc:not([hidden]) .cm-bp-gutter').getBoundingClientRect();
    const num = [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].find((e) => e.offsetHeight > 0 && e.textContent === String(k)).getBoundingClientRect();
    return { x: Math.round(g.left + g.width / 2), y: Math.round(num.top + num.height / 2) };
  }, n);
  await page.click(at);
};
// a file opened in its editor, its gutter's breakpoint at `line` set or cleared, the project's breakpoints then `count`
const toggle = async (page, file, line, count) => {
  await page.eval(async (f) => (await import('/js/app.js')).app.openFile(f), file);
  await page.waitFor((f, l) => window.Silinx.active?.id === `file:${f}` && !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot')
    && [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].some((e) => e.offsetHeight > 0 && e.textContent === String(l)), [file, line], { what: `${file}'s gutter` });
  // (the click once the editor stopped scrolling, to a stopped line it marks; again if it was lost, the count unchanged)
  const count0 = () => page.eval(() => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length);
  for (let i = 0; i < 3 && (await count0()) !== count; i++) {
    await page.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)))));
    await gutter(page, line);
    await page.waitFor((k) => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === k, [count], { what: `${count} breakpoint(s)`, timeout: 3000 }).catch(() => null);
  }
  assert.equal(await count0(), count, `${count} breakpoint(s)`);
};
// SSim's console's next line matching `re` after its `n` first lines (its lines said when none comes)
const nextLine = async (page, n, re) => {
  await page.waitFor((k, r) => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].slice(k).some((d) => new RegExp(r).test(d.textContent)), [n, re.source], { what: re.source, timeout: 30000 }).catch(async (e) => { throw new Error(`${e.message}: ${(await ssimLines(page)).join(' | ')} | ${await page.consoleText()}`); });
  return (await ssimLines(page)).slice(n).find((l) => re.test(l));
};
const STOP = / stopped at \S+:\d+ \(/;
// a step's button clicked: the stop it said
const stepTo = async (page, key) => {
  const n = (await ssimLines(page)).length;
  await page.click(`${D} .isim-dbg-btn[data-step="${key}"]`);
  const line = await nextLine(page, n, STOP);
  await page.waitFor(() => !window.Silinx.active.view.state.running, [], { what: 'the step ended' });
  return line;
};
const shown = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .isim-dbg-btn`)].filter((b) => !b.hidden).map((b) => b.textContent), D);
const stopLineOf = (page, f) => page.eval((x) => window.SilinxApp.findDoc(`file:${x}`)?.editor?.stopLine() ?? null, f);
// the simulation `id` in front
const front = (page, id) => page.eval(async (x) => (await import('/js/app.js')).openDoc({ id: x }), id);

uiTest('#6650 HDL breakpoints: blinky-fpga stopped at a Verilog line, its steps into the VHDL, Run to Cursor, the editor\'s mark; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'HdlDbg', template: 'blinky-fpga' });
  await page.openProject('HdlDbg');
  await toggle(page, 'basys2/src/counter.v', 25, 1);
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.project.system.simulate.breakpoints), [{ file: 'basys2/src/counter.v', line: 25 }]);
  // (the editor's cursor on line 27 of counter.v, for Run to Cursor)
  await page.eval(() => window.SilinxApp.findDoc('file:basys2/src/counter.v').editor.setCursor({ line: 26, ch: 0 }));
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && !!document.querySelector('.doc:not([hidden]) .isim-console'), [], { what: 'SSim' });
  assert.equal(await nextLine(page, 0, STOP), 'tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:25 (breakpoint), at 130 ns, delta 1');
  await page.waitFor(() => !window.Silinx.active.view.state.running, [], { what: 'the run ended' });
  // (stopped: its steps, its place in the status line, its instance's signals in Objects, its line marked in its editor)
  assert.deepEqual(await shown(page), ['Step Into', 'Step Over', 'Step Out', 'Run to Cursor']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .isim-st-msg`).textContent, D), 'Stopped at basys2/src/counter.v:25');
  assert.equal(await page.eval((d) => document.querySelector(`${d} .isim-obj-scope`).textContent, D), '/tb_top/uut/u_pre');
  assert.ok((await page.eval((d) => [...document.querySelectorAll(`${d} .isim-objs .c-name`)].map((c) => c.textContent), D)).includes('tick'));
  assert.equal(await stopLineOf(page, 'basys2/src/counter.v'), 25);
  // its console line a link to its line
  assert.equal(await page.eval((d) => [...document.querySelectorAll(`${d} .isim-ln`)].find((l) => / stopped at /.test(l.textContent)).title, D), 'basys2/src/counter.v:25');
  // the steps: into another always block, over in it, out of it to the VHDL
  assert.equal(await stepTo(page, 'into'), 'tb_top.uut.u_display/always_31 stopped at basys2/src/sevenseg.v:32 (step), at 130 ns, delta 1');
  assert.equal(await stopLineOf(page, 'basys2/src/counter.v'), null);   // (the mark gone: sevenseg.v not open)
  assert.equal(await stepTo(page, 'over'), 'tb_top.uut.u_display/always_31 stopped at basys2/src/sevenseg.v:36 (step), at 130 ns, delta 1');
  assert.equal(await stepTo(page, 'out'), 'tb_top.uut.u_speed/state_register stopped at basys2/src/speed_ctrl.vhd:103 (step), at 130 ns, delta 1');
  // Run to Cursor: the line of the cursor of the editor the user was in last (counter.v's, not the stopped file's); then
  // again, its breakpoint on the way first
  assert.equal(await stepTo(page, 'cursor'), 'tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:27 (Run to Cursor), at 150 ns, delta 1');
  assert.equal(await stopLineOf(page, 'basys2/src/counter.v'), 27);
  assert.equal(await stepTo(page, 'cursor'), 'tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:25 (breakpoint), at 170 ns, delta 1');
  assert.equal(await stopLineOf(page, 'basys2/src/counter.v'), 25);
  // Portuguese: the buttons, the stop's lines
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .isim-dbg-btn[data-step="over"]`)?.textContent === 'Passar', [D], { what: 'Passar' });
  assert.deepEqual(await shown(page), ['Entrar', 'Passar', 'Sair', 'Correr até ao Cursor']);
  assert.deepEqual((await ssimLines(page)).filter((l) => / parado em /.test(l)).slice(-2), ['tb_top.uut.u_pre/always_19 parado em basys2/src/counter.v:27 (Correr até ao Cursor), aos 150 ns, delta 1',
    'tb_top.uut.u_pre/always_19 parado em basys2/src/counter.v:25 (ponto de paragem), aos 170 ns, delta 1']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .isim-st-msg`).textContent, D), 'Parado em basys2/src/counter.v:25');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // its breakpoint cleared; Run All goes on from the stop to the end, the steps hidden, Pause shown, the mark gone
  await toggle(page, 'basys2/src/counter.v', 25, 0);
  await front(page, 'isim:tb_top');
  const n = (await ssimLines(page)).length;
  await page.eval(() => window.SilinxApp.findDoc('isim:tb_top').view.runAll());
  await page.waitFor(() => !window.SilinxApp.findDoc('isim:tb_top').view.state.running, [], { what: 'Run All', timeout: 60000 });
  assert.deepEqual((await ssimLines(page)).slice(n).filter((l) => STOP.test(l)), []);
  assert.equal((await ssimLines(page)).at(-1), 'Run All stopped at the 1 ms limit (time 1 ms)');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .isim-dbg-btn`)].filter((b) => !b.hidden).map((b) => b.dataset.step), D), ['pause']);
  assert.equal(await stopLineOf(page, 'basys2/src/counter.v'), null);
  assert.deepEqual((await ssimLines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

const TB = `library ieee; use ieee.std_logic_1164.all;
entity tb is end;
architecture s of tb is
  signal clk : std_logic := '0';
  signal n : integer := 0;
begin
  clk <= not clk after 5 ns;
  process (clk)
    variable k : integer := 10;
    variable up : boolean := false;
  begin
    if rising_edge(clk) then
      k := k + 1;
      up := not up;
      n <= k;
    end if;
  end process;
end;
`;

uiTest('#6650 a VHDL test bench: its process\'s variables in Objects at a stop, after a step; Pause stops a run going on', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'HdlVars', files: { 'xc3s250e/sim/tb.vhd': TB }, simTop: 'tb' });
  await page.openProject('HdlVars');
  await toggle(page, 'xc3s250e/sim/tb.vhd', 14, 1);
  await page.setView('sim');
  await page.treeRow('#hier', 'tb');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && !!document.querySelector('.doc:not([hidden]) .isim-console'), [], { what: 'SSim' });
  assert.equal(await nextLine(page, 0, STOP), 'tb/process_8 stopped at xc3s250e/sim/tb.vhd:14 (breakpoint), at 5 ns, delta 0');
  assert.equal(await nextLine(page, 0, /^Variables: /), 'Variables: k = 11, up = false.');
  await page.waitFor(() => !window.Silinx.active.view.state.running, [], { what: 'the run ended' });
  const vars = () => page.eval((d) => [...document.querySelectorAll(`${d} .isim-objs tr.isim-var`)].map((r) => [...r.children].slice(1).map((c) => c.textContent)), D);
  assert.deepEqual(await vars(), [['k', '11', 'variable'], ['up', 'false', 'variable']]);
  // (Step Over: its next statement, its variables then)
  assert.equal(await stepTo(page, 'over'), 'tb/process_8 stopped at xc3s250e/sim/tb.vhd:15 (step), at 5 ns, delta 0');
  assert.deepEqual(await vars(), [['k', '11', 'variable'], ['up', 'true', 'variable']]);
  // its breakpoint cleared; Run All, then Pause: stopped at the next statement run
  await toggle(page, 'xc3s250e/sim/tb.vhd', 14, 0);
  await front(page, 'isim:tb');
  const n = (await ssimLines(page)).length;
  await page.eval(() => { window.SilinxApp.findDoc('isim:tb').view.runAll(); });
  await page.waitFor((d) => !document.querySelector(`${d} .isim-dbg-btn[data-step="pause"]`)?.disabled, [D], { what: 'Pause enabled while it runs' });
  await page.eval((d) => document.querySelector(`${d} .isim-dbg-btn[data-step="pause"]`).click(), D);
  assert.match(await nextLine(page, n, STOP), /^tb\/(assign_7|process_8) stopped at xc3s250e\/sim\/tb\.vhd:\d+ \(Pause\), at [\d.]+ [nup]s, delta 0$/);
  assert.deepEqual((await ssimLines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
