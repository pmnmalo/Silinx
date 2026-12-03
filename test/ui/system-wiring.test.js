// UI (#5216): the serial link's wiring, in the uart-avr example's project, on its bench (its cable, #6328; the System
// editor's Wiring view gone with it, #6590). The Circuit editor: the cable a link of the component view, selected, its
// Properties (what it carries, its ends); in the parts view its two wires pin by pin, the Uno's D1 to the FPGA's JA3 (its
// rx), the FPGA's JA2 (its tx) to the Uno's D0; Check Bench: the hot wire's warning (a 5 V output on a 3.3 V input), alone.
// (The Wiring view's levels at each end, arrows, pin tips and status line were the System editor's, gone.) The cable's
// Properties in Portuguese; no other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const BENCH = 'bench/bench.circ.json';
const HOT = 'serial: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards';
const press = (page, sel) => page.eval((ed, s) => { const g = document.querySelector(`${ed} .circ-canvas ${s}`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, ED, sel);
// the cable's wires in the parts view, each [its start's part and pin name, its end's], by their paths' ends on the parts' pins
const wiresPinByPin = (page, id) => page.eval(async (ed, cid) => {
  const { partDef, partPins } = await import('/core/circuit-parts.js');
  const parts = window.Silinx.active.circuitEditor.getModel().parts;
  const at = (x, y) => { for (const p of parts) { const d = partDef(p.type), q = partPins(p).find((k) => Math.abs(k.x * 20 - x) < 1 && Math.abs(k.y * 20 - y) < 1); if (q) return `${p.label || p.id}.${d.pins.find((k) => k.n === q.n).name}`; } return `?${x},${y}`; };
  return [...document.querySelectorAll(`${ed} .circ-canvas [data-kind=cable][data-id="${cid}"] .circ-cable-wire`)].map((w) => {
    const n = w.getAttribute('d').match(/-?[\d.]+/g).map(Number);
    return [at(n[0], n[1]), at(n.at(-2), n.at(-1))];
  });
}, ED, id);

uiTest('#5216 the uart-avr\'s serial cable: a link of the components, its Properties, its wires pin by pin, its hot wire\'s warning; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoWire', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('CoWire');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  // the component view (a multi-device project's bench's first): the serial cable a link, selected, its Properties
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-link[data-id=serial]`), [ED], { what: 'the components' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-link[data-id=serial] .circ-cable-label`).textContent, ED), 'serial · UART · 9600 8N1');
  await press(page, '.circ-comp-link[data-id=serial] .circ-cable-label');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable serial', [ED], { what: 'its Properties' });
  const fields = () => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field`)].map((f) => [f.querySelector('span').textContent, f.querySelector('input').value]), ED);
  assert.deepEqual(await fields(), [['Carries', 'UART · 9600 8N1'], ['From', 'uno.Serial'], ['To', 'fpga.uart']]);
  // the parts view: its two wires, pin by pin (each from the output to the input)
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components`) && document.querySelectorAll(`${ed} .circ-canvas [data-kind=cable][data-id=serial] .circ-cable-wire`).length === 2, [ED], { what: 'its wires' });
  assert.deepEqual(await wiresPinByPin(page, 'serial'), [['uno.D1', 'fpga.JA3'], ['fpga.JA2', 'uno.D0']]);
  // Check Bench: the hot wire's warning, alone
  await page.eval((f) => import('/js/system-open.js').then((m) => m.checkBench(f)), BENCH);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.trim().startsWith('Process "Check Bench" completed')), [], { what: 'Check Bench' });
  const lines = await page.eval(() => { const ls = [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean); return ls.slice(ls.lastIndexOf('Started : "Check Bench" of bench.circ.json.')); });
  assert.deepEqual(lines, ['Started : "Check Bench" of bench.circ.json.', `WARNING: ${HOT}`, 'Process "Check Bench" completed successfully with 1 warning(s)']);
  // in Portuguese: the cable's Properties
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'serial' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable serial', [ED], { what: 'its Properties again' });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field span`)].map((x) => x.textContent).join() === 'Leva,De,Para', [ED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
