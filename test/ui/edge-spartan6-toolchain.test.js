// UI (#7364's phase 3): a project on the EDGE Spartan 6 is the Silinx toolchain's: Toolchain Settings says its XC6SLX9-2's
// status in the TQG144 (the Spartan-6's steps, available), its Processes need no other tool, Generate Programming File
// completes with no warning; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#7364 Toolchain Settings on the EDGE Spartan 6: the Silinx toolchain, available for its XC6SLX9-2 in TQG144; its Processes; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Edge', template: 'blinky-fpga', board: 'edge-spartan6' });
  await page.openProject('Edge');
  await page.menu('Tools', 'Toolchain Settings…');
  await page.waitDialog('Toolchain Settings');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .tc-detecting'), [], { what: 'toolchain detected' });
  const status = await page.eval(() => document.querySelector('.dlg-overlay .msg').innerText);
  assert.match(status, /Silinx toolchain for xc6slx9tqg144-2: available/);
  assert.match(status, /xc6slx9tqg144-2: the Spartan-6: synthesis, its post-synthesis simulation model, Map, Place & Route, the static timing, the bitstream/);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg').innerText), /Toolchain Silinx para xc6slx9tqg144-2: disponível/);
  await setLang('en');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the Processes: Implement Design and Generate Programming File, none disabled nor needing another tool
  const procs = await page.eval(() => [...document.querySelectorAll('#procs .row')].map((r) => ({ label: r.querySelector('.lbl').textContent, disabled: r.classList.contains('disabled'), title: r.title })));
  for (const l of ['Implement Design', 'Generate Programming File']) assert.ok(procs.some((p) => p.label === l && !p.disabled), l);
  assert.deepEqual(procs.filter((p) => p.disabled || /Needs /.test(p.title)).map((p) => p.label), []);
});

const DONE = (name) => new RegExp(`Process "${name}" (completed successfully|failed)`);
uiTest('#7364 Generate Programming File on the EDGE Spartan 6: its bitstream, no warning', E, async (page) => {
  await makeProject(env, { name: 'EdgeBit', template: 'blinky-fpga', board: 'edge-spartan6' });
  await page.openProject('EdgeBit');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(DONE('Generate Programming File'), { timeout: 300000 });
  const text = await page.consoleText();
  // (the process's end anchored, #6288)
  assert.match(text, /Process "Generate Programming File" completed successfully(?! with)/, text.slice(-3000));
  assert.deepEqual(text.split('\n').filter((l) => /^WARNING/.test(l)), []);
  assert.match(text, /Device: xc6slx9tqg144-2: the Spartan-6: synthesis, /);
  assert.match(text, /Bitstream: build\/\w+\.bit \(\d+ bytes, every feature in the bit database\)/);
});
