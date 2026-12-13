// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8225): a board's own chip under the Circuit editor's Show inside (web/js/circuit-draw-board-chip.js): blinky-fpga's
// Basys2 on its bench, its XC3S250E CP132 over its drawing's chip (its 132 balls, the 27 its constraints use lit), a
// connection point on each of its 62 I/O (filled where a port is), a wire from each of the 27 pins a port is on to its
// point (an input's, an output's colour), read only (none the circuit's); its constraints file changed on disk, the wire
// follows; a double click on the chip opens I/O Pin Planning; Show inside off, the board as before. In Portuguese too: the
// same drawing, no label of its own. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

async function openBench(page) {
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
}
// what the chip shows: its type, its balls (lit), its points (filled), its wires' tips and classes
const inside = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} .circ-board-chip`);
  if (!g) return null;
  const n = (s) => g.querySelectorAll(s).length;
  return { chip: g.dataset.chip, name: g.querySelector('.circ-board-chip-name').textContent, balls: n('.circ-board-chip-pin'), lit: n('.circ-board-chip-pin.used'),
    points: n('.circ-chip-point'), filled: n('.circ-chip-point.used'), wires: Object.fromEntries([...g.querySelectorAll('.circ-chip-wire')].map((w) => [w.dataset.io, w.querySelector('title').textContent])),
    kinds: [...new Set([...g.querySelectorAll('.circ-chip-wire')].map((w) => [...w.classList].find((c) => /^circ-chip-(in|out|io)$/.test(c))))].sort(),
    // (each wire's lines horizontal or vertical, ending on its point)
    square: [...g.querySelectorAll('.circ-chip-wire')].every((w) => { const p = w.getAttribute('points').split(' ').map((s) => s.split(',').map(Number)); return p.every((q, i) => !i || q[0] === p[i - 1][0] || q[1] === p[i - 1][1]); }) };
}, ED);

async function showInside(page, on) {
  const now = await page.eval((ed) => document.querySelector(`${ed} .circ-inside input`).checked, ED);
  if (now !== on) await page.click(`${ED} .circ-inside input`);
}

uiTest('#8225 the bench\'s Basys2 under Show inside: its chip wired to its I/O by its constraints; the constraints changed, followed; a double click, I/O Pin Planning', E, async (page) => {
  await makeProject(env, { name: 'ChipIn', template: 'blinky-fpga' });
  await page.openProject('ChipIn');
  await openBench(page);
  await showInside(page, false);
  assert.equal(await inside(page), null, 'Show inside off: the board as before, no chip of its own');
  await showInside(page, true);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the chip\'s wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.chip, s.name, s.balls, s.lit, s.points, s.filled], ['chip:xc3s250e-cp132', 'XC3S250E CP132 (IC3)', 132, 27, 62, 27]);
  assert.equal(s.wires.LED0, 'led<0>: M5 → LED0');
  assert.equal(s.wires.MCLK, 'clk: B8 → MCLK');
  assert.equal(s.wires.SW3, 'sw<3>: B4 → SW3');
  assert.equal(s.wires.AN3, 'an<3>: K14 → AN3');
  assert.equal(s.wires.SEG0, 'seg<0>: L14 → SEG0');
  assert.deepEqual(s.kinds, ['circ-chip-in', 'circ-chip-out']);
  assert.ok(s.square, 'horizontal and vertical lines only');
  // (read only: no wire of the circuit's, its wires none the editor selects)
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.getModel().wires.length), 0);
  // its constraints file changed on disk: led<0> on G1, LD7's pin
  const ucf = await page.eval(() => window.SilinxApp.S.fileTree.find((f) => /\.ucf$/i.test(f)));
  const text = await env.server.api('GET', `/api/projects/ChipIn/file?path=${encodeURIComponent(ucf)}`, undefined, { text: true });
  await writeWs(env, 'ChipIn', ucf, text.replace('NET "led<0>" LOC = "M5"', 'NET "led<0>" LOC = "G3"'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-chip-wire[data-io="SW4"] title`)?.textContent === 'led<0>: G3 → SW4', [ED], { what: 'led<0>\'s wire to SW4', timeout: 30000 });
  assert.equal((await inside(page)).wires.LED0, undefined, 'LED0 no longer wired');
  // a double click on the chip: its I/O Pin Planning
  await page.dblclick(`${ED} .circ-board-chip-body`);
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelectorAll('.doc:not([hidden]) .pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });

uiTest('#8225 Show inside\'s chip in Portuguese: the same drawing', E, async (page) => {
  await makeProject(env, { name: 'ChipInPt', template: 'blinky-fpga' });
  await page.openProject('ChipInPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page);
  await showInside(page, true);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length === 27, [ED], { what: 'the chip\'s wires', timeout: 30000 });
  const s = await inside(page);
  assert.deepEqual([s.name, s.points, s.filled, s.wires.LED0], ['XC3S250E CP132 (IC3)', 62, 27, 'led<0>: M5 → LED0']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-inside span`).textContent, ED), 'Mostrar o interior');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await bad(page), []);
}, { timeout: 240000 });
