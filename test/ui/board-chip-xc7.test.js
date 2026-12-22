// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): the 7-series boards' chips under Show inside (core/board-chip-xc7.js): blinky-fpga on the Basys 3, the Nexys
// A7, the Arty A7, the Cmod A7, the Arty S7, the Zybo Z7, the Arty Z7, the Boolean and the Urbana, each one's chip in its
// package over its drawing's, a connection point on each of its I/O, a wire from each pin a port is on, horizontal and vertical
// lines; a double click on the Basys 3's chip opens I/O Pin Planning. In Portuguese too: the same drawing. No warnings.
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
const BOARDS = [['basys3', 'chip:xc7a35t-cpg236', 96, 27, ['LED0', 'led<0>: U16 → LED0']], ['nexys-a7', 'chip:xc7a100t-csg324', 101, 27, ['LED0', 'led<0>: H17 → LED0']],
  ['arty-a7', 'chip:xc7a35t-csg324', 108, 27, ['JA1', 'led<4>: G13 → JA1']], ['cmod-a7', 'chip:xc7a35t-cpg236', 62, 27, ['PIO1', 'sw<0>: M3 → PIO1']],
  ['arty-s7', 'chip:xc7s50-csga324', 52, 27, ['JA1', 'sw<3>: L17 → JA1']], ['zybo-z7', 'chip:xc7z020-clg400', 48, 27, ['JC1', 'seg<4>: V15 → JC1']],
  ['arty-z7', 'chip:xc7z020-clg400', 47, 27, ['JA1', 'sw<2>: Y18 → JA1']], ['pynq-z1', 'chip:xc7z020-clg400', 47, 27, ['JA1', 'sw<2>: Y18 → JA1']], ['pynq-z2', 'chip:xc7z020-clg400', 67, 27, ['JA1', 'sw<2>: Y18 → JA1']], ['cora-z7', 'chip:xc7z010-clg400', 39, 27, ['JA1', 'sw<0>: Y18 → JA1']], ['boolean', 'chip:xc7s50-csga324', 101, 27, ['LED0', 'led<0>: G1 → LED0']],
  ['urbana', 'chip:xc7s50-csga324', 91, 27, ['LED0', 'led<0>: C13 → LED0']]];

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

uiTest('#8225 the 7-series boards under Show inside: each one\'s chip, a point for each of its I/O, its constraints\' wires', E, async (page) => {
  for (const [board, chip, points, wires, [io, tip]] of BOARDS) {
    await openInside(page, `X7-${board}`, board);
    await page.waitFor((ed, n) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === n, [ED, wires], { what: `${board}'s wires`, timeout: 30000 });
    const s = await inside(page);
    assert.deepEqual([s.chip, s.points, Object.keys(s.wires).length, s.wires[io], s.square], [chip, points, wires, tip, true], board);
  }
  // (the Basys 3's chip: its I/O Pin Planning)
  await openInside(page, 'X7-pins', 'basys3');
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelectorAll('.doc:not([hidden]) .pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 600000 });

uiTest('#8225 the Gowin boards\' chips in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openInside(page, 'X7-pt', 'basys3');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.points, s.wires.LED0], [96, 'led<0>: U16 → LED0']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
