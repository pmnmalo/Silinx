// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): the Gowin boards' chips under Show inside (core/board-chip-gowin.js): blinky-fpga on the Tang Nano 9K, 20K, 4K
// and 1K and the Tang Primer 20K and 25K, each one's chip in its package over its drawing's, a connection point on
// each of its I/O, a wire from each pin a port is on, horizontal and vertical lines; a double click on the Tang Nano 9K's chip
// opens I/O Pin Planning. In Portuguese too: the same drawing. No warnings.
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
const BOARDS = [['tangnano9k', 'chip:gw1nr-9c-qn88', 56, 27, ['J7_1', 'seg<0>: 63 → J7_1']], ['tangnano20k', 'chip:gw2ar-18c-qn88', 39, 27, ['J6_6', 'led<0>: 15 → J6_6']],
  ['tangnano4k', 'chip:gw1nsr-4c-qn48', 39, 27, ['P7_1', 'an<3>: 31 → P7_1']], ['tangnano1k', 'chip:gw1nz-1-qn48', 29, 27, ['P5_1', 'led<0>: 31 → P5_1']],
  ['tangprimer20k', 'chip:gw2a-18c-pg256', 50, 27, ['LED_N0', 'led<0>: L16 → LED_N0']], ['tangprimer25k', 'chip:gw5a-25a-mg121', 69, 27, ['J3_1', 'seg<4>: K2 → J3_1']]];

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

uiTest('#8225 the Gowin boards under Show inside: each one\'s chip, a point for each of its I/O, its constraints\' wires', E, async (page) => {
  for (const [board, chip, points, wires, [io, tip]] of BOARDS) {
    await openInside(page, `GW-${board}`, board);
    await page.waitFor((ed, n) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === n, [ED, wires], { what: `${board}'s wires`, timeout: 30000 });
    const s = await inside(page);
    assert.deepEqual([s.chip, s.points, Object.keys(s.wires).length, s.wires[io], s.square], [chip, points, wires, tip, true], board);
  }
  // (the Tang Nano 9K's chip: its I/O Pin Planning)
  await openInside(page, 'GW-pins', 'tangnano9k');
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelectorAll('.doc:not([hidden]) .pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 420000 });

uiTest('#8225 the Gowin boards\' chips in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openInside(page, 'GW-pt', 'tangnano9k');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.points, s.wires.J7_1], [56, 'seg<0>: 63 → J7_1']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
