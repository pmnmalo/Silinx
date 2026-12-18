// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#6590; #6906: no mode refuses a part, the bench deciding what the project is): the bench and its circuits (src/,
// #7716) have the Boards, Chips and Instruments in their Parts panel, a device's own circuit none (#6809); every
// project's bench has them all. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const C = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [{ id: 'D1', type: 'led', x: 0, y: 0 }], wires: [] });
// the Parts panel's groups (their titles)
const groups = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].map((s) => s.textContent), ED);
async function openCircuit(page, name, file) {
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part`), [ED], { what: 'the Parts panel' });
}
const place = (page, type) => page.eval(async (ed, t) => {
  document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`).click();
  const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect();
  s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width * 0.3, clientY: r.top + r.height * 0.4 }));
}, ED, type);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

uiTest('#6590 #6906 #7716 the Parts panel: the bench and its circuits (src/) its boards and instruments, a device\'s own circuit none (#6809); every project\'s bench all, no mode refusing them', E, async (page) => {
  await makeProject(env, { name: 'ModeC', start: 'circuit', files: { 'src/c.circ.json': C } });
  await openCircuit(page, 'ModeC', 'src/c.circ.json');
  // (a circuit of the bench's, src/: its boards, chips and instruments too, as the bench's, #7716)
  const c = await groups(page);
  for (const g of ['Breadboards', 'Boards', 'Chips', 'Instruments']) assert.ok(c.includes(g), `${g}: ${c.join(', ')}`);
  // (a circuit's bench: its boards and instruments too, a board placed making the project a single device, #6906)
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && document.querySelector('.doc:not([hidden]) .circuit-editor .circ-lib-part'), [], { what: 'its bench' });
  const cb = await groups(page);
  for (const g of ['Boards', 'Instruments']) assert.ok(cb.includes(g), `${g}: ${cb.join(', ')}`);
  // (a single device project's bench holding its board: a second one offered, a multi-device project's, #6906)
  await makeProject(env, { name: 'ModeB', template: 'blinky-fpga', files: { 'basys2/src/c.circ.json': C } });
  await openCircuit(page, 'ModeB', 'basys2/src/c.circ.json');
  const b = await groups(page);
  assert.ok(!b.includes('Boards') && !b.includes('Instruments'), b.join(', '));
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && document.querySelector('.doc:not([hidden]) .circuit-editor .circ-lib-part'), [], { what: 'its bench' });
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type)), ['fpga-basys2']);
  const bb = await groups(page);
  for (const g of ['Boards', 'Instruments']) assert.ok(bb.includes(g), `${g}: ${bb.join(', ')}`);
  // (its Boards folded at first, a second device a click away: their drawings not made while the project opens)
  const open = () => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].find((t) => t.firstChild.textContent === 'Boards').classList.contains('open'), ED);
  assert.equal(await open(), false);
  await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].find((t) => t.firstChild.textContent === 'Boards').click(), ED);
  assert.equal(await open(), true);
  assert.ok(await page.eval((ed) => !!document.querySelector(`${ed} .circ-lib-part[data-part="arduino-uno"]`), ED));
  // (the device's own circuit, as a project of before held one: Open Project's warning, an FPGA taking none, #8042)
  assert.deepEqual(await problems(page), ['WARNING: Open Project: basys2/src/c.circ.json: a circuit is not a source of an FPGA: it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs (left as it is: move it to the bench (its row\'s Move to ▸ Bench), or remove it from the project)']);
});
