// UI (#8219's phase 2, the maintainer's D1): a schematic's chip on the bench runs by the schematic's Try it engine
// (core/sch-chip.js; its outputs proved the same as its HDL's, test/sch-chip.test.js): traffic-circuit's crossing (a
// schematic, the bench's chip U1), the page's runners given the project's sources and the primitives loaded: the bench's
// Try it lights the crossing's car lamps (one of car_r, car_y, car_g lit at any time). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';

const lit = (page, id) => page.eval((ed, i) => !!document.querySelector(`${ed} .circ-canvas [data-id=${i}] .circ-led`)?.classList.contains('lit'), ED, id);

uiTest('#8219 the bench\'s schematic chip runs by its Try it engine: the crossing\'s car lamps lit', E, async (page) => {
  await makeProject(env, { name: 'SchChip', template: 'traffic-circuit', start: 'circuit', });
  await page.openProject('SchChip');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.project?.name === 'SchChip' && !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it on', timeout: 60000 });
  await page.waitFor((ed) => ['D4', 'D5', 'D6'].some((i) => document.querySelector(`${ed} .circ-canvas [data-id=${i}] .circ-led`)?.classList.contains('lit')), [ED], { what: 'a car lamp lit', timeout: 60000 });
  assert.ok((await Promise.all(['D4', 'D5', 'D6'].map((i) => lit(page, i)))).some(Boolean));
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
