// UI: Mutation Check… (#8707, web/js/mutation-run.js): a test bench's menu in the Simulation tab offers it; its dialog
// names the bench and the module it tests by default, then runs it, its report in the console (each survivor a
// warning, the score, the process completed with warnings); a weak bench warned of; a plan item's least mutation score
// (the item editor's field), its regression's verdict by it, its survivors under it; Portuguese. The engine's results:
// test/mutation.test.js; the MCP's, the same functions: test/mcp-mutation.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const P = 'MutCheck';
// a bench that runs the design and checks nothing
const TB_RUN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb_run is end tb_run;
architecture sim of tb_run is
  signal sw : std_logic_vector(3 downto 0) := "0000";
  signal led : std_logic_vector(1 downto 0);
begin
  uut: entity work.gates port map (sw => sw, led => led);
  process begin
    for k in 0 to 15 loop sw <= std_logic_vector(to_unsigned(k, 4)); wait for 10 ns; end loop;
    report "Simulation finished OK";
    wait;
  end process;
end sim;
`;
// a menu item of the bench's menu in the Simulation tab (`label`: in the page's language), its dialog `title` awaited
async function benchMenu(page, bench, label, title) {
  const shown = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length));
  if (!await shown()) await page.simulation();
  await page.waitFor((b) => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length && r.textContent.includes(b)), [bench], { what: 'the test benches' });
  await page.rightClick(`#task-sim-panel li.task-sim-bench[data-bench=${bench}] > .row`);
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: label });
  if (title) await page.waitDialog(title);
}
const top = (page, sel) => page.eval((s) => [...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector(s)?.value, sel);
const set = (page, f) => page.eval((v) => {
  const d = [...document.querySelectorAll('.dlg-overlay')].at(-1);
  for (const [k, x] of Object.entries(v)) { const el = d.querySelector(k); el.value = x; el.dispatchEvent(new Event('change')); }
}, f);
const SURVIVORS = ['  survived: basys2/src/gates.vhd:52: and → or (operator)', '  survived: basys2/src/gates.vhd:53: and → or (operator)', '  survived: basys2/src/gates.vhd:54: and → or (operator)'];

uiTest('#8707 Mutation Check…: the module the bench tests, its report in the console; a weak bench; a plan item\'s least mutation score; Portuguese', E, async (page) => {
  await makeProject(env, { name: P, template: 'gates-fpga', files: { 'basys2/sim/tb_run.vhd': TB_RUN }, roles: { 'basys2/sim/tb_run.vhd': 'sim' } });
  await page.openProject(P);
  await benchMenu(page, 'tb_gates', 'Mutation Check…', 'Mutation Check');
  assert.deepEqual([await top(page, '.mu-module'), await top(page, '.mu-max')], ['gates', '100'], 'the module the bench tests; 100 at most');
  await page.dialogButton('Run');
  await page.waitNoDialog();
  await page.waitConsole(/^Process "Mutation Check" completed successfully with warnings$/m, { timeout: 120000 });
  let con = (await page.consoleText()).split('\n');
  const from = con.lastIndexOf('Started : "Mutation Check".');
  assert.deepEqual(con.slice(from, from + 7), ['Started : "Mutation Check".', ...SURVIVORS, 'Mutation check of gates by tb_gates: 33 of 36 mutants killed (92%).',
    'WARNING: 3 mutants survived: tb_gates does not check what they change (or they are equivalent to the design).', 'Process "Mutation Check" completed successfully with warnings']);
  // a weak bench, its count asked
  await benchMenu(page, 'tb_run', 'Mutation Check…', 'Mutation Check');
  await set(page, { '.mu-max': '6' });
  await page.dialogButton('Run');
  await page.waitNoDialog();
  await page.waitConsole(/^WARNING: tb_run is weak: it kills no mutant of gates\.$/m, { timeout: 120000 });
  con = (await page.consoleText()).split('\n');
  assert.ok(con.includes('Mutation check of gates by tb_run: 0 of 6 mutants killed (0%) (6 of its 36, spread over it).'), con.join('\n'));
  // a plan item's least mutation score: above tb_gates's, not done, its survivors under it
  await benchMenu(page, 'tb_gates', 'Verification Plan…', 'Verification Plan');
  await page.click('.dlg-overlay .vp-add');
  await page.waitDialog('Add Plan Item');
  await set(page, { '.vp-id': 'gates', '.vp-module': 'gates', '.vp-what': 'every gate', '.vp-method': 'directed', '.vp-bench': 'tb_gates', '.vp-mutation': '101' });
  await page.dialogButton('OK');
  await page.waitFor(() => /mutation: the least mutation score, 0 to 100 \(%\)/.test([...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector('.verify-error').textContent), [], { what: 'the score refused' });
  await set(page, { '.vp-mutation': '95' });
  await page.dialogButton('OK');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .vp-row').length === 1, [], { what: 'the item added' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .vp-row').cells[3].textContent), 'tb_gates, mutation ≥ 95%');
  await page.dialogButton('Save and Run Regression');
  await page.waitNoDialog();
  await page.waitConsole(/^Process "Run Regression" completed successfully with warnings$/m, { timeout: 120000 });
  con = (await page.consoleText()).split('\n');
  const at = con.indexOf('  NOT DONE: gates (gates, directed): mutation score 92%, at least 95% wanted (33 of 36 mutants killed)');
  assert.ok(at > 0, con.join('\n'));
  assert.deepEqual(con.slice(at + 1, at + 4), SURVIVORS.map((l) => `  ${l}`));
  assert.deepEqual(JSON.parse(await readWs(env, P, 'verification.json')).items[0].check, { bench: 'tb_gates', mutation: 95 });
  // Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  try {
    await lang('pt');
    await benchMenu(page, 'tb_gates', 'Verificação por Mutação…', 'Verificação por Mutação');
    const text = await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].at(-1).textContent);
    for (const t of ['Mutantes, no máximo:', 'Cada mutante é uma pequena alteração ao módulo']) assert.ok(text.includes(t), `${t}: ${text}`);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
