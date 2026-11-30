// UI (#6328's second step: a bench's cables in the run): two Arduino Unos on a bench, joined by a UART cable alone (no
// stored link), each running the echo program. The System editor's Try it runs the cable as the System's link: its two
// wires' bytes decoded (`Hi` sent, echoed back), in the link inspector; no warning. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .system-editor';
const uno = (id, x) => ({ id, kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }], x, y: 0 });
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'two_unos', nodes: [uno('u1', 0), uno('u2', 300), { id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json', interfaces: [], x: 0, y: 300 }], links: [] }, null, 2);
const BENCH = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'u1' }, { id: 'A2', type: 'arduino-uno', x: 40, y: 0, label: 'u2' }], wires: [], cables: [{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }] }, null, 2);

uiTest('#6328 Try it on a System whose UART is a bench\'s cable: the cable\'s wires\' bytes decoded, in the link inspector', E, async (page) => {
  await makeProject(env, { name: 'CableSim', template: 'uart-fpga', files: { 'uart_avr.sys.json': SYS, 'bench/bench.circ.json': BENCH, 'fw/echo.hex': intelHex(echoProgram()) } });
  const pj = await env.server.api('GET', '/api/projects/CableSim');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/CableSim', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('CableSim');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System\'s row' });
  await page.click('#hier .row .badge', { text: 'System' });
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the System editor' });
  await page.click(`${ED} .sys-sim-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-sim-panel:not([hidden]) .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor(() => { const s = window.Silinx.active.systemEditor.sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: '100 ms run', timeout: 60000 });
  const s = await page.eval(() => window.Silinx.active.systemEditor.sim.state());
  assert.deepEqual(s.traffic.map((t) => [t.link, t.from, t.to]), [['c1', 'u1.D1', 'u2.D0'], ['c1', 'u2.D1', 'u1.D0']]);
  for (const t of s.traffic) assert.equal(String.fromCharCode(...t.bytes.slice(0, 2).map((b) => b.byte)), 'Hi');
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  const caps = await page.eval((ed) => [...document.querySelectorAll(`${ed} .sys-wire .sys-wire-cap`)].map((c) => c.textContent), ED);
  assert.equal(caps.length, 2);
  assert.match(caps[0], /^c1_u1: u1\.D1 → u2\.D0 · 9600 8N1 · \d+ B$/);
});

uiTest('#6328 the System editor draws a bench\'s cable as a link: selected, its ends, Open Bench; Delete says it is the bench\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CableView', template: 'uart-fpga', files: { 'uart_avr.sys.json': SYS, 'bench/bench.circ.json': BENCH, 'fw/echo.hex': intelHex(echoProgram()) } });
  const pj = await env.server.api('GET', '/api/projects/CableView');
  delete pj.fileTree;
  // (imported, not trusted: its System document left as it is, not moved onto its bench, #6477)
  await env.server.api('PUT', '/api/projects/CableView', { ...pj, profile: 'system', board: null, constraints: null, top: null, trusted: false });
  await page.openProject('CableView');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System\'s row' });
  await page.click('#hier .row .badge', { text: 'System' });
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-link.cable[data-id=c1]`), [ED], { what: 'the cable drawn' });
  assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} .sys-link.cable[data-id=c1]`); return [g.dataset.kind, g.classList.contains('uart'), g.querySelector('.sys-link-name').textContent]; }, ED), ['cable', true, 'c1']);
  assert.match(await page.eval((ed) => document.querySelector(`${ed}`).closest('.doc').querySelector('.asm-info')?.textContent ?? '', ED), /3 nodes · 1 link/);
  // (selected: its ends, Open Bench)
  await page.eval(() => window.Silinx.active.systemEditor.select({ kind: 'cable', id: 'c1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .asm-side h3`)?.textContent === 'Cable c1', [ED], { what: 'its Properties' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .sys-ends`).textContent, ED), 'UART: u1.Serial ↔ u2.Serial');
  // (Delete: the bench's, said; nothing removed)
  await page.eval((ed) => document.querySelector(ed).focus(), ED);
  await page.key('Delete');
  await page.waitConsole(/c1 is a cable of the bench bench\/bench\.circ\.json: delete it there$/m);
  assert.ok(await page.eval((ed) => !!document.querySelector(`${ed} .sys-link.cable[data-id=c1]`), ED));
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .asm-side button`)].some((b) => b.textContent.trim() === 'Abrir a Bancada'), [ED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.eval((ed) => [...document.querySelectorAll(`${ed} .asm-side button`)].find((b) => b.textContent.trim() === 'Open Bench').click(), ED);
  await page.waitFor(() => window.SilinxApp.S.active?.title === 'bench.circ.json', [], { what: 'the bench opened' });
});
