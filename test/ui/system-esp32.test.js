// UI (#5495): a System's ESP32 node in the local server's page (cross-origin isolated, #5648): on JSPI where the browser
// has it (#5658, Silinx's MicroPython build), else in a Worker through Atomics; the page's ?esp32=worker forces the latter. In a System project's System editor: the ESP32 tool places an ESP32 DevKitC (in MicroPython, its UART2), its
// properties (its program a .py of its folder; + SPI and + I²C, its board's buses), linked to a terminal, saved as the format has it; Try
// it runs its .py on MicroPython's WebAssembly port (the console says which back end): the program's bytes in the terminal, its
// console a terminal of its own, a line typed to the terminal echoed back in upper case; no warnings. Portuguese; both
// interfaces. Emulate: the ESP32 DevKitC drawn (#5495), each of its pins' level. #5658: the same System on both back ends, the same run (each wire's bytes at the same times, the consoles); a
// program with a Timer, a PWM, an SPI read and an I²C write no one acknowledges the same on both (#5495). The uart-fpga-esp32
// example: its hello echoed by the FPGA into the ESP32's console; + SPI gives its node SPI1.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { newSystem } from '../../core/system-doc.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { systemFitted, benchSaved } from './system-helpers.js';

// (Silinx's MicroPython build for the JSPI back end, #5658: downloaded once into the tests' shared folder)
process.env.SILINX_MICROPYTHON_JSPI_CACHE ??= path.join(os.tmpdir(), 'silinx-micropython-jspi');

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .system-editor';
// (its System document migrated onto its bench when it opens, #6477: the System as the bench saves it; the other projects
// made from that bench)
const DOC = 'esp.sys.json', FILE = 'bench/bench.circ.json';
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
const ifaceRow = (page, id) => page.eval((ed, id) => { const r = document.querySelector(`${ed} .sys-iface[data-id="${id}"] .sys-iface-row`).getBoundingClientRect(); return { x: r.x + r.width / 3, y: r.y + r.height / 2 }; }, ED, id);
const setField = (page, sel, value) => page.eval((ed, sel, value) => {
  const el = document.querySelector(`${ed} .asm-side ${sel}`);
  el.value = value; el.dispatchEvent(new Event('change', { bubbles: true }));
}, ED, sel, value);
const term = (page, id) => page.eval((ed, id) => document.querySelector(`${ed} .sys-term-out[data-term="${id}"]`)?.textContent ?? null, ED, id);

uiTest('#5495 #5658 the ESP32 in the System editor: placed, its .py, linked to a terminal; Try it runs it on JSPI, its console a terminal; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EspSys', template: 'uart-fpga', files: { [DOC]: JSON.stringify(newSystem('esp'), null, 2), 'mcu/main.py': PY, 'mcu/old.hex': ':00000001FF\n' } });
  const pj = await env.server.api('GET', '/api/projects/EspSys');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/EspSys', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('EspSys');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System\'s row' });
  await page.click('#hier .row .badge', { text: 'System' });
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  assert.deepEqual(await page.eval((ed) => { const b = document.querySelector(`${ed} .sys-add-esp32`); return [b.textContent.trim(), b.title]; }, ED),
    ['ESP32', 'Click the canvas to add an ESP32 DevKitC: MicroPython, behavioural, its program a .py']);
  const canvas = await page.eval((ed) => { const r = document.querySelector(`${ed} .sys-canvas`).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, ED);
  await page.click(`${ED} .sys-add-esp32`);
  await page.click({ x: canvas.x + canvas.w * 0.25, y: canvas.y + canvas.h * 0.3 });
  await page.click(`${ED} .sys-tool`, { text: 'Terminal' });
  await page.click({ x: canvas.x + canvas.w * 0.7, y: canvas.y + canvas.h * 0.6 });
  await page.waitFor((ed) => document.querySelector(`${ed} .doc-status`)?.textContent === '3 nodes · 0 links', [ED], { what: 'two nodes' });   // (and its bench's own, #6477)
  // its properties: the board, its program (its folder's .py only), its board's SPI and I²C buses (#5495)
  await page.click(`${ED} .sys-node[data-id="mcu"] .sys-head`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-selection h3`)?.textContent === 'Microcontroller mcu', [ED], { what: 'its properties' });
  const side = await page.eval((ed) => {
    const s = document.querySelector(`${ed} .asm-side`), fw = s.querySelector('.sys-firmware'), f = fw.closest('.asm-field');
    return { board: s.querySelector('.sys-board').value, program: [...fw.options].map((o) => o.value), hint: f.querySelector('.asm-fhint').textContent,
      adds: [...s.querySelectorAll('.asm-small')].filter((b) => b.textContent.trim().startsWith('+')).map((b) => [b.textContent.trim(), b.title]) };
  }, ED);
  assert.deepEqual(side, { board: 'esp32-devkitc', program: ['', 'mcu/main.py'], hint: 'a .py of the project, run by MicroPython', adds: [['+ GPIO', 'Add GPIO wires: the board\'s pins and their direction'],
    ['+ SPI', 'Add one of the board\'s SPI buses, the master: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) or SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)'],
    ['+ I²C', 'Add one of the board\'s I²C buses, the master: I2C0 (SCL GPIO18, SDA GPIO19) or I2C1 (GPIO25, GPIO26)']] });
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-add-esp32`)?.title.startsWith('Clique') && document.querySelector(`${ed} .asm-side .sys-firmware`), [ED], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} .sys-add-esp32`).title, document.querySelector(`${ed} .asm-side .sys-firmware`).closest('.asm-field').querySelector('.asm-fhint').textContent,
    document.querySelector(`${ed} .asm-side .sys-add-spi`).title, document.querySelector(`${ed} .asm-side .sys-add-i2c`).title], ED),
  ['Clique na tela para acrescentar uma ESP32 DevKitC: MicroPython, comportamental, o seu programa um .py', 'um .py do projeto, corrido pelo MicroPython',
    'Acrescentar um dos barramentos SPI da placa, o mestre: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) ou SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)',
    'Acrescentar um dos barramentos I²C da placa, o mestre: I2C0 (SCL GPIO18, SDA GPIO19) ou I2C1 (GPIO25, GPIO26)']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await setField(page, '.sys-firmware', 'mcu/main.py');
  await page.click(`${ED} .sys-tool`, { text: 'Link' });
  await page.click(await ifaceRow(page, 'mcu.UART2'));
  await page.click(await ifaceRow(page, 'term.serial'));
  await page.waitFor((ed) => document.querySelector(`${ed} .doc-status`)?.textContent === '3 nodes · 1 link', [ED], { what: 'the link' });
  const m = await untilSaved((x) => x.links.length === 1 && x.nodes[0]?.firmware, 'the node and its link');
  assert.deepEqual(m.nodes[0], { id: 'mcu', kind: 'mcu', board: 'esp32-devkitc', firmware: 'mcu/main.py', lang: 'micropython',
    interfaces: [{ name: 'UART2', kind: 'uart', baud: 9600, frame: '8N1' }], x: m.nodes[0].x, y: m.nodes[0].y });
  assert.deepEqual(m.links, [{ id: 'serial', kind: 'uart', a: 'mcu.UART2', b: 'term.serial' }]);
  // Try it: the program's > on the terminal, its print on its console; a line typed, echoed
  await page.click(`${ED} .sys-sim-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-term-out[data-term="term"]`)?.textContent === '>' && !window.Silinx.active.systemEditor.sim.state()?.running, [ED], { what: 'its prompt', timeout: 120000 });
  assert.equal(await term(page, 'mcu.repl'), 'ready\n');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .sys-term-cap`)].map((c) => c.textContent), ED), ['mcu · MicroPython REPL (USB)', 'term · 9600 8N1']);
  await page.click(`${ED} .sys-term:has([data-term="term"]) .sys-term-in`);
  await page.type('hi');
  await page.key('Enter');
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-term-out[data-term="term"]`)?.textContent === '>HI\n', [ED], { what: 'the echo', timeout: 120000 });
  await page.waitFor(() => !window.Silinx.active.systemEditor.sim.state()?.running, [], { what: 'the run ended', timeout: 120000 });
  const s = await page.eval(() => window.Silinx.active.systemEditor.sim.state());
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, t.from, t.to])], [[], [], [['serial_mcu', 'mcu.GPIO17', 'term.rx'], ['serial_term', 'term.tx', 'mcu.GPIO16']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.ok(lines.includes('Simulate System: ESP32 mcu: MicroPython on this thread (JSPI).'), lines.join('\n'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// a program whose run depends on nothing typed: its bytes and its prints at its lines' and sleeps' times
const TICKS = ['from machine import UART, Pin', 'import time', 'u = UART(2, 9600)', 'led = Pin(2, Pin.OUT)', 'for i in range(4):',
  '    led.value(i % 2)', '    u.write(str(i))', '    print("tick", i)', '    time.sleep_ms(3)', 'print("done")', ''].join('\n');

// Try it to its end on the back end the page's address chooses: what the run said (each wire's bytes with their times, the
// terminals) and the console's line of its back end
async function runOn(page, backend) {
  await page.eval((b) => history.replaceState(null, '', `${location.pathname}${b ? `?esp32=${b}` : ''}${location.hash}`), backend);
  const before = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  if (await page.eval((ed) => !!document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-restart`), ED)) await page.click(`${ED} .sys-restart`);
  else await page.click(`${ED} .sys-sim-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor(() => { const s = window.Silinx.active.systemEditor.sim.state(); return s && !s.running && s.terminals['mcu.repl']?.endsWith('done\n'); }, [], { what: `the run on ${backend ?? 'JSPI'}`, timeout: 120000 });
  const s = await page.eval(() => window.Silinx.active.systemEditor.sim.state());
  const said = await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent.trim()).filter((l) => l.includes('ESP32')), before);
  return { run: { traffic: s.traffic.map((t) => ({ wire: t.wire, bytes: t.bytes })), terminals: s.terminals, warnings: s.warnings, errors: s.errors }, said };
}

uiTest('#5658 the same ESP32 on JSPI and in a Worker through Atomics: the same run, each wire\'s bytes at the same times; the console says which', E, async (page) => {
  const sys = await readWs(env, 'EspSys', FILE);
  await makeProject(env, { name: 'EspTwo', template: 'uart-fpga', files: { [FILE]: sys, 'mcu/main.py': TICKS } });
  const pj = await env.server.api('GET', '/api/projects/EspTwo');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/EspTwo', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('EspTwo');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System\'s row' });
  await page.click('#hier .row .badge', { text: 'System' });
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  const jspi = await runOn(page, null);
  const worker = await runOn(page, 'worker');
  assert.deepEqual(jspi.said, ['Simulate System: ESP32 mcu: MicroPython on this thread (JSPI).']);
  assert.deepEqual(worker.said, ['Simulate System: ESP32 mcu: MicroPython in a Worker (Atomics).']);
  assert.equal(jspi.run.terminals.term, '0123');
  assert.equal(jspi.run.terminals['mcu.repl'], 'tick 0\ntick 1\ntick 2\ntick 3\ndone\n');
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
  const sys = await readWs(env, 'EspSys', FILE);
  await makeProject(env, { name: 'EspBus', template: 'uart-fpga', files: { [FILE]: sys, 'mcu/main.py': MACHINE } });
  const pj = await env.server.api('GET', '/api/projects/EspBus');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/EspBus', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('EspBus');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System\'s row' });
  await page.click('#hier .row .badge', { text: 'System' });
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  const jspi = await runOn(page, null);
  const worker = await runOn(page, 'worker');
  assert.deepEqual([jspi.said, worker.said], [['Simulate System: ESP32 mcu: MicroPython on this thread (JSPI).'], ['Simulate System: ESP32 mcu: MicroPython in a Worker (Atomics).']]);
  // (the SPI read from its 7th line, 160 µs; the I²C START, address and STOP, 110 µs; the Timer's each ms, its callback's line 1 µs)
  assert.equal(jspi.run.terminals['mcu.repl'], "spi b'\\xff\\xff' 167\ni2c [Errno 19] ENODEV 282\ntimer [1005, 2005, 3005]\ndone\n");
  assert.deepEqual([jspi.run.warnings, jspi.run.errors], [[], []]);
  assert.deepEqual(worker.run, jspi.run);
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// a program that asks input() (#5884: it stalled 30 s) and reads an output back (#5881: it read 0), on JSPI and in a Worker
const ASK = ['from machine import Pin', 'led = Pin(2, Pin.OUT)', 'name = input("name? ")', 'led.value(not led.value())', 'print("hi", name, led.value())', 'print("done")', ''].join('\n');
uiTest('#5881 #5884 regression: Try it, an ESP32 asking input(): a line typed into its console read by it, its LED read back; on JSPI and in a Worker', E, async (page) => {
  // (a System of its own: the ESP32 alone, its console its REPL's)
  const sys = JSON.stringify({ format: 'silinx-system', version: 2, name: 'esp', nodes: [{ id: 'mcu', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: 'mcu/main.py', interfaces: [], x: 0, y: 0 }], links: [] }, null, 2);
  await makeProject(env, { name: 'EspAsk', template: 'uart-fpga', files: { [FILE]: sys, 'mcu/main.py': ASK } });
  const pj = await env.server.api('GET', '/api/projects/EspAsk');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/EspAsk', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('EspAsk');
  await page.eval((f) => import('/js/system-open.js').then((m) => m.openSystem(f)), FILE);
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  for (const backend of [null, 'worker']) {
    await page.eval((b) => history.replaceState(null, '', `${location.pathname}${b ? `?esp32=${b}` : ''}${location.hash}`), backend);
    if (await page.eval((ed) => !!document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-restart`), ED)) await page.click(`${ED} .sys-restart`);
    else await page.click(`${ED} .sys-sim-btn`);
    await page.waitFor((ed) => document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-run-for`), [ED], { what: 'the simulation view' });
    await page.click(`${ED} .sys-run-for`);
    await page.waitFor(() => { const s = window.Silinx.active.systemEditor.sim.state(); return s && !s.running && s.terminals['mcu.repl'] === 'name? '; }, [], { what: `its question on ${backend ?? 'JSPI'}`, timeout: 120000 });
    await page.click(`${ED} .sys-term:has([data-term="mcu.repl"]) .sys-term-in`);
    await page.type('pedro');
    await page.key('Enter');
    await page.waitFor((ed) => document.querySelector(`${ed} .sys-term-out[data-term="mcu.repl"]`)?.textContent === 'name? pedro\nhi pedro 1\ndone\n', [ED], { what: `the answer on ${backend ?? 'JSPI'}`, timeout: 120000 });
    await page.waitFor(() => !window.Silinx.active.systemEditor.sim.state()?.running, [], { what: 'the run ended', timeout: 60000 });
    const s = await page.eval(() => window.Silinx.active.systemEditor.sim.state());
    assert.deepEqual([s.warnings, s.errors], [[], []], backend ?? 'JSPI');
  }
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#5495 the uart-fpga-esp32 example: Try it, its hello echoed by the FPGA into the ESP32\'s console; + SPI gives its node SPI1', E, async (page) => {
  await makeProject(env, { name: 'UartEsp', template: 'uart-fpga-esp32' });
  await page.openProject('UartEsp');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System\'s row' });
  await page.click('#hier .row .badge', { text: 'System' });
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  await page.click(`${ED} .sys-sim-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-term-out[data-term="esp.repl"]`)?.textContent === 'Hello from ESP32!\r\n' && !window.Silinx.active.systemEditor.sim.state()?.running, [ED], { what: 'the echo', timeout: 240000 });
  const s = await page.eval(() => window.Silinx.active.systemEditor.sim.state());
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, String.fromCharCode(...t.bytes.map((b) => b.byte))])], [[], [], [['serial_esp', 'Hello from ESP32!\r\n'], ['serial_fpga', 'Hello from ESP32!\r\n']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // + SPI: the board's first SPI bus, its master's pins said
  await page.click(`${ED} .sys-node[data-id="esp"] .sys-head`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-selection h3`)?.textContent === 'Microcontroller esp', [ED], { what: 'its properties' });
  await page.click(`${ED} .asm-side .sys-add-spi`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-iface[data-id="esp.SPI1"]`), [ED], { what: 'its SPI1' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#5495 Emulate: the ESP32 DevKitC drawn, its headers\' pins each its level (its program\'s GPIO2 high, its UART\'s TX idle high), its power LED; Portuguese', E, async (page) => {
  const EMU = '.doc:not([hidden]) .sys-emu';
  const sys = await readWs(env, 'EspSys', FILE);
  await makeProject(env, { name: 'EspEmu', template: 'uart-fpga', files: { [FILE]: sys, 'mcu/main.py': ['from machine import Pin, UART', 'import time', 'u = UART(2, 9600)', 'Pin(2, Pin.OUT).value(1)', 'Pin(4, Pin.OUT).value(0)', 'while True:', '    time.sleep_ms(1)', '    u.any()', ''].join('\n') } });
  const pj = await env.server.api('GET', '/api/projects/EspEmu');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/EspEmu', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('EspEmu');
  await page.eval((f) => import('/js/system-open.js').then((m) => m.openSystem(f)), FILE);
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  await page.click(`${ED} .sys-emu-btn`);
  await page.waitFor((e) => document.querySelector(`${e} [data-node=mcu] .emu-pcb`) && document.querySelector(`${e} .sys-term-in`), [EMU], { what: 'the board', timeout: 60000 });
  assert.deepEqual(await page.eval((e) => { const b = document.querySelector(`${e} [data-node=mcu]`), r = b.querySelector('.emu-pcb').getBoundingClientRect(), svg = b.querySelector('.emu-pcb svg').innerHTML;
    return [b.querySelectorAll('.sys-pin').length, Math.round(r.width), Math.round(r.height), b.querySelector('.emu-board-note').textContent, !!b.querySelector('.sys-esp-power'),
      ['ESP32-WROOM-32', 'ESP32-DevKitC V4', 'EN', 'BOOT', '>VP<', '>TX<', '>CLK<'].filter((t) => !svg.includes(t.startsWith('>') ? t : `>${t}<`))]; }, EMU),
  [26, 514, 264, 'ESP32 DevKitC — mcu · ESP32-WROOM-32, MicroPython (behavioural)', true, []]);
  await page.waitFor((e) => ['GPIO2', 'GPIO17'].every((p) => document.querySelector(`${e} [data-node=mcu] .sys-pin[data-pin=${p}]`)?.classList.contains('high'))
    && document.querySelector(`${e} [data-node=mcu] .sys-pin[data-pin=GPIO4]`)?.classList.contains('low'), [EMU], { what: 'its pins\' levels', timeout: 60000 });
  const s = await page.eval(() => window.Silinx.active.emulator.state());
  assert.deepEqual([s.boards.mcu.pins.GPIO2, s.boards.mcu.pins.GPIO4, s.boards.mcu.pins.GPIO5, s.boards.mcu.led, s.warnings, s.errors], [1, 0, null, undefined, [], []]);
  // (a pin's dot under its header's pad: GPIO2 the 15th of J3, along the top edge)
  assert.deepEqual(await page.eval((e) => { const b = document.querySelector(`${e} [data-node=mcu] .emu-pcb`).getBoundingClientRect(), d = document.querySelector(`${e} [data-node=mcu] .sys-pin[data-pin=GPIO2]`).getBoundingClientRect();
    return [Math.round(d.x + d.width / 2 - b.x), Math.round(d.y + d.height / 2 - b.y)]; }, EMU), [41 + 14 * 24, 12]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((e) => /comportamental/.test(document.querySelector(`${e} [data-node=mcu] .emu-board-note`)?.textContent || ''), [EMU], { what: 'Portuguese' });
  assert.equal(await page.eval((e) => document.querySelector(`${e} [data-node=mcu] .emu-board-note`).textContent, EMU), 'ESP32 DevKitC — mcu · ESP32-WROOM-32, MicroPython (comportamental)');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// #6323: a program that tries to reach the page's JavaScript (the page's thread on JSPI, its Worker's): the js module
// gives it nothing, its bridge's constructor called refused, nothing set in the page
const REACH = ['import js, _silinx', 'def probe(name):', '    try:', '        getattr(js, name)', '        print(name, "reached")', '    except AttributeError:', '        print(name, "nothing")',
  'for n in ("globalThis", "document", "window", "self", "caches", "indexedDB", "fetch", "postMessage", "localStorage", "Silinx"):', '    probe(n)', 'print("done")',
  '_silinx.line.constructor("globalThis.silinxReached = 1")()', ''].join('\n');
uiTest('#6323 regression: an ESP32\'s program reaches none of the page\'s JavaScript (js, its bridge\'s constructor), on JSPI and in a Worker: refused, nothing set', E, async (page) => {
  const sys = JSON.stringify({ format: 'silinx-system', version: 2, name: 'esp', nodes: [{ id: 'mcu', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: 'mcu/main.py', interfaces: [], x: 0, y: 0 }], links: [] }, null, 2);
  await makeProject(env, { name: 'EspReach', template: 'uart-fpga', files: { [FILE]: sys, 'mcu/main.py': REACH } });
  const pj = await env.server.api('GET', '/api/projects/EspReach');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/EspReach', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('EspReach');
  await page.eval((f) => import('/js/system-open.js').then((m) => m.openSystem(f)), FILE);
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await systemFitted(page, ED);
  const refused = "an ESP32 node's program reaches no JavaScript but its node's (machine, time): js and jsffi give it nothing to call";
  const names = ['globalThis', 'document', 'window', 'self', 'caches', 'indexedDB', 'fetch', 'postMessage', 'localStorage', 'Silinx'];
  for (const backend of [null, 'worker']) {
    await page.eval((b) => history.replaceState(null, '', `${location.pathname}${b ? `?esp32=${b}` : ''}${location.hash}`), backend);
    const before = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
    if (await page.eval((ed) => !!document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-restart`), ED)) await page.click(`${ED} .sys-restart`);
    else await page.click(`${ED} .sys-sim-btn`);
    await page.waitFor((ed) => document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-run-for`), [ED], { what: 'the simulation view' });
    await page.click(`${ED} .sys-run-for`);
    await page.waitFor(() => { const s = window.Silinx.active.systemEditor.sim.state(); return s && !s.running && s.terminals['mcu.repl']?.includes('done\n'); }, [], { what: `the run on ${backend ?? 'JSPI'}`, timeout: 120000 });
    assert.ok((await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent.trim()), before))
      .includes(`Simulate System: ESP32 mcu: MicroPython ${backend ? 'in a Worker (Atomics)' : 'on this thread (JSPI)'}.`), backend ?? 'JSPI');
    const s = await page.eval(() => window.Silinx.active.systemEditor.sim.state());
    assert.equal(s.terminals['mcu.repl'], `${names.map((n) => `${n} nothing\n`).join('')}done\n${refused}\n`, backend ?? 'JSPI');
    assert.deepEqual([s.warnings, s.errors], [[], [`mcu: its program: ${refused}`]], backend ?? 'JSPI');
    assert.equal(await page.eval(() => typeof globalThis.silinxReached), 'undefined');
  }
  await page.eval(() => history.replaceState(null, '', `${location.pathname}${location.hash}`));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
