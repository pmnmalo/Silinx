// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): the Spartan-3E boards' chips under Show inside (core/board-chip-s3.js): blinky-fpga on the Nexys2, the
// Spartan-3E Starter Kit and the Papilio One, each one's chip in its package over its drawing's, a connection point on
// each of its I/O, a wire from each pin a port is on, horizontal and vertical lines; a double click on the Nexys2's chip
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
// blinky-fpga on each board: its chip, its I/O's points, the wires its constraints make, one of them
const BOARDS = [['nexys2', 'chip:xc3s500e-fg320', 72, 27, ['LED0', 'led<0>: J14 → LED0']], ['s3e-starter', 'chip:xc3s500e-fg320', 41, 14, ['LED0', 'led<0>: F12 → LED0']],
  ['papilio-one', 'chip:xc3s500e-vq100', 51, 1, ['CLK', 'clk: P89 → CLK']]];

const inside = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} .circ-board-chip`);
  if (!g) return null;
  const wires = [...g.querySelectorAll('.circ-chip-wire')];
  return { chip: g.dataset.chip, points: g.querySelectorAll('.circ-chip-point').length, wires: Object.fromEntries(wires.map((w) => [w.dataset.io, w.querySelector('title').textContent])),
    square: wires.every((w) => { const p = w.getAttribute('points').split(' ').map((s) => s.split(',').map(Number)); return p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]); }) };
}, ED);

async function openInside(page, name, board) {
  await makeProject(env, { name, template: 'blinky-fpga', board });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  if (!await page.eval((ed) => document.querySelector(`${ed} .circ-inside input`).checked, ED)) await page.click(`${ED} .circ-inside input`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-board-chip`), [ED], { what: 'the chip drawn', timeout: 30000 });
}

uiTest('#8225 the Spartan-3E boards under Show inside: each one\'s chip, a point for each of its I/O, its constraints\' wires', E, async (page) => {
  for (const [board, chip, points, wires, [io, tip]] of BOARDS) {
    await openInside(page, `S3-${board}`, board);
    await page.waitFor((ed, n) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === n, [ED, wires], { what: `${board}'s wires`, timeout: 30000 });
    const s = await inside(page);
    assert.deepEqual([s.chip, s.points, Object.keys(s.wires).length, s.wires[io], s.square], [chip, points, wires, tip, true], board);
  }
  // (the Nexys2's chip: its I/O Pin Planning)
  await openInside(page, 'S3-pins', 'nexys2');
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelectorAll('.doc:not([hidden]) .pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 300000 });

uiTest('#8225 the Spartan-3E boards\' chips in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openInside(page, 'S3-pt', 'nexys2');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.points, s.wires.LED0], [72, 'led<0>: J14 → LED0']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
