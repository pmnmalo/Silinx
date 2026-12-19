// UI (#7484, regression): Add Source on a single device project's (format 4) bench row, the project's: the new source
// in the project root's src/, the bench's own module, not in the device's folder (its Location src, kept as written);
// the device's row's Add Source in its folder as before. In Portuguese too. #8939: the first drawing of the bench, the
// device's folder still empty, makes that folder with its empty constraints file, so the drawing has no HDL file, neither
// when it is made nor when the project opens again.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const has = (f) => fs.existsSync(path.join(env.server.workspace, 'BenchSrc', f));

// the row `key`'s Add Source: a state diagram named `name` made on its one panel, Finish (its button `L`'s, #7615)
async function newFsm(page, key, name, L = { finish: 'Finish' }) {
  await page.eval((k) => document.querySelector(`#hier .row[data-key="${k}"] .row-tag[data-tag=add]`).click(), key);
  await page.waitDialog();
  await pickSourceType(page, L.fsm ?? 'Finite State Machine (FSM)');
  await page.fill('.dlg-overlay .add-source-name input[type=text]', name);
  await page.dialogButton(L.finish);
  await page.waitNoDialog();
}

uiTest('#7484 #8939 Add Source on the bench\'s row: the source in the root\'s src/, not the device\'s folder, which it makes, no HDL file; the device\'s in its folder; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchSrc', board: 'basys2', top: '' });
  await page.openProject('BenchSrc');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"] .row-tag[data-tag=add]'), [], { what: 'the bench\'s Add Source' });
  await newFsm(page, 'project', 'ctl');
  await page.waitFor(() => !!document.querySelector('#console-log') && document.querySelector('#console-log').textContent.includes("'src/ctl.fsm.json'"), [], { what: 'created at the root' });
  assert.ok(has('src/ctl.fsm.json') && !has('basys2/src/ctl.fsm.json'));
  // (#8939: the device's folder made, its constraints file empty; the drawing the bench's, no HDL file, nor after reopening)
  await page.waitFor(() => document.querySelector('#console-log').textContent.includes("basys2/: the FPGA's folder made, its constraints file basys2/constraints/top.ucf empty"), [], { what: 'the folder said' });
  assert.equal(fs.readFileSync(path.join(env.server.workspace, 'BenchSrc', 'basys2/constraints/top.ucf'), 'utf8'), '');
  assert.ok(!has('src/ctl.vhd'), 'no HDL file made');
  await page.openProject('BenchSrc');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .row-tag[data-tag=add]'), [], { what: 'the project open again' });
  await new Promise((r) => setTimeout(r, 1500));   // (the opening's drawings adopted: adoptDrawnHdl, web/js/drawings.js)
  assert.ok(!has('src/ctl.vhd'), 'no HDL file made when it opens again');
  // (the device's row: its folder, as before)
  await newFsm(page, 'device', 'dev');
  await page.waitFor(() => document.querySelector('#console-log').textContent.includes("'basys2/src/dev.fsm.json'"), [], { what: 'created in its folder' });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await newFsm(page, 'project', 'ctl2', { finish: 'Concluir', fsm: 'Máquina de Estados Finitos (FSM)' });
    await page.waitFor(() => document.querySelector('#console-log').textContent.includes("'src/ctl2.fsm.json'"), [], { what: 'created at the root in Portuguese' });
    assert.ok(has('src/ctl2.fsm.json') && !has('basys2/src/ctl2.fsm.json'));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
