// UI: a CONSTANT's Value of 0s and 1s with no prefix is decimal (#6854): Check says so in the console when it reads as
// binary too (1010 in 4 bits is "0010"), its only warning; 0b1010 checks clean. The generation: test/schdoc-constant-order.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newDoc } from '../../core/schdoc.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .sch-editor';

// a CONSTANT K1 (its output O at (360, 200): the symbol as wide as its text) wired to an output marker y(3:0)
function schematic(value, x) {
  const d = newDoc('kon', 'vhdl');
  d.symbols.push({ id: 'S1', type: 'constant', x, y: 190, rot: 0, mirror: false, name: 'K1', params: { value, width: 4 } });
  d.wires.push({ id: 'W1', points: [{ x: 360, y: 200 }, { x: 600, y: 200 }] });
  d.ports.push({ id: 'P1', name: 'y', dir: 'out', width: 4, x: 600, y: 200 });
  return d;
}

async function checkOf(page, file) {
  await page.eval((f) => window.SilinxApp.openSch(f), file);
  await page.waitFor((ed, f) => window.Silinx.active?.id === `sch:${f}` && document.querySelector(`${ed} [data-kind=wire]`), [ED, file], { what: 'the schematic editor' });
  // (the Checks done so far: this one's the next)
  const n = await page.eval(() => window.__console().split('Process "Check Schematic" completed').length);
  await page.click(`${ED} .se-btn[data-act=check]`);
  await page.waitFor((k) => window.__console().split('Process "Check Schematic" completed').length > k, [n], { what: 'the Check' });
  return page.eval(() => { const t = window.__console(); return t.slice(t.lastIndexOf('Started : "Check Schematic"')).split('\n').filter((l) => /^(ERROR|WARNING): /.test(l)); });
}

uiTest('#6854 a CONSTANT of 1010 in 4 bits: Check says it is decimal, "0010"; 0b1010 clean', E, async (page) => {
  await makeProject(env, { name: 'Kon', files: { 'xc3s250e/src/kon.sch.json': JSON.stringify(schematic('1010', 300)), 'xc3s250e/src/bin.sch.json': JSON.stringify({ ...schematic('0b1010', 290), name: 'bin' }) } });
  await page.openProject('Kon');
  assert.deepEqual(await checkOf(page, 'xc3s250e/src/kon.sch.json'), ['WARNING: K1: constant value \'1010\' is decimal 1010, "0010" in 4 bits; for binary write 0b1010']);
  assert.deepEqual(await checkOf(page, 'xc3s250e/src/bin.sch.json'), []);
});
