// UI (#7189): a device's own chip on the bench (an FPGA example with no board, #6898) is an FPGA's node: its Properties
// show its node's settings as a board's (its language; no variant nor PS, which are a board's; no top module, constraints
// file nor modules since #7594), its top module set by Set as Top Module onto its part, its bench checked with no warning;
// in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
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
  await select('Device xc3s250e');
  assert.deepEqual(await props(), ['id', 'lang']);   // (its Name; #7594: its top by Set as Top Module, its constraints by I/O Pin Planning)
  await page.eval(async () => (await import('/js/design.js')).setTop('top', false));
  const fs = await import('node:fs'), path = await import('node:path');
  for (let i = 0; i < 100 && JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ChipNode', BENCH_PATH), 'utf8')).parts.find((p) => p.id === 'U1').module !== 'top'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ChipNode', BENCH_PATH), 'utf8')).parts.find((p) => p.id === 'U1').module, 'top', 'its top module on its part');
  assert.ok(!/ERROR/.test(await page.eval(() => document.getElementById('console-log').textContent)), 'no error');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await select('Dispositivo xc3s250e');
    assert.deepEqual(await props(), ['id', 'lang']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
