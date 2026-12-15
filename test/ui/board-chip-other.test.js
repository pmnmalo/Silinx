// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): the other boards' chips under Show inside (core/board-chip-other.js): blinky-fpga on the Spartan-3 Starter
// Board, the Spartan-3A Starter Kit, the Elbert V2, the STEP MXO2, the MachXO3LF Starter Kit and the GateMate evaluation
// board, each one's chip in its package over its drawing's, a connection point on each of its I/O, a wire from each pin a
// port is on, horizontal and vertical lines; a double click on the Spartan-3 Starter Board's chip opens I/O Pin Planning.
// In Portuguese too: the same drawing. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// blinky-fpga on each board: its chip, its I/O's points, the wires its constraints make, one of them (led<0> on the board's own
// LED where it comes first, #8481)
const BOARDS = [['s3-starter', 'chip:xc3s200-ft256', 45, 27, ['LED0', 'led<0>: K12 → LED0']], ['s3a-starter', 'chip:xc3s700a-fg484', 112, 27, ['J18_1', 'seg<0>: AA21 → J18_1']],
  ['elbert-v2', 'chip:xc3s50a-tq144', 86, 27, ['LED0', 'led<0>: P46 → LED0']], ['step-mxo2', 'chip:lcmxo2-1200hc-mg132', 47, 27, ['LED_N0', 'led<0>: A3 → LED_N0']],
  ['machxo3-sk', 'chip:lcmxo3lf-6900c-bg256', 48, 27, ['LED_N0', 'led<0>: H11 → LED_N0']], ['gatemate-evb', 'chip:ccgm1a1-fbga324', 48, 27, ['J17A_1', 'seg<0>: IO_NB_A0 → J17A_1']]];

const inside = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} .circ-board-chip`);
  if (!g) return null;
  const wires = [...g.querySelectorAll('.circ-chip-wire')];
  return { chip: g.dataset.chip, points: g.querySelectorAll('.circ-chip-point').length, wires: Object.fromEntries(wires.map((w) => [w.dataset.io, w.querySelector('title').textContent])),
    square: wires.every((w) => { const p = w.getAttribute('points').split(' ').map((s) => s.split(',').map(Number)); return p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]); }) };
}, ED);

async function openInside(page, name, board) {
  // (with the board's device, as New Project gives it: the example's constraints made the board's .pcf)
  const device = (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === board).device;
  await makeProject(env, { name, template: 'blinky-fpga', board, device });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  if (!await page.eval((ed) => document.querySelector(`${ed} .circ-inside input`).checked, ED)) await page.click(`${ED} .circ-inside input`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-board-chip`), [ED], { what: 'the chip drawn', timeout: 30000 });
}

uiTest('#8225 the other boards under Show inside: each one\'s chip, a point for each of its I/O, its constraints\' wires', E, async (page) => {
  for (const [board, chip, points, wires, [io, tip]] of BOARDS) {
    await openInside(page, `OT-${board}`, board);
    await page.waitFor((ed, n) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === n, [ED, wires], { what: `${board}'s wires`, timeout: 30000 });
    const s = await inside(page);
    assert.deepEqual([s.chip, s.points, Object.keys(s.wires).length, s.wires[io], s.square], [chip, points, wires, tip, true], board);
  }
  // (the Spartan-3 Starter Board's chip: its I/O Pin Planning)
  await openInside(page, 'OT-pins', 's3-starter');
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelectorAll('.doc:not([hidden]) .pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 600000 });

uiTest('#8225 the Gowin boards\' chips in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openInside(page, 'OT-pt', 's3-starter');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.points, s.wires.LED0], [45, 'led<0>: K12 → LED0']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
