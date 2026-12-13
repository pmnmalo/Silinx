// UI (#7785, phase 3 of its plan: the bench's Try it on its own drawing): a single FPGA project's bench (gates-fpga's: its
// Basys2 alone) runs on its drawing too, its board's node the project's own device (core/project-bench-model.js
// singleBenchSystem): every switch off, its LEDs dark (0 is no prime); SW1 clicked on the drawing (2), both lit (the prime
// function's sum of products and its NAND form); stopped, dark. Its console lines named Try it: bench; Portuguese; no
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const lit = (page, id) => page.eval((ed, x) => [...document.querySelectorAll(`${ed} [data-kind="part"][data-id="${x}"] .circ-bd-led.circ-bd-on`)].length, ED, id);
const said = (page, re) => page.waitFor((s) => [...document.querySelectorAll('#console-log .ln')].some((l) => new RegExp(s).test(l.textContent)), [re.source], { what: re.source, timeout: 120000 });

async function tryBench(page, name) {
  await makeProject(env, { name, template: 'gates-fpga' });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  const fpga = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type.startsWith('fpga-')).id);
  await page.click(`${ED} .circ-sim-btn`);
  return fpga;
}

uiTest('#7785 Try it on a single FPGA project\'s bench runs its board on the drawing: SW1 clicked there, its LEDs lit; stopped, dark', E, async (page) => {
  const fpga = await tryBench(page, 'TrySingle');
  await said(page, /Try it: bench: \S+ ready, 1 board\(s\)\.$/);
  await page.waitFor((ed, x) => document.querySelectorAll(`${ed} [data-kind="part"][data-id="${x}"] [data-input="bd-sw"]`).length > 0, [ED, fpga], { what: 'its switches' });
  assert.equal(await lit(page, fpga), 0);
  await page.eval((ed, x) => document.querySelector(`${ed} [data-kind="part"][data-id="${x}"] [data-input="bd-sw"][data-lever="1"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), ED, fpga);
  await page.waitFor((ed, x) => document.querySelectorAll(`${ed} [data-kind="part"][data-id="${x}"] .circ-bd-led.circ-bd-on`).length === 2, [ED, fpga], { what: 'LD0 and LD1 lit', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.equal(await lit(page, fpga), 0);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#7785 a single FPGA project\'s bench\'s Try it in Portuguese: Experimentar: bancada', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await tryBench(page, 'TrySinglePt');
  await said(page, /Experimentar: bancada: \S+ pronto\(s\), 1 placa\(s\)\.$/);
  await page.click(`${ED} .circ-sim-btn`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
