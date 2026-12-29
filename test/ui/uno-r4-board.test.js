// UI: the Arduino Uno R4 Minima (#10124): its part in the Circuit editor, each pin on the drawing's, its Properties with
// + GPIO, + SPI and + I²C; its starter run by Try it on its drawing (its firmware built by clang here, as the browser
// edition builds it): D13, its LED L's, up and down; its Build, then its Program, which says the board is not programmed yet,
// in English and in Portuguese. The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf } from './try-device.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';
import { newProjectJson } from '../../core/project-defaults.js';
import { processorProject } from '../../core/processor-board.js';
import { clangRun } from '../stm32-lib.mjs';
import { nodeRa4m1 } from '../../core/bench-plan.js';
import { buildRa4m1Node } from '../../core/ra4m1-device-build.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text);
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
// a board part's pins with no pin of its drawing under them (as test/ui/stm32-board.test.js's)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);

uiTest('#10124 the Circuit editor: the Uno R4 Minima drawn beside an Uno, each pin on the drawing\'s; its Properties: + GPIO, + SPI and + I²C', E, async (page) => {
  await makeProject(env, { name: 'R4Circ', top: '', files: { 'bench.circ.json': JSON.stringify({ ...newCircuit('s'), parts: [{ id: 'A2', type: 'arduino-uno', label: 'uno', x: 2, y: 2 }, { id: 'A1', type: 'uno-r4-minima', label: 'unor4', x: 36, y: 2 }], wires: [] }, null, 2) } });
  await page.openProject('R4Circ');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (two boards: a multi-device project's bench, #7925)
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id=A1] .circ-board-art`), [ED], { what: 'the board drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual([await unmatched(page, 'A1'), await unmatched(page, 'A2')], [[], []]);
  await page.screenshot(`${env.shotDir}/uno-r4-circuit.png`);
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'A1' }));
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Device unor4'), [ED], { what: 'its Properties' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-add-iface`)].map((b) => b.textContent.trim()), ED), ['+ GPIO', '+ SPI', '+ I²C']);
  // (neither wired: the Check's two warnings, no other)
  await page.click(`${ED} .circ-check`);
  await page.waitConsole(/unor4 \(Arduino Uno R4 Minima\) joins nothing/);
  assert.deepEqual([await warnings(page), problems(page)], [['WARNING: uno (Arduino Uno) joins nothing', 'WARNING: unor4 (Arduino Uno R4 Minima) joins nothing'], []]);
});

uiTest('#10124 Try it: the starter on the board\'s drawing, D13 (its LED L) up and down', E, async (page) => {
  const r = processorProject(newProjectJson('R4Try'), 'uno-r4-minima'), files = Object.fromEntries(r.writes.map((w) => [w.path, w.text]));
  await makeProject(env, { name: 'R4Try', top: '', files });
  await writeWs(env, 'R4Try', 'silinx.json', JSON.stringify(r.project, null, 2));
  const n = { id: 'unor4', kind: 'mcu', board: 'uno-r4-minima', firmware: r.firmware }, prog = nodeRa4m1(n, ['unor4/main.c']);
  const built = await buildRa4m1Node(n, prog, async (p) => files[p], clangRun);
  assert.equal(built.ok, true, built.error);
  await writeWs(env, 'R4Try', prog.hex, built.hex);
  await page.openProject('R4Try');
  await tryDeviceOnBench(page, 'unor4');
  const art = await boardArtOf(page, 'unor4');
  const level = () => page.eval((x) => {
    const c = [...document.querySelector(x).closest('[data-id]').querySelectorAll('circle.circ-pin')].find((e) => /\bD13\b/.test(e.querySelector('title')?.textContent ?? ''));
    return ['lv1', 'lv0'].find((k) => c?.classList.contains(k)) ?? null;
  }, art);
  const until = async (lv) => { for (let k = 0; k < 400; k++) { if (await level() === lv) return; await new Promise((f) => setTimeout(f, 300)); } throw new Error(`timed out waiting for D13 ${lv}`); };
  await until('lv1');
  await until('lv0');
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');
  await page.screenshot(`${env.shotDir}/uno-r4-try.png`);
  assert.deepEqual(problems(page), []);
}, { timeout: 300000 });

uiTest('#10124 Implement: the Uno R4\'s Build, no warning; its Program says the board is not programmed yet; Portuguese', E, async (page) => {
  await page.eval(async () => (await import('/js/processor-new.js')).createProcessorProject('R4Impl', 'uno-r4-minima'));
  await page.implementation();
  const run = async (label) => {
    await page.waitFor((l) => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === l), [label], { what: label });
    await page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
  };
  await run('Build');
  await page.waitConsole(/^Process "Build \(unor4\)" completed successfully$/m, { timeout: 120000 });
  assert.deepEqual(await warnings(page), []);
  await run('Program');
  await page.waitConsole(/^ERROR: the device\(s\) unor4 not programmed$/m, { timeout: 60000 });
  assert.deepEqual([await warnings(page), problems(page)], [['ERROR: unor4: not programmed: Silinx does not program its board yet (its firmware is unor4/build/unor4.hex)', 'ERROR: the device(s) unor4 not programmed'], []]);
  // (the local server's lines as it says them; the page's own in Portuguese)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await run('Programar');
    await page.waitConsole(/^O processo falhou: o\(s\) dispositivo\(s\) unor4 não programado\(s\)$/m, { timeout: 60000 });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
}, { timeout: 300000 });
