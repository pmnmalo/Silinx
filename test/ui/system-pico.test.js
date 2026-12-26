// UI (#5494): a System's RP2040 node. On a multi-device project's bench (the Circuit editor, #6590): a Raspberry Pi Pico placed
// from the Parts panel's Boards (a node of the System, pico, in MicroPython, its UART0 and UART1; + SPI and + I²C its buses, #9095) and a
// Terminal; its Properties (its program a .py of its folder), cabled to the terminal by the Cable tool, saved as the format
// has it; Simulate Bench runs its .py on MicroPython's firmware (rp2040js): the program's bytes in the terminal, its REPL's
// console a terminal of its own, a line typed to the terminal echoed back in upper case; no warnings. Its Python firmware
// CircuitPython (#5697): chosen in its Properties, saved; Simulate Bench runs its program as code.py with its folder's lib/
// on CircuitPython's firmware, its console CircuitPython's. the whole bench's Try it draws a Pico and a Pico W (#5909). Portuguese.
// The firmware's files from the tests' shared folder (SILINX_RP2040_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { newSystem } from '../../core/bench-doc.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { tryBenchItself } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { benchSaved } from './system-helpers.js';
import { cableTool } from './bench-view.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor', SIM = '.doc:not([hidden])';
// (a System document migrated onto its bench when it opens, #6477: the System as the bench saves it)
const DOC = 'pico.sys.json', FILE = 'bench.circ.json';
const PY = ['from machine import UART, Pin', 'import time', 'u = UART(0, 9600, tx=Pin(0), rx=Pin(1))', 'u.write(b">")', 'print("ready")',
  'while True:', '    if u.any():', '        u.write(u.read(1).upper())', '    time.sleep_ms(1)', ''].join('\n');

async function untilSavedIn(project, ok, what, timeout = 15000) {
  const t0 = Date.now();
  let m;
  for (;;) {
    try { m = await benchSaved(await readWs(env, project, FILE)); if (ok(m)) return m; } catch { /* not yet */ }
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
// the part labelled `node` selected: its Properties
async function select(page, node) {
  const id = await page.eval((n) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === n).id, node);
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
  await page.waitFor((ed, n) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === `Device ${n}`), [ED, node], { what: `${node}'s properties` });
  return id;
}
const setProp = (page, prop, value) => page.eval((ed, k, v) => { const el = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=${k}]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED, prop, value);
// its node's program fields (its id and USB fields: test/ui/circuit-node-rename.test.js, circuit-node-psclocks-usb.test.js):
// [label, setting, choices (a select's) or value]
const nodeProps = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-node-in[data-prop=firmware], ${ed} .circ-selection .circ-node-in[data-prop=lang], ${ed} .circ-selection .circ-node-in[data-prop=runtime]`)].map((i) => [i.closest('.asm-field').querySelector('span').textContent, i.dataset.prop,
  i.tagName === 'SELECT' ? [i.value, [...i.options].map((o) => o.textContent)] : i.value]), ED);
// a pointer press on a part of the canvas (the Cable tool's click), its menu, a choice in it
const pressPart = (page, id) => page.click(`${ED} .circ-canvas [data-id="${id}"]`);   // (a real mouse click: its mousedown closed the menu, #7795)
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.click('body > .menu-popup .mi', { text: label });
// Simulate Bench: its simulation in a document of its own (syssim:bench.circ.json), its state
async function simulateBench(page) {
  await page.eval((f) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(f); }), FILE);
  await page.waitFor((d) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${d} .sys-run-for`), [SIM], { what: 'the simulation view' });
}
const simState = (page) => page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json')?.sim?.state() ?? null);
const term = (page, id) => page.eval((d, id) => document.querySelector(`${d} .sys-term-out[data-term="${id}"]`)?.textContent ?? null, SIM, id);

uiTest('#5494 the Pico on a System\'s bench: placed from the Parts panel, its .py in its Properties, cabled to a terminal; Simulate Bench runs it on MicroPython, its REPL a terminal; Portuguese', E, async (page) => {
  await systemProject('PicoSys', { [DOC]: JSON.stringify(newSystem('pico'), null, 2), 'pico/main.py': PY });
  await page.setViewport(1440, 900);
  await page.openProject('PicoSys');
  await openBench(page);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="pico"]`), [ED], { what: 'the Boards' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="pico"]`).title, ED), 'Raspberry Pi Pico: click it, then the drawing (Esc: done)');
  // placed: each a node of the System (a Pico in MicroPython, its UART0 and UART1; a terminal)
  const pico = await place(page, 'pico', 0, 0);
  const tm = await place(page, 'terminal', 0, 12);
  assert.deepEqual([pico.label, tm.label], ['pico', 'term']);
  // its Properties: its program, its language (MicroPython or C, #9231), its Python firmware; its UARTs, + GPIO, + SPI and + I²C (#9095: its buses)
  await select(page, 'pico');
  assert.deepEqual(await nodeProps(page), [['Firmware', 'firmware', ''], ['Base language', 'lang', ['', ['(default)', 'MicroPython', 'C']]], ['Python firmware', 'runtime', ['', ['(default)', 'MicroPython', 'CircuitPython']]]]);
  assert.deepEqual(await page.eval((ed) => [[...document.querySelectorAll(`${ed} .circ-selection .circ-iface`)].map((t) => t.textContent), [...document.querySelectorAll(`${ed} .circ-selection .circ-add-iface`)].map((b) => b.textContent.trim())], ED),
    [['UART UART0', 'UART UART1'], ['+ GPIO', '+ SPI', '+ I²C']]);
  assert.equal(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-add-iface`)].find((b) => b.textContent.trim() === '+ I²C').title, ED), 'Add one of the board\'s I²C buses, the master: I2C0 (SCL GP5, SDA GP4) or I2C1 (GP7, GP6)');
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Dispositivo pico'), [ED], { what: 'Portuguese' });
    // (its Parts panel's title too, #6673)
    assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="pico"]`).title, ED), 'Raspberry Pi Pico: clique nela e depois no desenho (Esc: terminar)');
    assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-node-in[data-prop=firmware], ${ed} .circ-selection .circ-node-in[data-prop=lang], ${ed} .circ-selection .circ-node-in[data-prop=runtime]`)].map((i) => i.closest('.asm-field').querySelector('span').textContent), ED),
      ['Firmware', 'Linguagem de base', 'Firmware Python']);
    // (its buses' titles, #9095)
    assert.equal(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-add-iface`)].at(-1).title, ED), 'Acrescentar um dos barramentos I²C da placa, o mestre: I2C0 (SCL GP5, SDA GP4) ou I2C1 (GP7, GP6)');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its language C, #9231: refused while its folder has a .py written by hand, #7192; with none, saved, no Python firmware
  // to choose; back to its default, MicroPython)
  await setProp(page, 'lang', 'c');
  await page.waitFor(() => /pico: its sources pico\/main\.py cannot run in C: not changed/.test(document.body.textContent), [], { what: 'the refusal' });
  const files = (py) => page.eval(async (t) => {
    const { api } = await import('/js/api.js');
    if (t == null) await api.deleteFile('PicoSys', 'pico/main.py'); else await api.writeFile('PicoSys', 'pico/main.py', t);
    await (await import('/js/project.js')).reloadProject();
  }, py);
  await files(null);
  await select(page, 'pico');
  await setProp(page, 'lang', 'c');
  await untilSavedIn('PicoSys', (x) => x.nodes.find((n) => n.id === 'pico')?.lang === 'c', 'its language C');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`)?.value === 'c', [ED], { what: 'C chosen' });
  assert.deepEqual((await nodeProps(page)).map((f) => f[1]), ['firmware', 'lang']);
  await setProp(page, 'lang', '');
  await untilSavedIn('PicoSys', (x) => x.nodes.find((n) => n.id === 'pico')?.lang === 'micropython', 'its language MicroPython');
  await files(PY);
  await select(page, 'pico');
  await setProp(page, 'firmware', 'pico/main.py');
  await untilSavedIn('PicoSys', (x) => x.nodes.find((n) => n.id === 'pico')?.firmware, 'its program');
  // the Cable tool: its UART0 to the terminal's serial (once its devices are read as its System, format 6, #7925)
  await cableTool(page, ED);   // (in the component view, #8552)
  await pressPart(page, pico.id);
  assert.deepEqual(await menu(page), [['UART0 (UART)', false], ['UART1 (UART)', false]]);
  await choose(page, 'UART0 (UART)');
  // (#7673: the terminal pressed while its placement's reload is still to come, as on a slow machine: its node not yet the
  // project's; the menu once the reload is done, not "T1 is no board of the bench")
  await page.eval(async () => {
    const [{ filesState }, { designState: ds }] = await Promise.all([import('/js/state-files.js'), import('/js/state-design.js')]);
    const was = ds.viewTexts, m = JSON.parse(was['bench.circ.json']);
    ds.viewTexts = { ...was, 'bench.circ.json': JSON.stringify({ ...m, parts: m.parts.filter((p) => p.id !== 'T1') }) };
    filesState.reloadChain = new Promise((r) => setTimeout(() => { ds.viewTexts = was; r(); }, 300));
  });
  await pressPart(page, tm.id);
  assert.deepEqual(await menu(page), [['serial (UART)', false]]);
  await choose(page, 'serial (UART)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 1, [], { what: 'the cable' });
  await page.eval(() => window.SilinxApp.saveAll());
  const m = await untilSavedIn('PicoSys', (x) => x.links.length === 1, 'the node and its cable');
  const node = m.nodes.find((n) => n.id === 'pico');
  assert.deepEqual(node, { id: 'pico', kind: 'mcu', board: 'pico', firmware: 'pico/main.py', lang: 'micropython',
    interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }, { name: 'UART1', kind: 'uart', baud: 9600, frame: '8N1' }], x: node.x, y: node.y });
  assert.deepEqual(m.links, [{ id: 'c1', kind: 'uart', a: 'pico.UART0', b: 'term.serial' }]);
  // Simulate Bench: MicroPython boots, the program's > on the terminal, its print on the REPL's console; a line typed, echoed
  await simulateBench(page);
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="term"]`)?.textContent === '>' && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [SIM], { what: 'its prompt', timeout: 120000 });
  assert.equal(await term(page, 'pico.repl'), 'ready\r\n');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-term-cap`)].map((c) => c.textContent), SIM), ['pico · MicroPython REPL (USB)', 'term · 9600 8N1']);
  await page.click(`${SIM} .sys-term:has([data-term="term"]) .sys-term-in`);
  await page.type('hi');
  await page.key('Enter');
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="term"]`)?.textContent === '>HI\n', [SIM], { what: 'the echo', timeout: 120000 });
  await page.waitFor(() => !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [], { what: 'the run ended', timeout: 120000 });
  const s = await simState(page);
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, t.from, t.to])], [[], [], [['c1_pico', 'pico.GP0', 'term.rx'], ['c1_term', 'term.tx', 'pico.GP1']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: bench.circ.json: pico: its sources pico/main.py cannot run in C: not changed (rewrite them, or remove them, first)']);   // (the refusal above, #9231)
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#5697: CircuitPython's busio.UART and a module of the node's folder, its lib/)
const CP = ['import board, busio, time', 'from helper import WHO', 'u = busio.UART(board.GP0, board.GP1, baudrate=9600)', 'u.write(b">")', 'print("ready", WHO)',
  'while True:', '    c = u.read(1)', '    if c:', '        u.write(c.upper())', '    time.sleep(0.001)', ''].join('\n');

uiTest('#5697 the Pico\'s Python firmware CircuitPython in its Properties: saved; Simulate Bench runs its program as code.py with its folder\'s lib/, its console CircuitPython\'s; Portuguese', E, async (page) => {
  const sys = { ...newSystem('cp'), nodes: [
    { id: 'mcu', kind: 'mcu', board: 'pico', firmware: 'mcu/main.py', lang: 'micropython', interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 300, y: 0 }],
  links: [{ id: 'serial', kind: 'uart', a: 'mcu.UART0', b: 'term.serial' }] };
  await systemProject('CircuitSys', { [DOC]: JSON.stringify(sys, null, 2), 'mcu/main.py': CP, 'mcu/lib/helper.py': 'WHO = "lib"\n' });
  await page.setViewport(1440, 900);
  await page.openProject('CircuitSys');
  await openBench(page);
  await select(page, 'mcu');
  assert.deepEqual((await nodeProps(page)).at(-1), ['Python firmware', 'runtime', ['', ['(default)', 'MicroPython', 'CircuitPython']]]);
  await setProp(page, 'runtime', 'circuitpython');
  const m = await untilSavedIn('CircuitSys', (x) => x.nodes[0]?.runtime === 'circuitpython', 'its firmware');
  const { x, y, ...was } = sys.nodes[0], { x: x1, y: y1, ...now } = m.nodes[0];   // (its place its part's on the bench, #6477)
  assert.deepEqual(now, { ...was, runtime: 'circuitpython' });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=runtime]`)?.value === 'circuitpython', [ED], { what: 'CircuitPython chosen' });
  // (the System editor's hints of its firmware and its program are gone with it: the field's label and its choices alone)
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=runtime]`)?.closest('.asm-field').querySelector('span').textContent === 'Firmware Python', [ED], { what: 'Portuguese' });
    assert.deepEqual((await nodeProps(page)).at(-1), ['Firmware Python', 'runtime', ['circuitpython', ['(predefinido)', 'MicroPython', 'CircuitPython']]]);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // Simulate Bench: CircuitPython boots from its drive, the program's > on the terminal, its print on its console; a line typed, echoed
  await simulateBench(page);
  // (CircuitPython starts in about 280 ms of the System's time: Run For, 100 ms each, until its prompt)
  for (let k = 0; k < 6 && await term(page, 'term') !== '>'; k++) {
    await page.click(`${SIM} .sys-run-for`);
    await page.waitFor((t) => { const s = window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state(); return s?.running === false && s.now >= t; }, [(k + 1) * 100e9], { what: `run ${k + 1}`, timeout: 120000 });
  }
  assert.equal(await term(page, 'term'), '>');
  assert.equal(await term(page, 'mcu.repl'), 'code.py output:\r\nready lib\r\n');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-term-cap`)].map((c) => c.textContent), SIM), ['mcu · CircuitPython REPL (USB)', 'term · 9600 8N1']);
  await page.click(`${SIM} .sys-term:has([data-term="term"]) .sys-term-in`);
  await page.type('hi');
  await page.key('Enter');
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out[data-term="term"]`)?.textContent === '>HI\n', [SIM], { what: 'the echo', timeout: 120000 });
  await page.waitFor(() => !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [], { what: 'the run ended', timeout: 120000 });
  const s = await simState(page);
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#5909) a Pico and a Pico W in Try it: bench: each its board drawn (none before), its pads' levels (26: GP25 is the LED's,
// no pad), the Pico's LED lit by GP25
const BLINK = ['from machine import Pin', 'import time', 'Pin(25, Pin.OUT).value(1)', 'Pin(2, Pin.OUT).value(1)', 'Pin(3, Pin.OUT).value(0)', 'while True:', '    time.sleep_ms(1)', ''].join('\n');
uiTest('#5909 #8514 regression: the whole bench\'s Try it (#8051, on its drawing: #8503) draws a Pico and a Pico W, each pad its level (GP2 high, GP3 low), the Pico\'s LED lit by GP25; Portuguese', E, async (page) => {
  const sys = JSON.stringify({ format: 'silinx-system', version: 2, name: 'pico', nodes: [
    { id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', firmware: 'pico/main.py', interfaces: [], x: 0, y: 0 },
    { id: 'picow', kind: 'mcu', board: 'pico-w', lang: 'micropython', firmware: 'picow/main.py', interfaces: [], x: 0, y: 200 }], links: [] }, null, 2);
  await systemProject('PicoEmu', { [DOC]: sys, 'pico/main.py': BLINK, 'picow/main.py': BLINK });
  await page.openProject('PicoEmu');
  // (the whole bench's Try it, on its drawing: #8503's, the System Emulator's view's before; each board's pins the circuit's,
  // at their levels, #8514; the old view's board notes none there)
  await tryBenchItself(page);
  const ids = await page.eval(() => Object.fromEntries(window.Silinx.active.circuitEditor.getModel().parts.filter((p) => ['pico', 'picow'].includes(p.label || p.id)).map((p) => [p.label || p.id, p.id])));
  const part = (n) => `.doc:not([hidden]) .circ-canvas [data-id="${ids[n]}"]`;
  const drawn = await page.eval((ps) => ps.map((s) => [document.querySelectorAll(`${s} circle.circ-pin`).length, document.querySelectorAll(`${s} .circ-board-art .circ-bd-led`).length]), [part('pico'), part('picow')]);
  assert.deepEqual(drawn, [[40, 1], [40, 0]]);   // (the Pico W's LED its wireless chip's: none live, #8515)
  // (its pads' levels and its LED, painted from the run)
  const level = (s, n) => page.eval((x, m) => { const c = [...document.querySelectorAll(`${x} circle.circ-pin`)].find((e) => e.querySelector('title')?.textContent.includes(`(${m})`)); return ['lv1', 'lv0'].find((k) => c.classList.contains(k)) ?? null; }, s, n);
  for (let k = 0; k < 100; k++) {
    const l = await Promise.all(['pico', 'picow'].flatMap((n) => [level(part(n), 'GP2'), level(part(n), 'GP3')]));
    if (l.join() === 'lv1,lv0,lv1,lv0') break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.deepEqual(await Promise.all(['pico', 'picow'].flatMap((n) => [level(part(n), 'GP2'), level(part(n), 'GP3')])), ['lv1', 'lv0', 'lv1', 'lv0']);
  await page.waitFor((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.led > 0.9, [ids.pico], { what: 'the LED lit', timeout: 60000 });
  await page.waitFor((s) => document.querySelector(`${s} .circ-board-art .circ-bd-led`).classList.contains('circ-bd-on'), [part('pico')], { what: 'the LED drawn lit', timeout: 30000 });
  const b = await page.eval((i) => { const x = window.Silinx.active.circuitEditor.sim().boards(); return [x[i.pico], x[i.picow]]; }, ids);
  assert.deepEqual([typeof b[0].led, b[1].led, b[0].pins.GP2, b[1].pins.GP3], ['number', undefined, 1, 0]);
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');   // (paused)
  // in Portuguese: its Try it panel's terminals
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => /TERMINAIS/.test(document.querySelector('.doc:not([hidden]) .circ-simbar .try-body')?.innerText || ''), [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING): Emulate/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
