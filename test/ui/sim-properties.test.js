// UI: a test bench's Simulation Properties (#8695, web/js/sim-properties.js): its menu in the Simulation tab offers them,
// the random seed given and kept in silinx.json, New Seed, a bad seed refused in the console, Simulate Behavioral Model
// run with it (the console's `Random seed: N`), the seed cleared; the dialog in Portuguese. The values the seed gives:
// test/mcp-hdl-debug.test.js (the MCP's simulate, the same function). Its plusargs (#9118): kept, the run with them
// ($test$plusargs and $value$plusargs read them, the console's `Plusargs: …`), one with no + refused, cleared.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TB = 'module tbr;\n  integer k;\n  initial begin\n    for (k = 0; k < 4; k = k + 1) $display("%0d", $urandom % 1000);\n    $finish;\n  end\nendmodule\n';
const json = async () => JSON.parse(await readWs(env, 'SimSeed', 'silinx.json'));
// the Simulation Properties, opened from a test bench's menu in the Simulation tab (`label`: the item in the page's language)
async function properties(page, label = 'Simulation Properties…', title = 'Simulation Properties') {
  const shown = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length));
  if (!await shown()) await page.simulation();
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length && /tbr/.test(r.textContent)), [], { what: 'the test benches' });
  await page.rightClick('#task-sim-panel li.task-sim-bench[data-bench=tbr] > .row');
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: label });
  await page.waitDialog(title);
}

uiTest('#8695 a test bench\'s Simulation Properties: the random seed kept, New Seed, a bad one refused, the run with it, cleared; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SimSeed', template: 'blinky-fpga', files: { 'basys2/sim/tbr.v': TB }, roles: { 'basys2/sim/tbr.v': 'sim' } });
  await page.openProject('SimSeed');
  await properties(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .sim-seed').value), '');
  await page.click('.dlg-overlay .btn', { text: 'New Seed' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .sim-seed').value), /^[1-9]\d*$/);
  await page.fill('.dlg-overlay .sim-seed', '77');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitConsole(/^Simulation Properties: random seed 77\.$/m);
  assert.equal((await json()).system.simulate.seed, 77);
  // (the run with it: its first line; the test bench's row clicked simulates it)
  await page.click('#task-sim-panel li.task-sim-bench[data-bench=tbr] > .row > .lbl');
  await page.waitConsole(/^Random seed: 77$/m, { timeout: 60000 });
  // (SSim closed: the Simulation tab's test benches again)
  await page.waitFor(() => !!window.SilinxApp.findDoc('isim:tbr'), [], { what: 'SSim open' });
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tbr'), { force: true }));
  // a bad seed: refused, the seed as it was
  await properties(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .sim-seed').value), '77');
  await page.fill('.dlg-overlay .sim-seed', '0');
  await page.dialogButton('OK');
  await page.waitConsole(/Simulation Properties: seed: a whole number from 1 to 4294967295 \(none: the simulator's own\)/);
  assert.equal((await json()).system.simulate.seed, 77);
  // cleared: none, silinx.json without it
  await properties(page);
  await page.fill('.dlg-overlay .sim-seed', '');
  await page.dialogButton('OK');
  await page.waitConsole(/^Simulation Properties: no random seed\.$/m);
  assert.equal((await json()).system, undefined);
  // Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  try {
    await lang('pt');
    await properties(page, 'Propriedades da Simulação…', 'Propriedades da Simulação');
    assert.ok((await page.eval(() => document.querySelector('.dlg-overlay').textContent)).includes('Semente aleatória:'));
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });

const PLUS = 'module tbr;\n  int n;\n  initial begin\n    if ($value$plusargs("N=%d", n)) $display("n=%0d", n);\n    $display("debug %0d", $test$plusargs("DEBUG"));\n    $finish;\n  end\nendmodule\n';
const jsonOf = async (name) => JSON.parse(await readWs(env, name, 'silinx.json'));
uiTest('#9118 a test bench\'s Simulation Properties: its plusargs kept, the run with them, one with no + refused, cleared; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SimPlus', template: 'blinky-fpga', files: { 'basys2/sim/tbr.v': PLUS }, roles: { 'basys2/sim/tbr.v': 'sim' } });
  await page.openProject('SimPlus');
  await properties(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .sim-plusargs').value), '');
  await page.fill('.dlg-overlay .sim-plusargs', '+N=42   +DEBUG');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitConsole(/^Simulation Properties: plusargs \+N=42 \+DEBUG\.$/m);
  assert.equal((await jsonOf('SimPlus')).system.simulate.plusargs, '+N=42 +DEBUG');
  // (the run with them)
  await page.click('#task-sim-panel li.task-sim-bench[data-bench=tbr] > .row > .lbl');
  await page.waitConsole(/^Plusargs: \+N=42 \+DEBUG$/m, { timeout: 60000 });
  await page.waitConsole(/^n=42$/m);
  await page.waitConsole(/^debug 1$/m);
  await page.waitFor(() => !!window.SilinxApp.findDoc('isim:tbr'), [], { what: 'SSim open' });
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tbr'), { force: true }));
  // one with no +: refused, as they were
  await properties(page);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .sim-plusargs').value), '+N=42 +DEBUG');
  await page.fill('.dlg-overlay .sim-plusargs', 'N=1');
  await page.dialogButton('OK');
  await page.waitConsole(/Simulation Properties: plusargs: each begins with \+ and a name \(N=1\)/);
  assert.equal((await jsonOf('SimPlus')).system.simulate.plusargs, '+N=42 +DEBUG');
  // cleared
  await properties(page);
  await page.fill('.dlg-overlay .sim-plusargs', '');
  await page.dialogButton('OK');
  await page.waitConsole(/^Simulation Properties: no plusargs\.$/m);
  assert.equal((await jsonOf('SimPlus')).system, undefined);
  // Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  try {
    await lang('pt');
    await properties(page, 'Propriedades da Simulação…', 'Propriedades da Simulação');
    assert.ok((await page.eval(() => document.querySelector('.dlg-overlay').textContent)).includes('$test$plusargs e $value$plusargs leem-nos'));
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
