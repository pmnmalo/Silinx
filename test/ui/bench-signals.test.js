// UI (#8070): the design's signals at an FPGA board's parts and a bare chip's pins, everywhere the board or chip is drawn,
// in design and in Try it: gates-fpga's led<1>, led<0> under LD1, LD0 and sw<3>…sw<0> under SW3…SW0, a dash under a part no
// port is on, as the Board Emulator writes them. The bench's Basys2 (web/js/circuit-draw-board.js): its labels under its
// parts, none over its silkscreen (#5636); its constraints file changed on disk, drawn again; its bench's Try it, still
// there. A multi-device bench's FPGA board (uart-avr). A bare chip (#8049, web/js/circuit-draw-chip.js): its balls' ports,
// in design and in Try it. The Board Emulator (a single device's Try it) and the System Emulator's FPGA board: their labels
// (web/js/emulator-board.js, the same layouts). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const said = (page, re) => page.waitFor((s) => [...document.querySelectorAll('#console-log .ln')].some((l) => new RegExp(s).test(l.textContent)), [re.source], { what: re.source, timeout: 120000 });
// the bench's board's signals: { led1: 'led<1>', … } (its part `id`'s, else the first board's)
const boardSignals = (page) => page.eval((ed) => Object.fromEntries([...document.querySelectorAll(`${ed} .circ-board .circ-bd-port`)].map((t) => [t.dataset.port, t.textContent])), ED);
// the chip's: { P11: 'sw<0>', … }
const chipSignals = (page) => page.eval((ed) => Object.fromEntries([...document.querySelectorAll(`${ed} .circ-chip-port`)].map((t) => [t.dataset.pin, t.querySelector('title')?.textContent ?? t.textContent])), ED);
const GATES = { led1: 'led<1>', led0: 'led<0>', sw3: 'sw<3>', sw2: 'sw<2>', sw1: 'sw<1>', sw0: 'sw<0>' };
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

async function openBench(page) {
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
}

uiTest('#8070 the bench\'s Basys2: the signals under its parts, never over its silkscreen; its constraints changed, drawn again; in its Try it too', E, async (page) => {
  await makeProject(env, { name: 'SigBoard', template: 'gates-fpga' });
  await page.openProject('SigBoard');
  await openBench(page);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-bd-port[data-port="led1"]`)?.textContent === 'led<1>', [ED], { what: 'the signals drawn', timeout: 30000 });
  const sig = await boardSignals(page);
  assert.deepEqual(pick(sig, [...Object.keys(GATES), 'led7', 'sw7', 'btn0', 'an0']), { ...GATES, led7: '—', sw7: '—', btn0: '—', an0: '—' });
  assert.equal(Object.keys(sig).length, 24, 'every part the Board Emulator labels: 8 LEDs, 8 switches, 4 digits, 4 buttons');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-bd-port.nc`)].length, ED), 18, 'the parts no port is on dimmed');
  // (under its parts, over no silkscreen: LD1's name over its LED, its pin's under it, its signal under that)
  const over = await page.eval((ed) => {
    const box = (e) => e.getBoundingClientRect(), cut = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const silk = [...document.querySelectorAll(`${ed} .circ-board .circ-bd-silk`)].map(box);
    return [...document.querySelectorAll(`${ed} .circ-board .circ-bd-port`)].filter((t) => silk.some((s) => cut(box(t), s))).map((t) => t.dataset.port);
  }, ED);
  assert.deepEqual(over, [], 'no signal over the silkscreen');
  const [ld1, pin1, sig1] = await page.eval((ed) => {
    const silk = [...document.querySelectorAll(`${ed} .circ-board .circ-bd-silk`)];
    return [silk.find((t) => t.textContent === 'LD1'), silk.find((t) => t.textContent === '(M11)'), document.querySelector(`${ed} .circ-bd-port[data-port="led1"]`)].map((e) => e.getBoundingClientRect().top);
  }, ED);
  assert.ok(ld1 < pin1 && pin1 < sig1, `LD1 (${ld1}), its pin (${pin1}), its signal (${sig1}) one under the other`);
  // its constraints file changed on disk (the MCP server, another program): led<0> on G1, LD7's pin
  const ucf = await page.eval(() => window.SilinxApp.S.fileTree.find((f) => /\.ucf$/i.test(f)));
  const text = await env.server.api('GET', `/api/projects/SigBoard/file?path=${encodeURIComponent(ucf)}`, undefined, { text: true });
  assert.match(text, /NET "led<0>" LOC = "M5"/);
  await writeWs(env, 'SigBoard', ucf, text.replace('NET "led<0>" LOC = "M5"', 'NET "led<0>" LOC = "G1"'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-bd-port[data-port="led7"]`)?.textContent === 'led<0>', [ED], { what: 'led<0> under LD7', timeout: 30000 });
  assert.deepEqual(pick(await boardSignals(page), ['led7', 'led0', 'led1']), { led7: 'led<0>', led0: '—', led1: 'led<1>' });
  // its bench's Try it: the same drawing, the same signals
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await said(page, /^Try it: bench: .*ready/);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-simbar`)?.hidden, [ED], { what: 'Try it on' });
  assert.deepEqual(pick(await boardSignals(page), ['led7', 'led1', 'sw3', 'sw0', 'btn0']), { led7: 'led<0>', led1: 'led<1>', sw3: 'sw<3>', sw0: 'sw<0>', btn0: '—' });
  await page.click(`${ED} .circ-sim-btn`);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8070 a multi-device bench\'s FPGA board (uart-avr): its node\'s signals', E, async (page) => {
  await makeProject(env, { name: 'SigSystem', template: 'uart-avr' });
  await page.openProject('SigSystem');
  await openBench(page);
  // (drawn as its components at first, #6590: its parts' view)
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-components`), [ED], { what: 'its components', timeout: 30000 });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-bd-port[data-port="btn0"]`)?.textContent === 'btn<0>', [ED], { what: 'the signals drawn', timeout: 30000 });
  assert.deepEqual(pick(await boardSignals(page), ['btn0', 'led0', 'led1', 'btn3']), { btn0: 'btn<0>', led0: 'led<0>', led1: 'led<1>', btn3: '—' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8070 a bare chip (#8049): its balls\' signals, in design and in Try it', E, async (page) => {
  await makeProject(env, { name: 'SigChip', template: 'gates-fpga', board: null });
  await page.openProject('SigChip');
  await openBench(page);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-chip-port`).length === 6, [ED], { what: 'its six ports', timeout: 30000 });
  const CHIP = { P11: 'sw<0>', L3: 'sw<1>', K3: 'sw<2>', B4: 'sw<3>', M5: 'led<0>', M11: 'led<1>' };
  assert.deepEqual(await chipSignals(page), CHIP);
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await said(page, /^Try it: bench: xc3s250e, bench ready, 1 board\(s\)\.$/);
  assert.deepEqual(await chipSignals(page), CHIP);
  await page.click(`${ED} .circ-sim-btn`);
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8070 the Board Emulator and the System Emulator\'s FPGA board: their parts\' signals', E, async (page) => {
  await makeProject(env, { name: 'SigEmu', template: 'gates-fpga' });
  await page.openProject('SigEmu');
  await page.eval(async () => (await import('/js/viewers.js')).openEmulator('gates', { quiet: true }));
  await page.waitFor(() => window.SilinxApp.findDoc('emulator')?.view?.outputs, [], { what: 'the Board Emulator', timeout: 60000 });
  const ports = (sel) => page.eval((s) => [...document.querySelectorAll(s)].map((e) => e.textContent), sel);
  // (LD7, SW7 … LD0, SW0; AN3…AN0; BTN3…BTN0)
  assert.deepEqual(await ports('.emu-pcb .emu-port'), ['—', '—', '—', '—', '—', '—', '—', '—', '—', 'sw<3>', '—', 'sw<2>', 'led<1>', 'sw<1>', 'led<0>', 'sw<0>', '—', '—', '—', '—', '—', '—', '—', '—']);
  // the System Emulator's FPGA board (uart-avr's): the same labels
  await makeProject(env, { name: 'SigSysEmu', template: 'uart-avr' });
  await page.openProject('SigSysEmu');
  await page.click('#task-switch .task-btn[data-task="edit"]');   // (its documents shown, #5276: Design's since #8051)
  await page.eval(async () => (await import('/js/system-emu-open.js')).openSystemEmulator('bench.circ.json', null, { nodes: ['fpga'] }));
  const EMU = `${ED} .sys-emu [data-node=fpga]`;
  await page.waitFor((s) => document.querySelectorAll(`${s} .emu-port`).length > 0, [EMU], { what: 'the System Emulator', timeout: 60000 });
  const sys = await ports(`${EMU} .emu-port`);
  // (LD7, SW7 … LD0, SW0; AN3…AN0; BTN3…BTN0: its one-bit btn named by its port, as the emulator's wiring names it)
  assert.deepEqual(sys, ['led<7>', '—', 'led<6>', '—', 'led<5>', '—', 'led<4>', '—', 'led<3>', '—', 'led<2>', '—', 'led<1>', '—', 'led<0>', '—', 'an<3>', 'an<2>', 'an<1>', 'an<0>', '—', '—', '—', 'btn']);
  // (the FPGA alone, as asked: the link to the Arduino a terminal, said)
  assert.deepEqual(await bad(page), ['WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)']);
}, { timeout: 240000 });
