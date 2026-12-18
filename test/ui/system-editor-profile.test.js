// UI (#5910, #6477; #6906's phase 4: no profile limits a bench): a multi-device project's bench offers every instrument,
// an Embedded / SoC project's the Terminal and the MQTT broker as a multi-device project's; the boards in either. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';

// a new multi-device project, its bench open: its Parts panel's Boards and Instruments
async function groups(page, name) {
  await makeProject(env, { name, start: 'multi' });   // (an Embedded / SoC project of before: a multi-device one, #7892)
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="arduino-uno"]`), [ED], { what: 'the Parts panel' });
  return page.eval((ed) => ['Boards', 'Instruments'].map((g) => document.querySelectorAll(`${ed} .circ-lib-part[data-group="${g}"]`).length), ED);
}

uiTest('#5910 #6906 a bench: an Embedded / SoC project\'s offers the Terminal and the MQTT broker, as a multi-device project\'s', E, async (page) => {
  const [boards, both] = await groups(page, 'Emb');
  assert.ok(boards > 0);
  assert.equal(both, 2);
  assert.deepEqual(await groups(page, 'Sys'), [boards, 2]);
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.diags.filter((d) => d.severity === 'warning' || d.severity === 'error').map((d) => d.message)), []);
});
