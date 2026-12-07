// UI (#7818): a bench's communication cable selected and moved with the mouse. uart-fpga-esp32 on a bench, its UART a
// cable c1 of two wires (TX crossed with RX) between the ESP32 and the Basys2. Clicked: selected, every wire of it
// highlighted (each its outline, all the outlines under the wires: none over another wire), in the parts view and in the
// component view; dragged: its route moved (its middle where the pointer went), kept as its `bend` in the saved bench;
// Undo: its own route again. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { exampleSystemText } from '../example-system.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const SYS = JSON.parse(exampleSystemText('uart-fpga-esp32'));
SYS.links = [];
SYS.nodes.push({ id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 0, y: 300 });
const BENCH = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
  parts: [{ id: 'E1', type: 'esp32-devkitc', x: 0, y: 0, label: 'esp' }, { id: 'B1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }], wires: [],
  cables: [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }] };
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

uiTest('#7818 a bench\'s cable: clicked, every wire highlighted (parts view, component view); dragged, its route moved and saved; Undo', () => env, async (page) => {
  await makeProject(env, { name: 'Route', template: 'uart-fpga-esp32', files: { 'uart_fpga_esp32.sys.json': JSON.stringify(SYS, null, 2), 'bench.circ.json': JSON.stringify(BENCH, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('Route');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1]`), [ED], { what: 'the cable drawn' });
  // the parts view
  if (await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED)) await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas .circ-cable[data-id=c1]`), [ED], { what: 'its parts' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual(await look(page), { sel: false, outlines: [false, false], widths: ['2.6px', '2.6px'], under: true });
  // clicked: selected, both wires highlighted
  await page.click(await onCable(page));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [ED], { what: 'its Properties' });
  assert.deepEqual(await look(page), { sel: true, outlines: [true, true], widths: ['3.4px', '3.4px'], under: true });
  // dragged: its middle where the pointer went, as the label shows it; saved; one Undo
  const a = await onCable(page), label = () => page.eval((ed) => { const r = document.querySelector(`${ed} .circ-canvas [data-id=c1] .circ-cable-label`).getBoundingClientRect(); return [r.x, r.y]; }, ED);
  // (the view's scale: screen pixels per drawing unit, a grid step 20 of them)
  const [k, l0] = [await page.eval((ed) => document.querySelector(`${ed} .circ-canvas .circ-cable[data-id=c1]`).getScreenCTM().a, ED), await label()];
  await page.drag(a, { x: a.x + 120, y: a.y + 80 });
  const bend = (await model(page)).cables[0].bend;
  assert.deepEqual(bend, [Math.round(120 / (20 * k)), Math.round(80 / (20 * k))]);
  const l1 = await label();
  assert.ok(Math.abs(l1[0] - l0[0] - bend[0] * 20 * k) < 1 && Math.abs(l1[1] - l0[1] - bend[1] * 20 * k) < 1, `its label moved with it: ${l0} -> ${l1}`);
  assert.deepEqual(await look(page), { sel: true, outlines: [true, true], widths: ['3.4px', '3.4px'], under: true });
  assert.deepEqual(await until(async () => { const c = await savedCable(); return c?.[0]?.bend ? c : null; }, 'the bend saved'), [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', bend }]);
  await page.key('z', { modifiers: 2 });   // (Ctrl + Z)
  await page.waitFor(() => !window.Silinx.active.circuitEditor.getModel().cables[0].bend, [], { what: 'Undo: its own route' });
  assert.deepEqual(await until(async () => { const c = await savedCable(); return c && !c[0].bend ? c : null; }, 'its own route saved'), [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  // the component view: its link clicked, highlighted
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2, [ED], { what: 'its components' });
  await page.click(`${ED} .circ-canvas`, { index: 0 });
  await page.click(`${ED} .circ-components .circ-comp-link[data-id=c1] .circ-cable-label`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-components .circ-comp-link[data-id=c1]`)?.classList.contains('circ-sel'), [ED], { what: 'its link selected' });
  assert.equal(await page.eval((ed) => getComputedStyle(document.querySelector(`${ed} .circ-components .circ-comp-link[data-id=c1] .circ-cable-hit`)).strokeOpacity, ED), '0.35');
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
