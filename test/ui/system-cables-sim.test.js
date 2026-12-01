// UI (#6328's second step: a bench's cables in the run): two Arduino Unos on a bench, joined by a UART cable alone (no
// stored link), each running the echo program, written as a System document and its bench (migrated onto the bench, #6477).
// Simulate Bench runs the cable as the System's link: its two wires' bytes decoded (`Hi` sent, echoed back), in the link
// inspector; no warning. Check Bench checks the cable as the System's link: its ends at two bauds, an error on c1.
// Portuguese. (The System editor's drawing of a cable, its Properties and its Delete are gone with it.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const uno = (id, x, baud = 9600) => ({ id, kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud, frame: '8N1' }], x, y: 0 });
const sys = (baud2) => JSON.stringify({ format: 'silinx-system', version: 2, name: 'two_unos', nodes: [uno('u1', 0), uno('u2', 300, baud2), { id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json', interfaces: [], x: 0, y: 300 }], links: [] }, null, 2);
const SYS = sys(9600);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
const BENCH = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'u1' }, { id: 'A2', type: 'arduino-uno', x: 40, y: 0, label: 'u2' }], wires: [], cables: [{ id: 'c1', a: 'u1.Serial', b: 'u2.Serial' }] }, null, 2);

uiTest('#6328 Simulate Bench on a System whose UART is a bench\'s cable: the cable\'s wires\' bytes decoded, in the link inspector', E, async (page) => {
  await makeProject(env, { name: 'CableSim', template: 'uart-fpga', files: { 'uart_avr.sys.json': SYS, 'bench/bench.circ.json': BENCH, 'fw/echo.hex': intelHex(echoProgram()) } });
  const pj = await env.server.api('GET', '/api/projects/CableSim');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/CableSim', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('CableSim');
  await page.eval(() => import('/js/system-sim-open.js').then((m) => { m.openSystemSimulation('bench/bench.circ.json'); }));
  await page.waitFor((ed) => window.Silinx.active?.id === 'syssim:bench/bench.circ.json' && document.querySelector(`${ed} .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor(() => { const s = window.SilinxApp.findDoc('syssim:bench/bench.circ.json').sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: '100 ms run', timeout: 60000 });
  const s = await page.eval(() => window.SilinxApp.findDoc('syssim:bench/bench.circ.json').sim.state());
  assert.deepEqual(s.traffic.map((t) => [t.link, t.from, t.to]), [['c1', 'u1.D1', 'u2.D0'], ['c1', 'u2.D1', 'u1.D0']]);
  for (const t of s.traffic) assert.equal(String.fromCharCode(...t.bytes.slice(0, 2).map((b) => b.byte)), 'Hi');
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  const caps = await page.eval((ed) => [...document.querySelectorAll(`${ed} .sys-wire .sys-wire-cap`)].map((c) => c.textContent), ED);
  assert.equal(caps.length, 2);
  assert.match(caps[0], /^c1_u1: u1\.D1 → u2\.D0 · 9600 8N1 · \d+ B$/);
});

uiTest('#6328 Check Bench checks a bench\'s cable as the System\'s link: its ends at two bauds an error on c1; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CableCheck', template: 'uart-fpga', files: { 'uart_avr.sys.json': sys(19200), 'bench/bench.circ.json': BENCH, 'fw/echo.hex': intelHex(echoProgram()) } });
  const pj = await env.server.api('GET', '/api/projects/CableCheck');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/CableCheck', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('CableCheck');
  // (its System document moved onto its bench, #6477)
  assert.deepEqual((await env.server.api('GET', '/api/projects/CableCheck')).fileTree.filter((f) => /\.(sys|circ)\.json$/.test(f)), ['bench/bench.circ.json']);
  await page.eval(() => import('/js/system-open.js').then((m) => m.checkBench('bench/bench.circ.json')));
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /Process "Check Bench" failed/.test(l.textContent)), [], { what: 'Check Bench' });
  const said = await lines(page);
  assert.deepEqual(said.slice(said.indexOf('Started : "Check Bench" of bench.circ.json.')),
    ['Started : "Check Bench" of bench.circ.json.', 'ERROR: c1: u1.Serial at 9600 baud, u2.Serial at 19200: a UART\'s ends at one baud', 'Process "Check Bench" failed']);
  assert.deepEqual(said.filter((l) => /^WARNING/.test(l)), []);
  // (the process's name in Portuguese; the check's message has no translation)
  assert.equal(await page.eval(async () => { const i = await import('/js/i18n.js'); i.setLanguage('pt'); try { return i.t('Check Bench'); } finally { i.setLanguage('en'); } }), 'Verificar a Bancada');
});
