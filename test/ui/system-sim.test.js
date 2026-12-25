// UI (#4701): the System's simulation view. A multi-device project (the uart example's modules, an AVR's echo program as a
// .hex): its System, an Arduino Uno linked by UART to the FPGA node, on its bench (migrated from its System document);
// Simulate Bench opens its simulation in a document of its own (syssim:bench.circ.json), Run 100 ms:
// the FPGA node's module compiled (Yosys), the AVR's "Hi" and the FPGA's echo of each byte (and the AVR's answers plus
// one) in the link inspector, its time in the document's status line; the waves in the waveform viewer, a scope a node;
// the FPGA's every output and each link's bytes there too, on one time scale (#6651); the console's lines, no warnings. A
// terminal linked to the FPGA instead: a line typed, its echo read back. The AVR's firmware an .elf instead (#5198): its
// bytes read by the page, the same run. Portuguese. Its run (#6255): the panel redrawn once a frame at most, a wire's
// section kept while its traffic stays the same; held while the page is hidden, on from where it was when shown.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { intelHex, echoProgram, avrElf } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const BENCH = 'bench.circ.json';
const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { rx: 'J3', tx: 'A3' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 };
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 };
const TERM = { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 200 };
const doc = (nodes, links) => JSON.stringify({ format: 'silinx-system', version: 2, name: 'uart_avr', nodes, links }, null, 2);

async function systemProject(name, system) {
  await makeProject(env, { name, template: 'uart-fpga', files: { 'uart_avr.sys.json': system, 'fw/echo.hex': intelHex(echoProgram()) } });
  oldSystemProject(env, name);   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
}
// Simulate Bench: the project opened (its System document migrated onto its bench), its simulation in its own document
async function simulateBench(page, name) {
  await page.openProject(name);
  await page.eval((b) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(b); }), BENCH);
  await page.waitFor((ed) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${ed} .sys-run-for`), [ED], { what: 'the simulation view' });
}
const state = (page) => page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim?.state() ?? null);
const consoleLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));

uiTest('#4701 Simulate Bench: an AVR and the FPGA by UART, their bytes in the link inspector, the waves; Portuguese', E, async (page) => {
  await systemProject('CoSim', doc([UNO, FPGA], [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' }]));
  // (the compile said in the console, never in the view nor its status line, #6256)
  await page.eval(() => { window.__sawCompiling = false; new MutationObserver(() => { if (/Compiling…/.test(document.body.textContent)) window.__sawCompiling = true; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await simulateBench(page, 'CoSim');
  // (the Try it panel's look, its lighter green: the document's host, #5194; the System editor's Try it button gone with it)
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .sys-sim-host`).classList.contains('try-it-body'), ED), true);
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor(() => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json').sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: '100 ms run', timeout: 60000 });
  const s = await state(page);
  const text = (w) => String.fromCharCode(...s.traffic.find((t) => t.wire === w).bytes.map((b) => b.byte));
  assert.deepEqual(s.traffic.map((t) => [t.wire, t.from, t.to]), [['serial_uno', 'uno.D1', 'fpga.rx'], ['serial_fpga', 'fpga.tx', 'uno.D0']]);
  assert.equal(text('serial_uno').slice(0, 6), 'HiIjJk');
  assert.equal(text('serial_fpga').slice(0, 5), 'HiIjJ');
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  // the link inspector: each wire, its text and its bytes
  const insp = await page.eval((ed) => [...document.querySelectorAll(`${ed} .sys-wire`)].map((w) => [w.querySelector('.sys-wire-cap').textContent, w.querySelector('.sys-wire-text').textContent.slice(0, 6), w.querySelector('.sys-byte')?.textContent]), ED);
  assert.match(insp[0][0], /^serial_uno: uno\.D1 → fpga\.rx · 9600 8N1 · \d+ B$/);
  assert.deepEqual(insp.map((x) => [x[1].slice(0, 5), x[2]]), [['HiIjJ', '0x48 \'H\''], ['HiIjJ', '0x48 \'H\'']]);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .doc-status`).textContent, ED), 't = 100 ms');
  const lines = await consoleLines(page);
  assert.ok(lines.includes('Simulate Bench: uno, fpga ready, 2 wire(s).'), lines.join('\n'));
  assert.ok(lines.indexOf('Simulate Bench: compiling…') >= 0 && lines.indexOf('Simulate Bench: compiling…') < lines.indexOf('Simulate Bench: uno, fpga ready, 2 wire(s).'), lines.join('\n'));
  assert.equal(await page.eval(() => window.__sawCompiling), false);
  assert.ok(lines.includes('Simulate Bench: paused at 100 ms.'), lines.join('\n'));
  // (what its devices do not simulate, #5499: a line each, said once, not again when it is restarted)
  const NOT = ["uno: not simulated: SPI and TWI as a peripheral (master only); the rest of the board's bootloader (its registers, its stack, its uploads); the analog comparator; timer 2's own crystal.",
    "fpga: not simulated: the gates' and wires' delays; clocks other than the main one."];
  const omits = (all, re) => all.filter((l) => re.test(l));
  assert.deepEqual(omits(lines, /: not simulated: /), NOT);
  // the waves: a scope a node, and the links
  await page.click(`${ED} .sys-waves`);
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:CoSim' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  // (the Simulation tab in front, as a module's waves, #5337, #8545)
  assert.equal(await page.eval(() => document.getElementById('left').dataset.page ?? null), 'sim');
  const rows = await page.eval(() => window.SilinxApp.findDoc('syswaves:CoSim').view.getState().rows.map((r) => r.path));
  // (the Uno's pins each once, its program's too, not only its links', #6550; the FPGA's every output, its LEDs and its
  // display's too, each bit, and each link's bytes beside its line, #6651)
  const bits = (p, n) => Array.from({ length: n }, (_, i) => `uart_avr.fpga.${p}[${i}]`);
  assert.deepEqual(rows, ['uart_avr.uno.D0', 'uart_avr.uno.D1', ...['D2', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13'].map((p) => `uart_avr.uno.${p}`), 'uart_avr.fpga.rx', 'uart_avr.fpga.tx',
    ...bits('led', 8), ...bits('seg', 7), 'uart_avr.fpga.dp', ...bits('an', 4), 'uart_avr.links.serial_uno', 'uart_avr.links.serial_uno_byte', 'uart_avr.links.serial_fpga', 'uart_avr.links.serial_fpga_byte']);
  // (the Uno's registers in its scope `regs`, not rows until added: one added by its path, as a saved view does, #6651)
  await page.eval(() => { const v = window.SilinxApp.findDoc('syswaves:CoSim').view, st = v.getState(); v.setState({ ...st, rows: [...st.rows, { kind: 'sig', path: 'uart_avr.uno.regs.r24' }] }); });
  assert.equal((await page.eval(() => window.SilinxApp.findDoc('syswaves:CoSim').view.getState().rows.map((r) => r.path))).at(-1), 'uart_avr.uno.regs.r24');
  await page.eval(() => window.SilinxApp.activateDoc(window.SilinxApp.findDoc('syssim:bench.circ.json')));
  // (restarted: made ready again, its devices' notes not said again)
  await page.click(`${ED} .sys-restart`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent.trim() === 'Simulate Bench: uno, fpga ready, 2 wire(s).').length === 2, [], { what: 'ready again', timeout: 60000 });
  assert.deepEqual(omits(await consoleLines(page), /: not simulated: /), NOT);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-run-for`)?.textContent === 'Correr 100 ms' && document.querySelector(`${ed} .sys-waves`)?.textContent === 'Ondas', [ED], { what: 'Portuguese' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .sys-restart`)?.textContent ?? null, ED), 'Reiniciar');
  assert.deepEqual(omits(await consoleLines(page), /: não simulado: /), ['uno: não simulado: o SPI e o TWI como periférico (só como mestre); o resto do bootloader da placa (os seus registos, a sua pilha, os seus carregamentos); o comparador analógico; o cristal próprio do temporizador 2.',
    'fpga: não simulado: os atrasos das portas e das ligações; os relógios além do principal.']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#4701 Simulate Bench: a terminal typing to the FPGA, its echo read back; Restart from 0', E, async (page) => {
  await systemProject('CoTerm', doc([FPGA, TERM], [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }]));
  await simulateBench(page, 'CoTerm');
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-term-in`) && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [ED], { what: 'the terminal', timeout: 60000 });
  await page.click(`${ED} .sys-term-in`);
  await page.type('OK');
  await page.key('Enter');
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-term-out`)?.textContent === 'OK\n', [ED], { what: 'the echo', timeout: 30000 });
  await page.waitFor(() => !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [], { what: 'the run ended', timeout: 30000 });
  assert.deepEqual((await state(page)).warnings, []);
  await page.click(`${ED} .sys-restart`);
  await page.waitFor((ed) => document.querySelector(`${ed} .doc-status`)?.textContent === 't = 0 ms' && document.querySelector(`${ed} .sys-term-out`)?.textContent === '', [ED], { what: 'restarted', timeout: 60000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#5198 Simulate Bench with an .elf firmware: its bytes read by the page, the AVR\'s and the FPGA\'s bytes those of the .hex', E, async (page) => {
  await systemProject('CoElf', doc([{ ...UNO, firmware: 'fw/echo.elf' }, FPGA], [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' }]));
  await fsp.writeFile(path.join(env.server.workspace, 'CoElf', 'fw', 'echo.elf'), avrElf(echoProgram()));
  await simulateBench(page, 'CoElf');
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor(() => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json').sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: '100 ms run', timeout: 60000 });
  const s = await state(page);
  const text = (w) => String.fromCharCode(...s.traffic.find((t) => t.wire === w).bytes.map((b) => b.byte));
  assert.equal(text('serial_uno').slice(0, 6), 'HiIjJk');
  assert.equal(text('serial_fpga').slice(0, 5), 'HiIjJ');
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  const lines = await consoleLines(page);
  assert.ok(lines.includes('Simulate Bench: uno, fpga ready, 2 wire(s).'), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

const setHidden = (page, on) => page.eval((x) => {
  if (x) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  else delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}, on);

uiTest('#6255 Simulate Bench\'s run: redrawn once a frame at most, a wire\'s section kept while its traffic stays; held while hidden, on when shown', E, async (page) => {
  await systemProject('CoPace', doc([UNO, FPGA], [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' }]));
  await simulateBench(page, 'CoPace');
  const sim = () => page.eval(() => { const v = window.SilinxApp.findDoc('syssim:bench.circ.json').sim; return { ...v.stats(), now: v.state()?.now ?? 0, running: !!v.state()?.running, held: v.held() }; });
  await page.click(`${ED} .sys-run`);
  await page.waitFor(() => (window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.now ?? 0) > 30e9, [], { what: 'running', timeout: 60000 });
  // the page hidden: held, its time standing still; shown: on from there
  await setHidden(page, true);
  await page.waitFor(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.held(), [], { what: 'held' });
  await new Promise((r) => setTimeout(r, 300));   // (a slice in flight let in)
  const t0 = (await sim()).now;
  await new Promise((r) => setTimeout(r, 800));
  assert.deepEqual([(await sim()).now, (await sim()).running], [t0, true]);
  await setHidden(page, false);
  await page.waitFor((t) => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state().now > t + 20e9, [t0], { what: 'on again', timeout: 30000 });
  assert.equal((await sim()).held, false);
  await page.click(`${ED} .sys-run`);   // (Pause)
  await page.waitFor(() => !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state().running, [], { what: 'paused' });
  // (running until its last slice has landed: said paused by then, at the time it shows, #10668)
  assert.equal((await consoleLines(page)).filter((l) => /^Simulate Bench: paused at /.test(l)).length, 1);
  // (a redraw a frame at most, and one when it stops: never one per slice and more)
  const s = await sim();
  assert.ok(s.slices > 10 && s.draws <= s.slices + 1, JSON.stringify(s));
  // the wires' sections kept by a redraw that finds their traffic the same
  await page.eval((ed) => { for (const w of document.querySelectorAll(`${ed} .sys-wire`)) w.__kept = true; }, ED);
  await page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.refresh());
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .sys-wire`)].map((w) => [w.dataset.wire, w.__kept === true]), ED), [['serial_uno', true], ['serial_fpga', true]]);
  assert.match(await page.eval((ed) => document.querySelector(`${ed} .sys-wire-text`).textContent, ED), /^HiIjJ/);
  assert.deepEqual((await consoleLines(page)).filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
