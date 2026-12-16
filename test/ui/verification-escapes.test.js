// UI: the verification plan's escapes (#8704, web/js/verification-escapes-ui.js): an escape added in the Verification
// Plan dialog (a wrong date refused beside its fields), saved and its test run by the regression (kept in the console and
// build/regression.json), shown Kept against it; the bug back (its test failing): BACK, the process failed; removed;
// Portuguese. The engine's results: test/regression.test.js; the MCP's: test/mcp-regression.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const P = 'VEsc';
// a test bench that keeps the escape's case: 3 is prime, its LED on (`want` 0: a wrong expectation, the bug "back")
const TB = (want) => `module tb_three;
  reg [3:0] sw = 4'b0011;
  wire [1:0] led;
  gates uut (.sw(sw), .led(led));
  initial begin
    #10 if (led[0] !== 1'b${want}) $error("3 shown as %b", led[0]);
    $display("TEST PASSED");
  end
endmodule
`;
async function planDialog(page, label = 'Verification Plan…', title = 'Verification Plan') {
  const shown = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length));
  if (!await shown()) await page.simulation();
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length && /tb_gates/.test(r.textContent)), [], { what: 'the test benches' });
  await page.rightClick('#task-sim-panel li.task-sim-bench[data-bench=tb_gates] > .row');
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: label });
  await page.waitDialog(title);
}
const setFields = (page, f) => page.eval((v) => {
  const d = [...document.querySelectorAll('.dlg-overlay')].at(-1);
  for (const [k, x] of Object.entries(v)) { const el = d.querySelector(`.ve-${k}`); el.value = x; el.dispatchEvent(new Event('change')); }
}, f);
const rows = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .ve-row')].map((r) => [...r.cells].map((c) => c.textContent)));

uiTest('#8704 an escape: added (a wrong date refused), its test run by the regression, Kept; the bug back; removed; Portuguese', E, async (page) => {
  await makeProject(env, { name: P, template: 'gates-fpga', files: { 'basys2/sim/tb_three.v': TB('1') }, roles: { 'basys2/sim/tb_three.v': 'sim' } });
  await page.openProject(P);
  await planDialog(page);
  assert.deepEqual(await rows(page), []);
  await page.click('.dlg-overlay .ve-add');
  await page.waitDialog('Add Escape');
  assert.match(await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector('.ve-date').value), /^\d{4}-\d\d-\d\d$/, 'today by default');
  await setFields(page, { id: 'three', module: 'gates', seen: 'LD0 stayed off for 3', foundBy: 'teacher', date: '2026-02-30', cause: 'a product term of the sum missed 3', test: 'tb_three' });
  await page.dialogButton('OK');
  await page.waitFor(() => /date: when it was found, YYYY-MM-DD/.test([...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector('.verify-error').textContent), [], { what: 'the date refused' });
  await setFields(page, { date: '2026-12-10' });
  await page.dialogButton('OK');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .ve-row').length === 1, [], { what: 'the escape added' });
  assert.deepEqual(await rows(page), [['three', 'gates', 'By a teacher2026-12-10', 'LD0 stayed off for 3a product term of the sum missed 3', 'tb_three', 'Not run']]);
  await page.dialogButton('Save and Run Regression');
  await page.waitNoDialog();
  await page.waitConsole(/^Process "Run Regression" (completed|failed)/m, { timeout: 120000 });
  const con = (await page.consoleText()).split('\n');
  assert.ok(con.some((l) => l.startsWith('passed: tb_three at 10 ns')), con.join('\n'));
  assert.ok(con.includes('Verification plan saved: 0 item(s), 1 escape(s) (verification.json).'), con.join('\n'));
  assert.ok(con.includes('The escapes:'));
  assert.ok(con.includes('  kept: three (gates, found by a teacher on 2026-12-10): its test passes'), con.join('\n'));
  assert.ok(con.includes('Process "Run Regression" completed successfully'));
  assert.deepEqual(JSON.parse(await readWs(env, P, 'verification.json')).escapes, [{ id: 'three', module: 'gates', seen: 'LD0 stayed off for 3', foundBy: 'teacher', date: '2026-12-10', cause: 'a product term of the sum missed 3', test: 'tb_three' }]);
  assert.deepEqual(JSON.parse(await readWs(env, P, 'build/regression.json')).escapes.map((e) => [e.id, e.kept]), [['three', true]]);
  // the bug back: its test fails
  await page.eval(async (a) => (await import('/js/api.js')).api.writeFile(a[0], 'basys2/sim/tb_three.v', a[1]), [P, TB('0')]);
  await page.eval(() => window.SilinxApp.reloadProject());
  await page.rightClick('#task-sim-panel li.task-sim-bench[data-bench=tb_gates] > .row');
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Run Regression' });
  await page.waitFor(() => window.__console().split('\n').includes('  BACK: three (gates, found by a teacher on 2026-12-10): tb_three FAILED'), [], { what: 'the escape back', timeout: 120000 });
  await page.waitConsole(/^Process "Run Regression" failed$/m);
  // shown against it; removed
  await planDialog(page);
  assert.equal((await rows(page))[0][5], 'Back');
  await page.click('.dlg-overlay .ve-row');
  await page.click('.dlg-overlay .ve-remove');
  assert.deepEqual(await rows(page), []);
  await page.dialogButton('Save');
  await page.waitNoDialog();
  await page.waitConsole(/^Verification plan saved: 0 item\(s\) \(verification\.json\)\.$/m);
  assert.equal(JSON.parse(await readWs(env, P, 'verification.json')).escapes, undefined);
  // Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  try {
    await lang('pt');
    await planDialog(page, 'Plano de Verificação…', 'Plano de Verificação');
    assert.ok((await page.eval(() => document.querySelector('.dlg-overlay').textContent)).includes('Escapes (erros encontrados tarde, cada um guardado por um teste)'));
    await page.click('.dlg-overlay .ve-add');
    await page.waitDialog('Adicionar Escape');
    const text = await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].at(-1).textContent);
    for (const t of ['O que foi visto:', 'Causa:', 'Por um professor']) assert.ok(text.includes(t), `${t}: ${text}`);
    await page.dialogButton('Cancelar');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
