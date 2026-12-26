// UI (#5495): a System's ESP32 node in the local server's page (cross-origin isolated, #5648): on JSPI where the browser
// has it (#5658, Silinx's MicroPython build), else in a Worker through Atomics; the page's ?esp32=worker forces the latter. On a
// multi-device project's bench (the Circuit editor, #6590): an ESP32 DevKitC placed from the Parts panel's Boards (a node of the
// System, esp32, in MicroPython, its UART2) and a Terminal; its Properties (its program a .py of its folder; + SPI and
// + I²C, its board's buses), cabled to the terminal by the Cable tool, saved as the format has it; Simulate Bench runs its
// .py on MicroPython's WebAssembly port (the console says which back end): the program's bytes in the terminal, its
// console a terminal of its own, a line typed to the terminal echoed back in upper case; no warnings. Portuguese. Emulate
// Bench: the ESP32 DevKitC drawn (#5495), each of its pins' level. #5658: the same System on both back ends, the same run
// (each wire's bytes at the same times, the consoles); a program with a Timer, a PWM, an SPI read and an I²C write no one
// acknowledges the same on both (#5495). The uart-fpga-esp32 example: its hello echoed by the FPGA into the ESP32's
// console; + SPI in its Properties gives its node SPI1.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { newSystem } from '../../core/bench-doc.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { tryBenchItself, boardArtOf } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { benchSaved } from './system-helpers.js';
import { cableTool } from './bench-view.js';

// (Silinx's MicroPython build for the JSPI back end, #5658: downloaded once into the tests' shared folder)
process.env.SILINX_MICROPYTHON_JSPI_CACHE ??= path.join(os.tmpdir(), 'silinx-micropython-jspi');

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor', SIM = '.doc:not([hidden])';
// (its System document migrated onto its bench when it opens, #6477: the System as the bench saves it; the other projects
// made from that bench)
const DOC = 'esp.sys.json', FILE = 'bench.circ.json';
const PY = ['from machine import UART, Pin', 'import time', 'u = UART(2, 9600)', 'u.write(b">")', 'print("ready")',
  'while True:', '    if u.any():', '        u.write(u.read(1).upper())', '    time.sleep_ms(1)', ''].join('\n');

async function untilSaved(ok, what, timeout = 15000) {
  const t0 = Date.now();
  let m;
  for (;;) {
    try { m = await benchSaved(await readWs(env, 'EspSys', FILE)); if (ok(m)) return m; } catch { /* not yet */ }
    if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${FILE}: ${what} (last: ${JSON.stringify(m)})`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
// a multi-device project of the uart-fpga example's files and these (a System document migrated onto its bench when it opens)
async function systemProject(name, files) {
  await makeProject(env, { name, template: 'uart-fpga', files });
  oldSystemProject(env, name);   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
}
// the bench in the Circuit editor
async function openBench(page) {
  await page.eval((f) => window.SilinxApp.openFile(f), FILE);
  // (its bench holding no device yet: no System, its Cable tool once its devices are placed, format 6, #7925)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench in the Circuit editor' });
}
// the grid's point (x, y) on the screen
const at = (page, x, y) => page.eval((ed, gx, gy) => { const m = document.querySelector(`${ed} .circ-world`).getScreenCTM(); return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f }; }, ED, x, y);
// a part of the Parts panel's placed at (x, y), once its node's label is given (a node of the System)
async function place(page, type, x, y) {
  await page.eval((ed, t) => document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`).scrollIntoView({ block: 'center' }), ED, type);
  await page.click(`${ED} .circ-lib-part[data-part="${type}"]`);
  await page.click(await at(page, x, y));
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === t)?.label, [type], { what: `the ${type} placed` });
  await page.key('Escape');
  return page.eval((t) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === t), type);
}
// a pointer press on a part of the canvas (the Cable tool's click), its menu, a choice in it
const pressPart = (page, id) => page.click(`${ED} .circ-canvas [data-id="${id}"]`);   // (a real mouse click: its mousedown closed the menu, #7795, #7799)
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.click('body > .menu-popup .mi', { text: label });
// Simulate Bench: its simulation in a document of its own (syssim:bench.circ.json), its state
async function simulateBench(page) {
  await page.eval((f) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(f); }), FILE);
  await page.waitFor((d) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${d} .sys-run-for`), [SIM], { what: 'the simulation view' });
}
const simState = (page) => page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json')?.sim?.state() ?? null);
const term = (page, id) => page.eval((d, id) => document.querySelector(`${d} .sys-term-out[data-term="${id}"]`)?.textContent ?? null, SIM, id);

uiTest('#5495 #5658 the ESP32 on a System\'s bench: placed from the Parts panel, its .py in its Properties, cabled to a terminal; Simulate Bench runs it on JSPI, its console a terminal; Portuguese', E, async (page) => {
  await systemProject('EspSys', { [DOC]: JSON.stringify(newSystem('esp'), null, 2), 'esp32/main.py': PY });
  await page.setViewport(1440, 900);
  await page.openProject('EspSys');
  await openBench(page);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="esp32-devkitc"]`), [ED], { what: 'the Boards' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="esp32-devkitc"]`).title, ED), 'ESP32 DevKitC: click it, then the drawing (Esc: done)');
  // placed: each a node of the System (an ESP32 DevKitC in MicroPython, its UART2; a terminal)
  const esp = await place(page, 'esp32-devkitc', 0, 0);
  const tm = await place(page, 'terminal', 0, 12);
  assert.deepEqual([esp.label, tm.label], ['esp32', 'term']);
  // its Properties: its program, its language, its board's SPI and I²C buses (#5495)
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), esp.id);
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Device esp32'), [ED], { what: 'its properties' });
  // (its program's fields; its id and USB fields: circuit-node-rename, circuit-node-psclocks-usb's tests)
  const props = () => page.eval((ed) => {
    const s = document.querySelector(`${ed} .circ-selection`);
    return { fields: [...s.querySelectorAll('.circ-node-in[data-prop=firmware], .circ-node-in[data-prop=lang], .circ-node-in[data-prop=runtime]')].map((i) => [i.closest('.asm-field').querySelector('span').textContent, i.dataset.prop, i.tagName === 'SELECT' ? [...i.options].map((o) => o.textContent) : i.value]),
      ifaces: [...s.querySelectorAll('.circ-iface')].map((t) => t.textContent), adds: [...s.querySelectorAll('.circ-add-iface')].map((b) => [b.textContent.trim(), b.title]) };
  }, ED);
  assert.deepEqual(await props(), { fields: [['Firmware', 'firmware', ''], ['Base language', 'lang', ['(default)', 'MicroPython']]], ifaces: ['UART UART2', 'MQTT mqtt'],
    adds: [['+ GPIO', 'Add GPIO wires: the board\'s pins and their direction'],
      ['+ SPI', 'Add one of the board\'s SPI buses, the master: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) or SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)'],
      ['+ I²C', 'Add one of the board\'s I²C buses, the master: I2C0 (SCL GPIO18, SDA GPIO19) or I2C1 (GPIO25, GPIO26)']] });
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Dispositivo esp32'), [ED], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} .circ-lib-part[data-part="esp32-devkitc"]`).title, ...[...document.querySelectorAll(`${ed} .circ-selection .circ-node-in[data-prop=firmware], ${ed} .circ-selection .circ-node-in[data-prop=lang], ${ed} .circ-selection .circ-node-in[data-prop=runtime]`)].map((i) => i.closest('.asm-field').querySelector('span').textContent),
      ...[...document.querySelectorAll(`${ed} .circ-selection .circ-add-iface`)].slice(1).map((b) => b.title)], ED),
    ['ESP32 DevKitC: clique nela e depois no desenho (Esc: terminar)', 'Firmware', 'Linguagem de base',
      'Acrescentar um dos barramentos SPI da placa, o mestre: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) ou SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)',
      'Acrescentar um dos barramentos I²C da placa, o mestre: I2C0 (SCL GPIO18, SDA GPIO19) ou I2C1 (GPIO25, GPIO26)']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.eval((ed) => { const el = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`); el.value = 'esp32/main.py'; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await untilSaved((x) => x.nodes.find((n) => n.id === 'esp32')?.firmware, 'its program');
  // the Cable tool: its UART2 to the terminal's serial (once its devices are read as its System, format 6, #7925)
  await cableTool(page, ED);   // (in the component view, #8552)
  await pressPart(page, esp.id);
  assert.deepEqual(await menu(page), [['UART2 (UART)', false], ['mqtt (MQTT)', false]]);
  await choose(page, 'UART2 (UART)');
  await pressPart(page, tm.id);
  assert.deepEqual(await menu(page), [['serial (UART)', false]]);
  await choose(page, 'serial (UART)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 1, [], { what: 'the cable' });
  await page.eval(() => window.SilinxApp.saveAll());
  const m = await untilSaved((x) => x.links.length === 1, 'the node and its cable');
  const node = m.nodes.find((n) => n.id === 'esp32');
  assert.deepEqual(node, { id: 'esp32', kind: 'mcu', board: 'esp32-devkitc', firmware: 'esp32/main.py', lang: 'micropython',
    interfaces: [{ name: 'UART2', kind: 'uart', baud: 9600, frame: '8N1' }, { name: 'mqtt', kind: 'mqtt' }], x: node.x, y: node.y });
  assert.deepEqual(m.links, [{ id: 'c1', kind: 'uart', a: 'esp32.UART2', b: 'term.serial' }]);
  // Simulate Bench: the program's > on the terminal, its print on its console; a line typed, echoed
  await simulateBench(page);
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="term"]`)?.textContent === '>' && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [SIM], { what: 'its prompt', timeout: 120000 });
  assert.equal(await term(page, 'esp32.repl'), 'ready\n');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-term-cap`)].map((c) => c.textContent), SIM), ['esp32 · MicroPython REPL (USB)', 'term · 9600 8N1']);
  await page.click(`${SIM} .sys-term:has([data-term="term"]) .sys-term-in`);
  await page.type('hi');
  await page.key('Enter');
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="term"]`)?.textContent === '>HI\n', [SIM], { what: 'the echo', timeout: 120000 });
  await page.waitFor(() => !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [], { what: 'the run ended', timeout: 120000 });
  const s = await simState(page);
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, t.from, t.to])], [[], [], [['c1_esp32', 'esp32.GPIO17', 'term.rx'], ['c1_term', 'term.tx', 'esp32.GPIO16']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.ok(lines.includes('Simulate Bench: ESP32 esp32: MicroPython on this thread (JSPI).'), lines.join('\n'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// a program whose run depends on nothing typed: its bytes and its prints at its lines' and sleeps' times
const TICKS = ['from machine import UART, Pin', 'import time', 'u = UART(2, 9600)', 'led = Pin(2, Pin.OUT)', 'for i in range(4):',
  '    led.value(i % 2)', '    u.write(str(i))', '    print("tick", i)', '    time.sleep_ms(3)', 'print("done")', ''].join('\n');

// Simulate Bench to its end on the back end the page's address chooses (Restart once its document is open): what the run
// said (each wire's bytes with their times, the terminals) and the console's line of its back end; till its terminal `until.term`
// is `until.is`, ends with `until.end` or has `until.has`
async function runOn(page, backend, until = { term: 'esp32.repl', end: 'done\n' }) {
  await page.eval((b) => history.replaceState(null, '', `${location.pathname}${b ? `?esp32=${b}` : ''}${location.hash}`), backend);
  const before = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  if (await page.eval((d) => window.Silinx.active?.id === 'syssim:bench.circ.json' && !!document.querySelector(`${d} .sys-restart`), SIM)) await page.click(`${SIM} .sys-restart`);
  else await simulateBench(page);
  await page.waitFor((d) => document.querySelector(`${d} .sys-run-for`), [SIM], { what: 'the simulation view' });
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((u) => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json')?.sim?.state(), t = s?.terminals[u.term]; return s && !s.running && t != null && (u.is != null ? t === u.is : u.end != null ? t.endsWith(u.end) : t.includes(u.has)); }, [until], { what: `the run on ${backend ?? 'JSPI'}`, timeout: 120000 });
  const s = await simState(page);
  const said = await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent.trim()).filter((l) => l.includes('ESP32')), before);
  return { run: { traffic: s.traffic.map((t) => ({ wire: t.wire, bytes: t.bytes })), terminals: s.terminals, warnings: s.warnings, errors: s.errors }, said };
}
// a project of the first test's bench (its ESP32 esp32 cabled to a terminal) and this program
async function benchProject(page, name, program, files = {}) {
  await systemProject(name, { [FILE]: await readWs(env, 'EspSys', FILE), 'esp32/main.py': program, ...files });
  await page.openProject(name);
}

uiTest('#5658 the same ESP32 on JSPI and in a Worker through Atomics: the same run, each wire\'s bytes at the same times; the console says which', E, async (page) => {
  await benchProject(page, 'EspTwo', TICKS);
  const jspi = await runOn(page, null);
  const worker = await runOn(page, 'worker');
  assert.deepEqual(jspi.said, ['Simulate Bench: ESP32 esp32: MicroPython on this thread (JSPI).']);
  assert.deepEqual(worker.said, ['Simulate Bench: ESP32 esp32: MicroPython in a Worker (Atomics).']);
  assert.equal(jspi.run.terminals.term, '0123');
  assert.equal(jspi.run.terminals['esp32.repl'], 'tick 0\ntick 1\ntick 2\ntick 3\ndone\n');
  assert.deepEqual([jspi.run.warnings, jspi.run.errors], [[], []]);
  assert.deepEqual(worker.run, jspi.run);
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// a Timer, a PWM, an SPI read and an I²C write with nothing on their buses (MISO and SDA pulled up: 0xFF, no ACK): each bus
// step waited for, its result the node's (#5495)
const MACHINE = ['from machine import SPI, I2C, Timer, PWM, Pin', 'import time', 'n = []', 't = Timer(0, period=1, callback=lambda t: n.append(time.ticks_us()))',
  'p = PWM(Pin(4), freq=2000, duty_u16=30000)', 'spi = SPI(2, baudrate=100000)', 'print("spi", spi.read(2), time.ticks_us())', 'i2c = I2C(0, freq=100000)', 'try:',
  '    i2c.writeto(0x42, b"x")', 'except OSError as e:', '    print("i2c", e, time.ticks_us())', 'time.sleep_ms(3)', 't.deinit()', 'print("timer", n)', 'print("done")', ''].join('\n');

uiTest('#5495 #5658 an ESP32\'s Timer, PWM, SPI and I²C on JSPI and in a Worker: the same run (each bus step\'s end, its result; the Timer\'s times)', E, async (page) => {
  await benchProject(page, 'EspBus', MACHINE);
  const jspi = await runOn(page, null);
  const worker = await runOn(page, 'worker');
  assert.deepEqual([jspi.said, worker.said], [['Simulate Bench: ESP32 esp32: MicroPython on this thread (JSPI).'], ['Simulate Bench: ESP32 esp32: MicroPython in a Worker (Atomics).']]);
  // (the SPI read from its 7th line, 160 µs; the I²C START, address and STOP, 110 µs; the Timer's each ms, its callback's line 1 µs)
  assert.equal(jspi.run.terminals['esp32.repl'], "spi b'\\xff\\xff' 167\ni2c [Errno 19] ENODEV 282\ntimer [1005, 2005, 3005]\ndone\n");
  assert.deepEqual([jspi.run.warnings, jspi.run.errors], [[], []]);
  assert.deepEqual(worker.run, jspi.run);
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// #10772: a module of the device's folder, its lines a time each on both back ends: imported (its three lines), its `while` loop
// waiting (a line a check) while a Timer's callback, due at 1007 µs, runs; the loop ends at 2006 µs, the print 2 µs later
uiTest('#10772 an ESP32\'s own module on JSPI and in a Worker: its lines\' time, its wait, a Timer\'s callback meanwhile: the same run', E, async (page) => {
  await benchProject(page, 'EspMod', ['from machine import Timer', 'import time, w', 't = time.ticks_us()', 'k = Timer(0, mode=Timer.ONE_SHOT, period=1, callback=lambda x: w.done.append(time.ticks_us()))',
    'w.wait(t + 2000)', 'print("wait", t, w.done, time.ticks_us())', 'print("done")', ''].join('\n'),
  { 'esp32/w.py': ['import time', 'done = []', 'def wait(t):', '    while time.ticks_us() < t:', '        pass', ''].join('\n') });
  const jspi = await runOn(page, null);
  const worker = await runOn(page, 'worker');
  assert.deepEqual([jspi.said, worker.said], [['Simulate Bench: ESP32 esp32: MicroPython on this thread (JSPI).'], ['Simulate Bench: ESP32 esp32: MicroPython in a Worker (Atomics).']]);
  assert.equal(jspi.run.terminals['esp32.repl'], 'wait 6 [1008] 2008\ndone\n');
  assert.deepEqual([jspi.run.warnings, jspi.run.errors], [[], []]);
  assert.deepEqual(worker.run, jspi.run);
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (a System of its own: the ESP32 mcu alone, its console its REPL's; a System document migrated onto its bench)
const alone = () => JSON.stringify({ format: 'silinx-system', version: 2, name: 'esp', nodes: [{ id: 'mcu', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: 'mcu/main.py', interfaces: [], x: 0, y: 0 }], links: [] }, null, 2);

// a program that asks input() (#5884: it stalled 30 s) and reads an output back (#5881: it read 0), on JSPI and in a Worker
const ASK = ['from machine import Pin', 'led = Pin(2, Pin.OUT)', 'name = input("name? ")', 'led.value(not led.value())', 'print("hi", name, led.value())', 'print("done")', ''].join('\n');
uiTest('#5881 #5884 regression: Simulate Bench, an ESP32 asking input(): a line typed into its console read by it, its LED read back; on JSPI and in a Worker', E, async (page) => {
  await systemProject('EspAsk', { [DOC]: alone(), 'mcu/main.py': ASK });
  await page.openProject('EspAsk');
  for (const backend of [null, 'worker']) {
    await runOn(page, backend, { term: 'mcu.repl', is: 'name? ' });
    await page.click(`${SIM} .sys-term:has([data-term="mcu.repl"]) .sys-term-in`);
    await page.type('pedro');
    await page.key('Enter');
    await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="mcu.repl"]`)?.textContent === 'name? pedro\nhi pedro 1\ndone\n', [SIM], { what: `the answer on ${backend ?? 'JSPI'}`, timeout: 120000 });
    await page.waitFor(() => !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [], { what: 'the run ended', timeout: 60000 });
    const s = await simState(page);
    assert.deepEqual([s.warnings, s.errors], [[], []], backend ?? 'JSPI');
  }
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#5495 the uart-fpga-esp32 example: Simulate Bench, its hello echoed by the FPGA into the ESP32\'s console; + SPI in its Properties gives its node SPI1', E, async (page) => {
  await makeProject(env, { name: 'UartEsp', template: 'uart-fpga-esp32' });
  await page.setViewport(1440, 900);
  await page.openProject('UartEsp');
  await simulateBench(page);
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="esp.repl"]`)?.textContent === 'Hello from ESP32!\r\n' && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [SIM], { what: 'the echo', timeout: 240000 });
  const s = await simState(page);
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, String.fromCharCode(...t.bytes.map((b) => b.byte))])], [[], [], [['serial_esp', 'Hello from ESP32!\r\n'], ['serial_fpga', 'Hello from ESP32!\r\n']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // + SPI in its part's Properties: the board's first SPI bus, its master's pins said
  await openBench(page);
  const id = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'esp').id);
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Device esp'), [ED], { what: 'its properties' });
  await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-add-spi`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-selection .circ-add-spi`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-iface[data-iface="SPI1"]`), [ED], { what: 'its SPI1' });
  assert.deepEqual(await page.eval((i) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i).interfaces.map((f) => `${f.name} ${f.kind}`), id), ['UART2 uart', 'SPI1 spi']);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (on the bench's drawing since #8503: the board's art, its headers' pins the circuit's, each at its level, #8514; the old
// view's board note "ESP32 DevKitC — esp32 · ESP32-WROOM-32, MicroPython (behavioural)" none there, the console says how
// its program runs)
uiTest('#5495 #8514 Try it: bench: the ESP32 DevKitC drawn, its headers\' pins each its level (its program\'s GPIO2 high, its UART\'s TX idle high), its power LED; Portuguese', E, async (page) => {
  await benchProject(page, 'EspEmu', ['from machine import Pin, UART', 'import time', 'u = UART(2, 9600)', 'Pin(2, Pin.OUT).value(1)', 'Pin(4, Pin.OUT).value(0)', 'while True:', '    time.sleep_ms(1)', '    u.any()', ''].join('\n'));
  await tryBenchItself(page);
  const id = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => (p.label || p.id) === 'esp32').id);
  const art = await boardArtOf(page, 'esp32');
  const part = `.doc:not([hidden]) .circ-canvas [data-id="${id}"]`;
  assert.deepEqual(await page.eval((a, s) => { const svg = document.querySelector(a).innerHTML;
    return [document.querySelectorAll(`${s} circle.circ-pin`).length, [...document.querySelectorAll(`${a} .circ-bd-led`)].map((e) => e.getAttribute('class')),
      ['ESP32-WROOM-32', 'ESP32-DevKitC V4', 'EN', 'BOOT', '>VP<', '>TX<', '>CMD<'].filter((t) => !svg.includes(t.startsWith('>') ? t : `>${t}<`))]; }, art, part),
  [38, ['circ-bd-led circ-bd-on'], []]);   // (its 38 header pins; its power LED lit, no LED of its own)
  // (a header pin's level, by its name in its tip: "<id> pin n (GPIO2)…")
  const levels = () => page.eval((s) => ['GPIO2', 'GPIO17', 'GPIO4', 'GPIO5'].map((n) => { const c = [...document.querySelectorAll(`${s} circle.circ-pin`)].find((e) => e.querySelector('title')?.textContent.includes(`(${n})`)); return ['lv1', 'lv0', 'lvz', 'lvx'].find((k) => c.classList.contains(k)) ?? null; }), part);
  for (let k = 0; k < 100 && JSON.stringify(await levels()) !== '["lv1","lv1","lv0",null]'; k++) await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await levels(), ['lv1', 'lv1', 'lv0', null]);   // (GPIO2 high, GPIO17 its UART's TX idle high, GPIO4 low, GPIO5 none)
  const b = await page.eval((i) => window.Silinx.active.circuitEditor.sim().boards()[i], id);
  assert.deepEqual([b.pins.GPIO2, b.pins.GPIO4, b.pins.GPIO5, b.led], [1, 0, null, undefined]);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^Try it/.test(t))),
    ['Try it: bench: compiling…', 'Try it: bench: esp32, term ready, 1 board(s).', 'Try it: bench: ESP32 esp32: MicroPython on this thread (JSPI).']);
  // in Portuguese: its Try it panel's terminals
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => /TERMINAIS/.test(document.querySelector('.doc:not([hidden]) .circ-simbar .try-body')?.innerText || ''), [], { what: 'Portuguese' });
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) .circ-simbar .try-body').innerText), /esp32 · MicroPython REPL \(USB\)\nPlaca Real…\nterm · 9600 8N1\nPlaca Real…/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// #6323: a program that tries to reach the page's JavaScript (the page's thread on JSPI, its Worker's): the js module
// gives it nothing, its bridge's constructor called refused, nothing set in the page
const REACH = ['import js, _silinx', 'def probe(name):', '    try:', '        getattr(js, name)', '        print(name, "reached")', '    except AttributeError:', '        print(name, "nothing")',
  'for n in ("globalThis", "document", "window", "self", "caches", "indexedDB", "fetch", "postMessage", "localStorage", "Silinx"):', '    probe(n)', 'print("done")',
  '_silinx.line.constructor("globalThis.silinxReached = 1")()', ''].join('\n');
uiTest('#6323 regression: an ESP32\'s program reaches none of the page\'s JavaScript (js, its bridge\'s constructor), on JSPI and in a Worker: refused, nothing set', E, async (page) => {
  await systemProject('EspReach', { [DOC]: alone(), 'mcu/main.py': REACH });
  await page.openProject('EspReach');
  const refused = "a MicroPython device's program reaches no JavaScript but its device's (machine, microbit, time): js and jsffi give it nothing to call";
  const names = ['globalThis', 'document', 'window', 'self', 'caches', 'indexedDB', 'fetch', 'postMessage', 'localStorage', 'Silinx'];
  for (const backend of [null, 'worker']) {
    const { said, run } = await runOn(page, backend, { term: 'mcu.repl', has: 'done\n' });
    assert.ok(said.includes(`Simulate Bench: ESP32 mcu: MicroPython ${backend ? 'in a Worker (Atomics)' : 'on this thread (JSPI)'}.`), backend ?? 'JSPI');
    assert.equal(run.terminals['mcu.repl'], `${names.map((n) => `${n} nothing\n`).join('')}done\n${refused}\n`, backend ?? 'JSPI');
    assert.deepEqual([run.warnings, run.errors], [[], [`mcu: its program: ${refused}`]], backend ?? 'JSPI');
    assert.equal(await page.eval(() => typeof globalThis.silinxReached), 'undefined');
  }
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
