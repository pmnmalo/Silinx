// UI (#8074): the design's signals at an FPGA board's Pmod and header pins, everywhere the board is drawn, in design and
// in Try it: uart-fpga's tx on the Basys2's JA2 (A3) and rx on its JA3 (J3) (web/js/board-header-signals.js). The bench's
// Basys2 (web/js/circuit-draw-board.js): by its pins, none over its silkscreen nor over one another (#5636), the port in
// the pin's tip; its bench's Try it, still there. The Board Emulator and I/O Pin Planning's Board view (their frames: an
// SVG over the drawing), the System Emulator's FPGA board (uart-avr's). A board whose Pmods have two rows (the Arty A7:
// its outer row toward its edge, its inner row toward the board; a pin with no room, its port in its tip). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// the signals at the pins under `sel`: { JA2: 'tx', … } (a cut one's whole name, its tip's)
const pinSignals = (page, sel) => page.eval((s) => Object.fromEntries([...document.querySelectorAll(`${s} .bd-pin-port`)].map((t) => [t.dataset.pin, t.querySelector('title')?.textContent ?? t.textContent])), sel);
const waitPins = (page, sel, what) => page.waitFor((s) => document.querySelectorAll(`${s} .bd-pin-port`).length > 0, [sel], { what, timeout: 60000 });
// the labels under `sel` that cover a text of the drawing or another label: ['JA2/JA', …]
const overlaps = (page, sel) => page.eval((s) => {
  const box = (e) => e.getBoundingClientRect(), cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const labels = [...document.querySelectorAll(`${s} .bd-pin-port`)];
  const texts = [...document.querySelectorAll(`${s} .emu-pcb-art text, ${s} .circ-bd-port, ${s} .emu-port`)].filter((t) => t.textContent.trim());
  return labels.flatMap((l) => [...texts, ...labels.filter((o) => o !== l)].filter((t) => cut(box(l), box(t))).map((t) => `${l.dataset.pin}/${t.dataset.pin ?? t.textContent}`));
}, sel);
const UART = { JA2: 'tx', JA3: 'rx' };

uiTest('#8074 the bench\'s Basys2: tx and rx at its Pmod JA\'s pins, in design and in Try it, in the pins\' tips', E, async (page) => {
  await makeProject(env, { name: 'PmodBench', template: 'uart-fpga' });
  await page.openProject('PmodBench');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await waitPins(page, `${ED} .circ-board`, 'the bench\'s board');
  assert.deepEqual(await pinSignals(page, `${ED} .circ-board`), UART);
  assert.deepEqual(await overlaps(page, `${ED} .circ-board`), []);
  // (the port in its pin's tip, a pin with no port none)
  const tips = await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-pin title`)].map((t) => t.textContent).filter((t) => /JA[1-4]\)/.test(t)), ED);
  assert.deepEqual(tips.map((t) => t.replace(/^\S+ pin \d+ /, '')), ['(JA1)', '(JA2) = tx', '(JA3) = rx', '(JA4)']);
  // Try it: still there
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Try it: bench: .*ready/.test(l.textContent)), [], { what: 'Try it', timeout: 120000 });
  assert.deepEqual(await pinSignals(page, `${ED} .circ-board`), UART);
  await page.click(`${ED} .circ-sim-btn`);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8074 the Board Emulator, I/O Pin Planning\'s Board view and the System Emulator\'s FPGA board: tx and rx at JA', E, async (page) => {
  await makeProject(env, { name: 'PmodEmu', template: 'uart-fpga' });
  await page.openProject('PmodEmu');
  await page.eval(async () => (await import('/js/viewers.js')).openEmulator('uart', { quiet: true }));
  await page.waitFor(() => window.SilinxApp.findDoc('emulator')?.view?.outputs, [], { what: 'the Board Emulator', timeout: 60000 });
  await page.eval(() => window.SilinxApp.activateDoc(window.SilinxApp.findDoc('emulator')));
  await waitPins(page, `${ED} .emu-pcb`, 'the Board Emulator\'s Pmods');
  assert.deepEqual(await pinSignals(page, `${ED} .emu-pcb`), UART);
  assert.deepEqual(await overlaps(page, `${ED} .emu-pcb`), []);
  // I/O Pin Planning's Board view
  await page.menu('Tools', 'I/O Pin Planning');
  await page.waitFor(() => window.Silinx.active?.id === 'pins', [], { what: 'the planner' });
  await page.click(`${ED} .pin-planner .pp-bar .pp-view`, { text: 'Board' });
  await waitPins(page, `${ED} .pin-planner .pp-board`, 'the planner\'s Pmods');
  assert.deepEqual(await pinSignals(page, `${ED} .pin-planner .pp-board`), UART);
  // the System Emulator's FPGA board (uart-avr's)
  await makeProject(env, { name: 'PmodSysEmu', template: 'uart-avr' });
  await page.openProject('PmodSysEmu');
  await page.click('#task-switch .task-btn[data-task="edit"]');   // (Try it's documents Design's, #8051)
  await page.eval(async () => (await import('/js/system-emu-open.js')).openSystemEmulator('bench.circ.json', null, { nodes: ['fpga'] }));
  const EMU = `${ED} .sys-emu [data-node=fpga]`;
  await waitPins(page, EMU, 'the System Emulator\'s Pmods');
  assert.deepEqual(await pinSignals(page, EMU), UART);
  assert.deepEqual(await bad(page), ['WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)']);
}, { timeout: 240000 });

// the Arty A7's: x on JA, y on JB (its .xdc)
const ARTY = 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic_vector(7 downto 0); y : out std_logic_vector(7 downto 0)); end a;\narchitecture rtl of a is begin y <= x; end rtl;\n';
const XDC = [['x', ['G13', 'B11', 'A11', 'D12', 'D13', 'B18', 'A18', 'K16']], ['y', ['E15', 'E16', 'D15', 'C15', 'J17', 'J18', 'K15', 'J15']]]
  .flatMap(([p, locs]) => locs.map((l, i) => `set_property PACKAGE_PIN ${l} [get_ports {${p}[${i}]}]\n`)).join('');

uiTest('#8074 the Arty A7\'s two-row Pmods: every pin a port is on written, none over the silkscreen nor another', E, async (page) => {
  await makeProject(env, { name: 'PmodArty', board: 'arty-a7', top: 'a', constraints: 'arty-a7/constraints/pins.xdc', files: { 'arty-a7/src/a.vhd': ARTY, 'arty-a7/constraints/pins.xdc': XDC } });
  await page.openProject('PmodArty');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await waitPins(page, `${ED} .circ-board`, 'the bench\'s board');
  const sig = await pinSignals(page, `${ED} .circ-board`);
  // (JA10 and JB10, between their silkscreen's GND VCC and the next pin, no room: their ports in their tips alone)
  const x = (i) => `x<${i}>`, y = (i) => `y<${i}>`;
  assert.deepEqual(sig, { JA1: x(0), JA2: x(1), JA3: x(2), JA4: x(3), JA7: x(4), JA8: x(5), JA9: x(6), JB1: y(0), JB2: y(1), JB3: y(2), JB4: y(3), JB7: y(4), JB8: y(5), JB9: y(6) });
  const tips = await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-pin title`)].map((t) => t.textContent).filter((t) => /J[AB]10\)/.test(t)), ED);
  assert.deepEqual(tips.map((t) => t.replace(/^\S+ pin \d+ /, '')), ['(JA10) = x<7>', '(JB10) = y<7>']);
  // (the outer row's toward the board's top edge, the inner row's toward the board: rotated, anchored at either end)
  const anchors = await page.eval((ed) => Object.fromEntries([...document.querySelectorAll(`${ed} .circ-board .bd-pin-port`)].map((t) => [t.dataset.pin, t.getAttribute('text-anchor')])), ED);
  assert.deepEqual([anchors.JA1, anchors.JA7], ['start', 'end']);
  assert.deepEqual(await overlaps(page, `${ED} .circ-board`), []);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
