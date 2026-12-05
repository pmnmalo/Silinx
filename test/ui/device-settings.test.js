// UI (#7191): a single device's settings on its bench part (the project's format 3). Set as Top in a single device project
// writes its board's part on the bench, not silinx.json; the project opened again shows the same top (the Design pane's
// top, Design Properties' language); in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#7191 Set as Top on a single device project: its board\'s part on the bench, not silinx.json; opened again the same; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevTop', template: 'traffic-fpga' });
  await page.openProject('DevTop');
  const part = async () => JSON.parse(await readWs(env, 'DevTop', BENCH_PATH)).parts.find((p) => p.type === 'fpga-basys2');
  await page.eval(() => window.SilinxApp.setTop('timer', false));
  for (let t = Date.now(); (await part()).module !== 'timer'; await new Promise((r) => setTimeout(r, 100))) if (Date.now() - t > 15000) assert.fail('its top on its part');
  const json = JSON.parse(await readWs(env, 'DevTop', 'silinx.json'));
  assert.deepEqual(['top', 'constraints', 'preferredLanguage', 'vhdlStandard'].filter((k) => k in json), [], 'none in silinx.json');
  assert.deepEqual([(await part()).constraints, (await part()).lang], ['basys2/constraints/traffic.ucf', 'vhdl']);
  // (opened again: the same top, in Portuguese too)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('DevTop');
    assert.equal(await page.eval(() => window.Silinx.project?.top ?? window.SilinxApp.project?.()?.top ?? null), 'timer');
    assert.ok(!/ERRO/.test(await page.eval(() => document.getElementById('console-log').textContent)), 'no error');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
