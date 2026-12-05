// UI (#7337, #7066's phase 5): a project on the Numato Mimas V2 is the Silinx toolchain's: Toolchain Settings says its
// XC6SLX9-2's status (the Spartan-6's steps, available), its Processes need no other tool; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#7337 Toolchain Settings on the Mimas V2: the Silinx toolchain, available for its XC6SLX9-2; its Processes; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Mimas', template: 'blinky-fpga', board: 'mimas-v2' });
  await page.openProject('Mimas');
  await page.menu('Tools', 'Toolchain Settings…');
  await page.waitDialog('Toolchain Settings');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .tc-detecting'), [], { what: 'toolchain detected' });
  const status = await page.eval(() => document.querySelector('.dlg-overlay .msg').innerText);
  assert.match(status, /Silinx toolchain for xc6slx9csg324-2: available/);
  assert.match(status, /xc6slx9csg324-2: the Spartan-6: synthesis, its post-synthesis simulation model, Map, Place & Route, the static timing, the bitstream/);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg').innerText), /Toolchain Silinx para xc6slx9csg324-2: disponível/);
  await setLang('en');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the Processes: Implement Design and Generate Programming File, none disabled nor needing another tool
  const procs = await page.eval(() => [...document.querySelectorAll('#procs .row')].map((r) => ({ label: r.querySelector('.lbl').textContent, disabled: r.classList.contains('disabled'), title: r.title })));
  for (const l of ['Implement Design', 'Generate Programming File']) assert.ok(procs.some((p) => p.label === l && !p.disabled), l);
  assert.deepEqual(procs.filter((p) => p.disabled || /Needs /.test(p.title)).map((p) => p.label), []);
});
