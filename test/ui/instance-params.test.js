// UI (#7194): a module's chip on the bench lists its module's generics in its Properties (web/js/circuit-side.js), each
// an integer field (named as the module's HDL is read), its default as its placeholder; a value set on its part (its generics), empty its default again.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';

uiTest('#7194 a module chip\'s Properties: its generics, a value set on its part, empty its default', E, async (page) => {
  await makeProject(env, { name: 'Gen', template: 'blinky-fpga' });
  const bench = JSON.parse(await readWs(env, 'Gen', BENCH_PATH));
  bench.parts.push({ id: 'U9', type: 'module:speed_ctrl', x: 60, y: 60 });
  await env.server.api('PUT', `/api/projects/Gen/file?path=${encodeURIComponent(BENCH_PATH)}`, JSON.stringify(bench, null, 2));
  await page.openProject('Gen');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=U9]`), [ED], { what: 'its chip' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'U9' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-generic[data-generic=debounce]`), [ED], { what: 'its generic' });
  assert.deepEqual(await page.eval((ed) => { const i = document.querySelector(`${ed} .circ-selection .circ-generic[data-generic=debounce]`); return [i.value, i.placeholder !== '']; }, ED), ['', true]);
  const set = (v) => page.eval((ed, x) => { const i = document.querySelector(`${ed} .circ-selection .circ-generic[data-generic=debounce]`); i.value = x; i.dispatchEvent(new Event('change', { bubbles: true })); }, ED, v);
  await set('3');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'U9').generics?.debounce === 3, [], { what: 'set' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'U9' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-generic[data-generic=debounce]`), [ED], { what: 'its generic again' });
  await set('');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'U9').generics === undefined, [], { what: 'its default again' });
});
