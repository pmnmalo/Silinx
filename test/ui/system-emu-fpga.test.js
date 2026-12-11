// UI (#8051, phase 3a): a bench's FPGA board in the System Emulator with the Board Emulator's peripherals. uart-fpga's
// Basys2: its serial terminal under its board, what BTN0 makes it send shown (at 9600 baud), its pins said in the console,
// Clear; at 1200 baud the same message is not read. vga-fpga's: its VGA monitor (640×480) drawn, its refresh rate under it.
// No warnings; Portuguese (its boxes' names, the console's line).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';
import { example, exampleUcf } from '../examples-lib.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// a multi-device project whose bench holds the example's FPGA alone, on the Basys2 with its pins (its System migrated
// onto its bench when it opens, as a project of before format 6, #7925)
async function benchOf(name, ex, { uart = false } = {}) {
  const e = example(ex), { text } = exampleUcf(ex, { board: 'basys2', variant: '250' });
  const pins = Object.fromEntries([...text.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
  // (and a serial terminal, so that the bench holds more than one device's: on the FPGA's UART, or alone)
  const sys = { format: 'silinx-system', version: 2, name: 'lab', nodes: [
    { id: 'fpga', kind: 'fpga', module: e.project.top, board: 'basys2', variant: '250', pins, x: 0, y: 0, interfaces: uart ? [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] : [] },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 300, y: 0 }],
  links: uart ? [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] : [] };
  const files = Object.fromEntries(e.design.map((f) => [`fpga/${f.path.split('/').pop()}`, f.text]));
  await makeProject(env, { name, files: { ...files, 'lab.sys.json': JSON.stringify(sys, null, 2) } });
  oldSystemProject(env, name);
}
// (Emulate Bench opened, running once ready; its FPGA node's id)
async function emulate(page) {
  await page.eval(() => import('/js/system-emulate-ui.js').then((m) => m.emulateSystem()));
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-run`)?.textContent === '⏸ Pause', [EMU], { what: 'running once ready', timeout: 90000 });
  return page.eval(() => window.Silinx.active.emulator.boards().find((b) => b.kind === 'fpga').id);
}
// (BTN0 held until the design sent its message: the bench's terminal, on its UART at 9600 baud, has it the `k`th time)
async function press(page, id, k) {
  await page.eval((n) => window.Silinx.active.emulator.press(n, 'btn', 0, true), id);
  await page.waitFor((k) => (window.Silinx.active.emulator.state()?.terminals?.term ?? '').split('Hello from Silinx!').length > k, [k], { what: `its message (${k})`, timeout: 60000 });
  await page.eval((n) => window.Silinx.active.emulator.press(n, 'btn', 0, false), id);
  // (let go for 100 ms of the run's time, past its debouncer, before the next press)
  const t0 = await page.eval(() => window.Silinx.active.emulator.state().now);
  await page.waitFor((t) => window.Silinx.active.emulator.state().now > t + 100e9, [t0], { what: 'let go', timeout: 60000 });
}
const serialOut = (page, id) => page.eval((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial-out`)?.textContent ?? null, EMU, id);

uiTest('#8051 phase 3a the System Emulator\'s FPGA board: its serial terminal (uart-fpga), BTN0\'s message at 9600 baud, not at 1200; Clear; Portuguese', E, async (page) => {
  await benchOf('EmuSerial', 'uart-fpga', { uart: true });
  await page.setViewport(1440, 900);
  await page.openProject('EmuSerial');
  const id = await emulate(page);
  assert.equal(await serialOut(page, id), '', 'its terminal under its board, empty');
  assert.equal(await page.eval((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial h4`).textContent, EMU, id), 'Serial terminal');
  assert.equal(await page.eval((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial select`).value, EMU, id), '9600');
  await press(page, id, 1);
  await page.waitFor((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial-out`)?.textContent === 'Hello from Silinx!\n', [EMU, id], { what: 'its message', timeout: 30000 });
  // Clear; at 1200 baud its message is not read as it was sent
  await page.click(`${EMU} [data-node="${id}"] .emu-serial .btn`);
  assert.equal(await serialOut(page, id), '');
  await page.eval((e, n) => { const s = document.querySelector(`${e} [data-node="${n}"] .emu-serial select`); s.value = '1200'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU, id);
  await press(page, id, 2);
  await page.waitFor((e, n) => (document.querySelector(`${e} [data-node="${n}"] .emu-serial-out`)?.textContent ?? '').length > 0, [EMU, id], { what: 'something read', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2000));
  assert.notEqual(await serialOut(page, id), 'Hello from Silinx!\n');
  const said = await lines(page);
  assert.ok(said.some((l) => new RegExp(`^Emulate Bench: ${id}: the serial terminal: TX: tx \\(pin \\S+\\) · RX: rx \\(pin \\S+\\)\\.$`).test(l)), said.join('\n'));
  assert.deepEqual(said.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial h4`)?.textContent === 'Terminal série', [EMU, id], { what: 'Portuguese' });
  const pt = await lines(page);
  assert.ok(pt.some((l) => new RegExp(`^Emular a Bancada: ${id}: o terminal série: TX: tx \\(pino \\S+\\) · RX: rx \\(pino \\S+\\)\\.$`).test(l)), pt.join('\n'));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#8051 phase 3a the System Emulator\'s FPGA board: its VGA monitor (vga-fpga), the picture drawn, its refresh rate; Portuguese', E, async (page) => {
  await benchOf('EmuVga', 'vga-fpga');
  await page.setViewport(1440, 900);
  await page.openProject('EmuVga');
  const id = await emulate(page);
  const box = `${EMU} [data-node="${id}"] .emu-vga`;
  assert.equal(await page.eval((b) => document.querySelector(`${b} h4`)?.textContent, box), 'VGA monitor (640×480)');
  await page.waitFor((b) => /^640×480 · 59\.\d+ Hz/.test(document.querySelector(`${b} .emu-vga-stat`)?.textContent ?? ''), [box], { what: 'a frame', timeout: 90000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-vga-nosig`).hidden, box), true);
  // (the picture: more than one colour on its canvas)
  const colours = await page.eval((b) => { const c = document.querySelector(`${b} canvas`), d = c.getContext('2d').getImageData(0, 0, 640, 480).data, s = new Set(); for (let k = 0; k < d.length; k += 4 * 97) s.add(`${d[k]},${d[k + 1]},${d[k + 2]}`); return s.size; }, box);
  assert.ok(colours > 1, `${colours} colours`);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((b) => document.querySelector(`${b} h4`)?.textContent === 'Monitor VGA (640×480)', [box], { what: 'Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
