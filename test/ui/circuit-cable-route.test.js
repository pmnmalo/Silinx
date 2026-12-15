// UI (#7818): a bench's communication cable selected with the mouse. uart-fpga-esp32 on a bench, its UART a cable c1 of two
// wires (TX crossed with RX) between the ESP32 and the Basys2. Clicked: selected, every wire of it highlighted (each its
// outline, all the outlines under the wires: none over another wire), in the parts view and in the component view. In the
// parts view it is read-only (#8552): dragged, its route stays; Delete refused, the console says where cables are edited. In
// the component view: Delete deletes it, saved; Undo brings it back. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { exampleFiles } from '../example-system.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
// (the example's bench, its devices' settings on their parts, its cable c1: a System document of before is its migration's
// alone, #7925)
const BENCH = JSON.stringify({ ...JSON.parse(exampleFiles('uart-fpga-esp32').texts['bench.circ.json']), cables: [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }] }, null, 2);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
// a point of the cable's middle wire the mouse finds (its halfway point first), on the screen
const onCable = (page) => page.eval((ed) => {
  const hits = [...document.querySelectorAll(`${ed} .circ-canvas .circ-cable[data-id=c1] .circ-cable-hit`)];
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) for (const h of hits) {
    const q = h.getPointAtLength(h.getTotalLength() * f), s = h.getScreenCTM(), x = s.a * q.x + s.c * q.y + s.e, y = s.b * q.x + s.d * q.y + s.f;
    if (document.elementFromPoint(x, y)?.closest('[data-kind=cable]')?.dataset.id === 'c1') return { x, y };
  }
  return null;
}, ED);
// the cable's drawing: its outlines shown (an accent's stroke, not the transparent one), its wires' widths, the outlines all before the wires (none over a wire)
const look = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} .circ-canvas .circ-cable[data-id=c1]`), kids = [...g.children].filter((e) => e.tagName === 'path');
  const last = kids.map((e) => e.classList.contains('circ-cable-hit')).lastIndexOf(true), first = kids.findIndex((e) => e.classList.contains('circ-cable-wire'));
  return { sel: g.classList.contains('circ-sel'), outlines: [...g.querySelectorAll('.circ-cable-hit')].map((e) => getComputedStyle(e).stroke !== 'rgba(0, 0, 0, 0)' && getComputedStyle(e).strokeOpacity === '0.35'),
    widths: [...g.querySelectorAll('.circ-cable-wire')].map((e) => getComputedStyle(e).strokeWidth), under: last < first };
}, ED);
const savedCable = async () => JSON.parse(await readWs(env, 'Route', 'bench.circ.json')).cables;
async function until(f, what) {
  const t0 = Date.now();
  for (let v; ; await new Promise((r) => setTimeout(r, 100))) { v = await f(); if (v) return v; if (Date.now() - t0 > 15000) throw new Error(`timed out waiting for ${what}`); }
}

uiTest('#7818 a bench\'s cable: clicked, every wire highlighted (parts view, component view); dragged or deleted in the parts view: refused (#8552)', () => env, async (page) => {
  await makeProject(env, { name: 'Route', template: 'uart-fpga-esp32', files: { 'bench.circ.json': BENCH } });
  await page.setViewport(1440, 900);
  await page.openProject('Route');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1]`), [ED], { what: 'the cable drawn' });
  // the parts view (the bench of several devices opens on its component view, #7925: waited for, then left)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its component view' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas .circ-cable[data-id=c1]`), [ED], { what: 'its parts' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual(await look(page), { sel: false, outlines: [false, false], widths: ['2.6px', '2.6px'], under: true });
  // clicked: selected, both wires highlighted
  await page.click(await onCable(page));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [ED], { what: 'its Properties' });
  assert.deepEqual(await look(page), { sel: true, outlines: [true, true], widths: ['3.4px', '3.4px'], under: true });
  // dragged: its route left as it is, its cable read-only in the parts view (#8552: edited in the component view); Delete
  // refused, the console says where
  const a = await onCable(page);
  await page.drag(a, { x: a.x + 120, y: a.y + 80 });
  assert.equal((await model(page)).cables[0].bend, undefined);
  assert.deepEqual(await look(page), { sel: true, outlines: [true, true], widths: ['3.4px', '3.4px'], under: true });
  await page.key('Delete');
  await page.waitConsole(/Cables are edited in the Components view: Components, on the toolbar$/m);
  assert.deepEqual((await model(page)).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  // the component view: its link clicked, highlighted
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2, [ED], { what: 'its components' });
  await page.click(`${ED} .circ-canvas`, { index: 0 });
  await page.click(`${ED} .circ-components .circ-comp-link[data-id=c1] .circ-cable-label`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-components .circ-comp-link[data-id=c1]`)?.classList.contains('circ-sel'), [ED], { what: 'its link selected' });
  assert.equal(await page.eval((ed) => getComputedStyle(document.querySelector(`${ed} .circ-components .circ-comp-link[data-id=c1] .circ-cable-hit`)).strokeOpacity, ED), '0.35');
  // (deleted there, #8552: saved; Undo)
  await page.key('Delete');
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components .circ-comp-link[data-id=c1]`), [ED], { what: 'its link deleted' });
  assert.deepEqual(await until(async () => { const c = await savedCable(); return c === undefined || c.length === 0 ? 'gone' : null; }, 'the bench saved with no cable'), 'gone');
  await page.key('z', { modifiers: 2 });   // (Ctrl + Z)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-components .circ-comp-link[data-id=c1]`), [ED], { what: 'Undo: the cable back' });
  assert.deepEqual(await until(async () => { const c = await savedCable(); return c?.length ? c : null; }, 'the cable saved again'), [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  assert.deepEqual(await problems(page), ['WARNING: bench.circ.json: Cables are edited in the Components view: Components, on the toolbar']);   // (its Del refused, #8552)
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
