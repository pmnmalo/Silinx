// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): the Terasic boards' chips under Show inside (core/board-chip-intel.js): blinky-fpga on the DE10-Lite, the
// DE0-CV, the DE0-Nano, the DE1-SoC, the DE10-Nano and the DE2-115, each one's chip in its package over its drawing's, a
// connection point on each of its I/O (each HEX display's segments, the VGA connectors' pins…), a wire from each pin a port
// is on, horizontal and vertical lines; a double click on the DE10-Lite's chip opens I/O Pin Planning.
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
// blinky-fpga on each board: its chip, its I/O's points, the wires its constraints make, one of them
const BOARDS = [['de10-lite', 'chip:10m50da-f484', 140, 27, ['JP1_1', 'seg<0>: PIN_V10 → JP1_1']], ['de0-cv', 'chip:5ceba4-f23', 157, 27, ['JP1_1', 'seg<0>: PIN_N16 → JP1_1']],
  ['de0-nano', 'chip:ep4ce22-f17', 103, 27, ['JP1_2', 'seg<0>: PIN_D3 → JP1_2']], ['de1-soc', 'chip:5csema5-f31', 171, 27, ['JP1_1', 'seg<0>: PIN_AC18 → JP1_1']],
  ['de10-nano', 'chip:5cseba6-u23', 106, 27, ['JP1_1', 'seg<0>: PIN_V12 → JP1_1']], ['de2-115', 'chip:ep4ce115-f29', 196, 27, ['JP5_1', 'seg<0>: PIN_AB22 → JP5_1']]];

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

uiTest('#8225 the Terasic boards under Show inside: each one\'s chip, a point for each of its I/O, its constraints\' wires', E, async (page) => {
  for (const [board, chip, points, wires, [io, tip]] of BOARDS) {
    await openInside(page, `TE-${board}`, board);
    await page.waitFor((ed, n) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === n, [ED, wires], { what: `${board}'s wires`, timeout: 30000 });
    const s = await inside(page);
    assert.deepEqual([s.chip, s.points, Object.keys(s.wires).length, s.wires[io], s.square], [chip, points, wires, tip, true], board);
  }
  // (the Spartan-3 Starter Board's chip: its I/O Pin Planning)
  await openInside(page, 'TE-pins', 'de10-lite');
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelectorAll('.doc:not([hidden]) .pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 600000 });

uiTest('#8225 the Terasic boards\' chips in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openInside(page, 'TE-pt', 'de10-lite');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.points, s.wires.JP1_1], [140, 'seg<0>: PIN_V10 → JP1_1']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
