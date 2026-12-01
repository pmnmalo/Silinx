// UI (#6651, #6541's "On the bench"): Try it a node from the bench. uart-avr's Uno: its row's Try it in the Processes
// opens its program (uno/hello.asm) with the Try it panel, a routine called there; the FPGA node's Try it refused (its top
// module uart is HDL, no drawing: Simulate Node runs it), said in the console; the Uno's board part's Properties in the
// Circuit editor have its Try it, which opens the program's panel again; in Portuguese, the row, its line and the button. The
// console's warnings and errors: that refusal alone.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const P = '.doc:not([hidden]) .try-routine';
const ASM = ['main: rjmp main', 'inc2: inc r24', 'inc r24', 'ret'].join('\n');
const FPGA_NO = 'ERROR: Try it: fpga: its top module uart is no drawing (a schematic, a state diagram, a Petri net, an ASM chart or a circuit): Simulate Node runs it';
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((e) => e.textContent));
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#6651 Try it a node from the bench: its row\'s, its board part\'s; an HDL top refused; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NodeTry', template: 'uart-avr', files: { 'uno/hello.asm': ASM } });
  await page.setViewport(1680, 1050);
  await page.openProject('NodeTry');
  // the Uno's row: Try it, before its Simulate Node and Emulate Node
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Try it'), [], { what: 'its Try it' });
  const p = await procs(page);
  assert.ok(p.indexOf('Try it') < p.indexOf('Simulate Node') && p.indexOf('Simulate Node') < p.indexOf('Emulate Node'), p.join());
  await page.treeRow('#procs', 'Try it', { dbl: true, exact: true });
  await page.waitFor((x) => window.Silinx.active?.id === 'file:uno/hello.asm' && !!document.querySelector(`${x} .try-routine-pick option`), [P], { what: 'its program, its Try it panel' });
  await page.waitConsole(/^Try it: node uno: uno\/hello\.asm$/m);
  assert.deepEqual(await page.eval((x) => [...document.querySelectorAll(`${x} .try-routine-pick option`)].map((o) => o.value), P), ['main', 'inc2']);
  await page.fill(`${P} .try-routine-pick`, 'inc2');
  await page.fill(`${P} .try-routine-regs`, 'r24=5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((x) => document.querySelectorAll(`${x} .try-routine-line`)[1]?.textContent === 'Registers changed: r24 0x05 → 0x07.', [P], { what: 'its result' });

  // the FPGA node's: refused, said
  await page.treeRow('#hier', 'fpga', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Try it'), [], { what: 'its Try it' });
  await page.treeRow('#procs', 'Try it', { dbl: true, exact: true });
  await page.waitConsole(/top module uart is no drawing/);
  assert.deepEqual(await bad(page), [FPGA_NO]);

  // the board part's Properties on the bench: its Try it (the program's tab closed first), none on a LED's
  await page.eval(async () => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('file:uno/hello.asm')));
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=M1]`), [ED], { what: 'the bench' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'M1' }));
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-selection .circ-node-try`), [ED], { what: 'its Try it' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-node-try`).textContent, ED), 'Try it');
  await page.click(`${ED} .circ-selection .circ-node-try`);
  await page.waitFor((x) => window.Silinx.active?.id === 'file:uno/hello.asm' && !!document.querySelector(`${x} .try-routine-pick option`), [P], { what: 'its program, its Try it panel again' });

  // Portuguese: the row's and the button's
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Experimentar'), [], { what: 'Experimentar' });
  // (its program's tab closed first: its Try it done when it is open again, the line then said twice, #6274's
  // console drawn again in Portuguese)
  await page.eval(async () => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('file:uno/hello.asm')));
  await page.treeRow('#procs', 'Experimentar', { dbl: true, exact: true });
  await page.waitFor((x) => window.Silinx.active?.id === 'file:uno/hello.asm' && !!document.querySelector(`${x} .try-routine-pick option`), [P], { what: 'its program again' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'Experimentar: nó uno: uno/hello.asm').length === 3, [], { what: 'its line in Portuguese' });
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench again' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'M1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-try`)?.textContent === 'Experimentar', [ED], { what: 'its button in Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), [FPGA_NO]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
