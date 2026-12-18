// UI: a digital circuit is one module of the project (#4216): a 7-segment assembly (a 7447) and an older circuit (the
// half adder of a 7486 and a 7408), each one row of the Design pane, its ICs its instances under it (#8223: U1 : SN74LS47),
// no row of its ICs' modules (in its HDL, made in memory: a module of the bench has no HDL file, #8219); the Test
// Bench's Associate Source lists none of them, a bench having no HDL test bench (#8219), and says why. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';
import { circuitTemplate } from '../../core/circuit-templates.js';
import { halfAdder } from '../circuit-helpers.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => r.querySelector('.lbl').textContent));

uiTest('#4216 #8219 a circuit one row of the Design pane, its ICs its instances (#8223), their modules none; the Test Bench\'s Associate Source none of the bench\'s modules', E, async (page) => {
  await makeProject(env, { name: 'CircMods', start: 'circuit', top: '', files: {
    'src/disp.circ.json': JSON.stringify(circuitTemplate('seg7', { display: 'ca' }, { name: 'disp' }), null, 2),
    'src/half_adder.circ.json': JSON.stringify(halfAdder(), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircMods');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'half_adder'), [], { what: 'the rows' });
  // (a Circuit project's: no device row, an FPGA taking no circuit, #8042; each circuit's ICs under it, #8223)
  const want = ['CircMods', 'disp', 'U1 : SN74LS47', 'half_adder', 'U1 : SN74LS86', 'U2 : SN74LS08'];
  assert.deepEqual(await rows(page), want);
  assert.deepEqual((await rows(page)).filter((r) => /sn74/.test(r)), []);
  // the Test Bench's module to test: the circuits
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Test Bench');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'tb_disp');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Associate Source');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map((e) => e.lastChild.textContent.trim())),
    ['The bench\'s modules have no HDL test bench: Try it simulates them.']);
  assert.ok(!(await page.eval(() => window.Silinx.fileTree)).some((f) => /\.(vhd|v)$/.test(f)), 'no HDL file');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
