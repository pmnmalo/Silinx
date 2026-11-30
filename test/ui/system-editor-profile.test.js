// UI (#5910, #6477): a System project's bench offers the instruments its project's profile allows: an Embedded / SoC
// project's no Terminal nor MQTT broker (its profile allows design, circuit, FPGA and microcontroller nodes), a System
// project's both; the boards in either. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';

// a new System project of the profile `profile`, its bench open: its Parts panel's Boards and Instruments
async function groups(page, name, profile) {
  await makeProject(env, { name, kind: profile });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="arduino-uno"]`), [ED], { what: 'the Parts panel' });
  return page.eval((ed) => ['Boards', 'Instruments'].map((g) => document.querySelectorAll(`${ed} .circ-lib-part[data-group="${g}"]`).length), ED);
}

uiTest('#5910 #6477 a bench: an Embedded / SoC project\'s offers no Terminal nor MQTT broker; a System project\'s both', E, async (page) => {
  const [boards, none] = await groups(page, 'Emb', 'embedded');
  assert.ok(boards > 0);
  assert.equal(none, 0);
  assert.deepEqual(await groups(page, 'Sys', 'system'), [boards, 2]);
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.diags.filter((d) => d.severity === 'warning' || d.severity === 'error').map((d) => d.message)), []);
});
