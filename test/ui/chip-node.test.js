// UI (#7189): a device's own chip on the bench (an FPGA example with no board, #6898) is an FPGA's node: its Properties
// show its node's settings as a board's (its top module, constraints file, language; no variant nor PS, which are a
// board's), its top module set there onto its part, its bench checked with no warning; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
// (the chip's node named by its folder, xc3s250e: a project with no board, #7013)

uiTest('#7189 a device\'s own chip: its Properties its node\'s settings, its top module set on its part; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChipNode', template: 'blinky-fpga', board: null });
  await page.setViewport(1440, 900);
  await page.openProject('ChipNode');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=U1]`), [ED], { what: 'the bench and its chip' });
  const select = async (node) => {
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'U1' }));
    await page.waitFor((e, n) => [...document.querySelectorAll(`${e} .circ-selection .circ-lib-title`)].some((t) => t.textContent === n), [ED, node], { what: `${node}'s properties` });
  };
  const props = () => page.eval((e) => [...document.querySelectorAll(`${e} .circ-selection .circ-node-in[data-prop]`)].map((x) => x.dataset.prop), ED);
  await select('Node xc3s250e');
  assert.deepEqual(await props(), ['module', 'constraints', 'lang', 'modules']);   // (its Modules, #7197)
  await page.eval((e) => { const el = document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=module]`); el.value = 'top'; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'U1').module === 'top', [], { what: 'its top module on its part' });
  assert.ok(!/ERROR/.test(await page.eval(() => document.getElementById('console-log').textContent)), 'no error');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await select('Nó xc3s250e');
    assert.deepEqual(await props(), ['module', 'constraints', 'lang', 'modules']);   // (its Modules, #7197)
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
