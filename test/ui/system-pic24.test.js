// UI (#5484): a System's PIC24 node on its bench. In a multi-device project's bench (the Circuit editor): the Parts panel's
// Boards place an Explorer 16/32 (its board, its UART), its Instruments a Terminal; the board's Properties (its firmware a
// .hex of its folder, another folder's refused; its + SPI and + I²C its board's buses, #6074); the Cable tool links its UART to the terminal,
// saved as the format has it; Simulate Bench runs its firmware (made by the tests' assembler): its prompt in the
// terminal, a line typed echoed back; no warnings; + SPI and + I²C add mikroBUS_A and I2C1. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newSystem } from '../../core/system-doc.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { benchSaved } from './system-helpers.js';
import { echoHex } from '../pic24-node-lib.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';
const SIM = '.doc:not([hidden])';
// (its System document migrated onto its bench when it opens, #6477: the System as the bench saves it)
const DOC = 'pic.sys.json', BENCH = 'bench.circ.json', SIMDOC = `syssim:${BENCH}`;

async function untilSaved(ok, what, timeout = 15000) {
  const t0 = Date.now();
  let m;
  for (;;) {
    try { m = await benchSaved(await readWs(env, 'PicSys', BENCH)); if (ok(m)) return m; } catch { /* not yet */ }
    if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${BENCH}: ${what} (last: ${JSON.stringify(m)})`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
// a point of the canvas, its fractions of its width and height
const spot = (page, fx, fy) => page.eval((ed, x, y) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.x + r.width * x, y: r.y + r.height * y }; }, CED, fx, fy);
// a part of the Parts panel placed at a point of the screen
async function place(page, type, where) {
  await page.eval((ed, t) => document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`).scrollIntoView({ block: 'center' }), CED, type);
  await page.click(`${CED} .circ-lib-part[data-part="${type}"]`);
  await page.click(await where());
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === t), [type], { what: `${type} placed` });
  await page.key('Escape');
}
// a part's Properties, its node's (`node`) fields shown
const select = async (page, id, node) => {
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
  await page.waitFor((ed, n) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === `Node ${n}`), [CED, node], { what: `${node}'s properties` });
};
// (a button in the middle of the panel, not under its sticky titles)
const press = async (page, sel) => { await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${CED} .circ-selection ${sel}`); await page.click(`${CED} .circ-selection ${sel}`); };
// the Cable tool's press on a part, its menu, a choice in it (test/ui/system-gpio.test.js's)
const pressPart = (page, id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, CED, id);
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.eval((l) => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === l).click(), label);
const simState = (page) => page.eval((id) => window.SilinxApp.findDoc(id)?.sim?.state() ?? null, SIMDOC);

uiTest('#5484 the Explorer 16/32 on the bench: placed, its .hex, linked to a terminal; Simulate Bench echoes what is typed; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PicSys', template: 'uart-fpga', files: { [DOC]: JSON.stringify(newSystem('pic'), null, 2), 'pic/echo.hex': echoHex(), 'mcu/echo.hex': echoHex() } });
  const pj = await env.server.api('GET', '/api/projects/PicSys');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/PicSys', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.setViewport(1440, 900);
  await page.openProject('PicSys');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="explorer-1632"]`), [CED], { what: 'the bench in the Circuit editor' });
  const tool = await page.eval((ed) => { const b = document.querySelector(`${ed} .circ-lib-part[data-part="explorer-1632"]`); return [b.dataset.group, b.title]; }, CED);
  assert.deepEqual(tool, ['Boards', 'Explorer 16/32: click it, then the drawing (Esc: done)']);
  await place(page, 'explorer-1632', () => spot(page, 0.3, 0.3));
  // (the terminal beside it, the board fitted to the canvas first)
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await place(page, 'terminal', () => page.eval((ed) => { const b = document.querySelector(`${ed} .circ-canvas [data-id="X1"]`).getBoundingClientRect(), c = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: (b.right + c.right) / 2, y: (b.top + b.bottom) / 2 }; }, CED));
  // (each its node, named by its label: its board's, the terminal's)
  assert.deepEqual((await model(page)).parts.map((p) => [p.id, p.type, p.label]), [['X1', 'explorer-1632', 'pic'], ['T1', 'terminal', 'term']]);
  // its Properties: its firmware (none yet), its interfaces (its board's UART), its buttons (GPIO, its
  // board's SPI and I²C)
  await select(page, 'X1', 'pic');
  const side = await page.eval((ed) => {
    const s = document.querySelector(`${ed} .circ-selection`);
    return { firmware: s.querySelector('.circ-node-in[data-prop=firmware]').value, ifaces: [...s.querySelectorAll('.circ-iface')].map((x) => x.textContent),
      adds: [...s.querySelectorAll('.circ-add-iface')].map((b) => b.textContent.trim()), buses: [s.querySelector('.circ-add-spi').title, s.querySelector('.circ-add-i2c').title] };
  }, CED);
  assert.deepEqual([side.firmware, side.ifaces, side.adds], ['', ['UART UART'], ['+ GPIO', '+ SPI', '+ I²C']]);
  assert.deepEqual(side.buses, ['Add one of the board\'s SPI buses, the master: mikroBUS_A (SCK RG6, MOSI RG8, MISO RG7, SS RG9) or mikroBUS_B (RB0, RF8, RD2, RB2), where the program maps an SPI module',
    'Add the board\'s I²C bus (I2C1), the master: SCL RA14, SDA RA15']);
  // in Portuguese (its buses' buttons; the Parts panel's boards' tips are not translated yet)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-add-spi`)?.title.startsWith('Acrescentar'), [CED], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-add-spi`).title, document.querySelector(`${ed} .circ-selection .circ-add-i2c`).title], CED),
      ['Acrescentar um dos barramentos SPI da placa, o mestre: mikroBUS_A (SCK RG6, MOSI RG8, MISO RG7, SS RG9) ou mikroBUS_B (RB0, RF8, RD2, RB2), onde o programa liga um módulo SPI',
      'Acrescentar o barramento I²C da placa (I2C1), o mestre: SCL RA14, SDA RA15']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // its firmware: a .hex of its folder (one of another folder refused, the console says why)
  await select(page, 'X1', 'pic');
  const firmware = (v) => page.eval((ed, x) => { const i = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`); i.value = x; i.dispatchEvent(new Event('change', { bubbles: true })); }, CED, v);
  await firmware('mcu/echo.hex');
  await page.waitConsole(/^WARNING: bench\.circ\.json: pic: its firmware 'mcu\/echo\.hex' is not in its folder pic\/$/m);
  assert.equal((await model(page)).parts.find((p) => p.id === 'X1').firmware, undefined);
  await select(page, 'X1', 'pic');
  await firmware('pic/echo.hex');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'X1').firmware === 'pic/echo.hex', [], { what: 'its firmware' });
  // linked to the terminal by the Cable tool: its UART, the USB-UART's pins (once the board's and the terminal's nodes are in
  // the System, their rows in the Design pane: the Cable tool reads the System, and a slow runner pressed the terminal before,
  // #7149, and the board before, its menu never opened, #7776)
  await page.waitFor(() => ['pic', 'term'].every((id) => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === id)), [], { what: 'the board\'s and the terminal\'s nodes' });
  await page.click(`${CED} .circ-cable-tool`);
  await pressPart(page, 'X1');
  assert.deepEqual(await menu(page), [['UART (UART)', false]]);
  await choose(page, 'UART (UART)');
  await pressPart(page, 'T1');
  assert.deepEqual(await menu(page), [['serial (UART)', false]]);
  await choose(page, 'serial (UART)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 1, [], { what: 'the cable' });
  await page.key('Escape');
  await page.eval(() => window.SilinxApp.saveAll());
  const m = await untilSaved((x) => x.links.length === 1 && x.nodes.find((n) => n.id === 'pic')?.firmware, 'the node and its link');
  const x1 = m.nodes.find((n) => n.id === 'pic');
  assert.deepEqual(x1, { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/echo.hex', lang: 'c', interfaces: [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }], x: x1.x, y: x1.y });
  assert.deepEqual(m.links, [{ id: 'c1', kind: 'uart', a: 'pic.UART', b: 'term.serial' }]);
  // Simulate Bench: the PIC24's prompt, then a line typed echoed
  await page.eval((f) => import('/js/system-sim-open.js').then((mod) => { mod.openSystemSimulation(f); }), BENCH);
  await page.waitFor((d, id) => window.Silinx.active?.id === id && document.querySelector(`${d} .sys-run-for`), [SIM, SIMDOC], { what: 'the simulation view' });
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((d, id) => document.querySelector(`${d} .sys-term-out`)?.textContent === '>' && !window.SilinxApp.findDoc(id).sim.state()?.running, [SIM, SIMDOC], { what: 'its prompt', timeout: 60000 });
  await page.click(`${SIM} .sys-term-in`);
  await page.type('Hi');
  await page.key('Enter');
  await page.waitFor((d) => document.querySelector(`${d} .sys-term-out`)?.textContent === '>Hi\n', [SIM], { what: 'the echo', timeout: 30000 });
  await page.waitFor((id) => !window.SilinxApp.findDoc(id).sim.state()?.running, [SIMDOC], { what: 'the run ended', timeout: 30000 });
  const s = await simState(page);
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, t.from, t.to])], [[], [], [['c1_pic', 'pic.RF5', 'term.rx'], ['c1_term', 'term.tx', 'pic.RF4']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.ok(lines.includes('Simulate Bench: pic, term ready, 2 wire(s).'), lines.join('\n'));
  // (the firmware's refusal alone)
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ["WARNING: bench.circ.json: pic: its firmware 'mcu/echo.hex' is not in its folder pic/"]);
  // + SPI and + I²C: the board's first SPI bus (mikroBUS A's) and its I²C bus, saved
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [CED], { what: 'the bench again' });
  await select(page, 'X1', 'pic');
  await press(page, '.circ-add-spi');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'X1').interfaces ?? []).some((f) => f.name === 'mikroBUS_A'), [], { what: 'its mikroBUS_A' });
  await press(page, '.circ-add-i2c');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'X1').interfaces ?? []).some((f) => f.name === 'I2C1'), [], { what: 'its I2C1' });
  await page.eval(() => window.SilinxApp.saveAll());
  const b = await untilSaved((y) => y.nodes.find((n) => n.id === 'pic')?.interfaces.length === 3, 'its buses');
  assert.deepEqual(b.nodes.find((n) => n.id === 'pic').interfaces.slice(1), [{ name: 'mikroBUS_A', kind: 'spi', hz: 125000, mode: 0 }, { name: 'I2C1', kind: 'i2c', hz: 100000 }]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
