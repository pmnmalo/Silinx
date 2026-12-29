// UI: the verification plan and Run Regression (#8704, web/js/verification-plan-ui.js, web/js/regression-run.js): the
// Simulation tab's menus offer them; the plan's items added (a directed one, a random one with its seeds), a wrong item
// refused beside its fields, the plan saved and its regression run (each check's line in the console, the plan's items
// done), verification.json and build/regression.json written; the plan shown again against its regression; an item
// removed; a failing bench reported; Portuguese. The engine's results: test/regression.test.js; the MCP's, the same
// functions: test/mcp-regression.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a random bench: its value the seed's (seed 1 odd, seed 2 even), a cover point each way
const TB_RAND = `module tb_rand;
  integer v;
  initial begin
    v = $urandom % 2;
    if (v == 0) $display("even"); // @cover even
    else $display("odd"); // @cover odd
    $finish;
  end
endmodule
`;
const P = 'VPlan';
// a menu item of a test bench's menu in the Simulation tab (`label`: in the page's language), its dialog `title` awaited
async function benchMenu(page, label, title) {
  const shown = () => page.eval(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length));
  if (!await shown()) await page.simulation();
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-panel .task-sim-bench .row')].some((r) => r.getClientRects().length && /tb_gates/.test(r.textContent)), [], { what: 'the test benches' });
  await page.rightClick('#task-sim-panel li.task-sim-bench[data-bench=tb_gates] > .row');
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: label });
  if (title) await page.waitDialog(title);
}
// the item editor's fields set (the topmost dialog's), selects by value
const setItem = (page, f) => page.eval((v) => {
  const d = [...document.querySelectorAll('.dlg-overlay')].at(-1);
  for (const [k, x] of Object.entries(v)) {
    const el = d.querySelector(`.vp-${k}`);
    el.value = x;
    el.dispatchEvent(new Event('change'));
  }
}, f);
const rows = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .vp-row')].map((r) => [...r.cells].map((c) => c.textContent)));

uiTest('#8704 the verification plan: items added, a wrong one refused, saved and its regression run; shown against it; an item removed; a failing bench; Portuguese', E, async (page) => {
  await makeProject(env, { name: P, template: 'gates-fpga', files: { 'basys2/sim/tb_rand.v': TB_RAND }, roles: { 'basys2/sim/tb_rand.v': 'sim' } });
  await page.openProject(P);
  await benchMenu(page, 'Verification Plan…', 'Verification Plan');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .vp-last').textContent), 'No regression run yet.');
  assert.deepEqual(await rows(page), []);
  // a directed item
  await page.click('.dlg-overlay .vp-add');
  await page.waitDialog('Add Plan Item');
  await setItem(page, { id: 'gates', module: 'gates', what: 'every gate\'s truth table', method: 'directed', bench: 'tb_gates' });
  assert.deepEqual(await page.eval(() => ['seeds', 'bench', 'proof'].map((k) => [...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector(`.vp-${k}`).style.display)), ['none', '', 'none'], 'a directed item: its bench, no seeds, no proof');
  await page.dialogButton('OK');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .vp-row').length === 1, [], { what: 'the item added' });
  // a random one with its seeds; first a wrong one, refused beside its fields
  await page.click('.dlg-overlay .vp-add');
  await page.waitDialog('Add Plan Item');
  await setItem(page, { id: 'gates', module: 'gates', what: 'both values', method: 'random', bench: 'tb_rand', seeds: '1, 0' });
  await page.dialogButton('OK');
  await page.waitFor(() => /another item has it/.test([...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector('.verify-error').textContent), [], { what: 'the id refused' });
  await setItem(page, { id: 'parity' });
  await page.dialogButton('OK');
  await page.waitFor(() => /seeds: whole numbers from 1 to 4294967295/.test([...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector('.verify-error').textContent), [], { what: 'the seed refused' });
  await setItem(page, { seeds: '1, 2' });
  await page.dialogButton('OK');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .vp-row').length === 2, [], { what: 'the second item' });
  assert.deepEqual(await rows(page), [['gates', 'gates', 'Directed', 'tb_gates', 'every gate\'s truth table', 'Not run'], ['parity', 'gates', 'Random', 'tb_rand, seeds 1, 2', 'both values', 'Not run']]);
  // saved and run
  await page.dialogButton('Save and Run Regression');
  await page.waitNoDialog();
  await page.waitConsole(/^Process "Run Regression" completed successfully$/m, { timeout: 120000 });
  const con = await page.consoleText();
  for (const l of ['Started : "Run Regression".', 'passed: tb_gates at 160 ns', 'passed: tb_rand (seed 1) at 0 ns', 'passed: tb_rand (seed 2) at 0 ns', 'The verification plan:',
    '  done: gates (gates, directed): its test bench passes', '  done: parity (gates, random): its test bench passes with 2 seeds, every cover point reached (2)',
    'Regression: 3 checks, 3 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done.']) assert.ok(con.split('\n').some((x) => x.startsWith(l)), `${l}\n${con}`);
  assert.ok(con.includes('Verification plan saved: 2 item(s) (verification.json).'));
  const plan = JSON.parse(await readWs(env, P, 'verification.json'));
  assert.deepEqual(plan, { version: 1, items: [{ id: 'gates', module: 'gates', what: 'every gate\'s truth table', method: 'directed', check: { bench: 'tb_gates' } },
    { id: 'parity', module: 'gates', what: 'both values', method: 'random', check: { bench: 'tb_rand', seeds: [1, 2] } }] });
  assert.deepEqual(JSON.parse(await readWs(env, P, 'build/regression.json')).counts, { passed: 3, failed: 0, timeout: 0, error: 0, done: 2, kept: 0 });
  // shown against its regression; an item removed
  await benchMenu(page, 'Verification Plan…', 'Verification Plan');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .vp-last').textContent), 'Last regression: 3 passed, 0 failed, 0 did not finish, 0 did not run.');
  assert.deepEqual((await rows(page)).map((r) => r[5]), ['Doneits test bench passes', 'Doneits test bench passes with 2 seeds, every cover point reached (2)']);
  await page.click('.dlg-overlay .vp-row');
  await page.click('.dlg-overlay .vp-remove');
  assert.deepEqual((await rows(page)).map((r) => r[0]), ['parity']);
  await page.dialogButton('Save');
  await page.waitNoDialog();
  await page.waitConsole(/^Verification plan saved: 1 item\(s\) \(verification\.json\)\.$/m);
  assert.deepEqual(JSON.parse(await readWs(env, P, 'verification.json')).items.map((i) => i.id), ['parity']);
  // the seed that misses a cover point: not done, in the console's warnings
  await page.eval(async (p) => (await import('/js/api.js')).api.writeFile(p, 'verification.json', JSON.stringify({ version: 1, items: [{ id: 'parity', module: 'gates', what: 'both values', method: 'random', check: { bench: 'tb_rand', seeds: [2] } }] })), P);
  await benchMenu(page, 'Run Regression');
  await page.waitConsole(/^Process "Run Regression" completed successfully with warnings$/m, { timeout: 120000 });
  assert.ok((await page.consoleText()).includes('  NOT DONE: parity (gates, random): cover point odd never reached'));
  // Portuguese
  const lang = (l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  try {
    await lang('pt');
    await benchMenu(page, 'Plano de Verificação…', 'Plano de Verificação');
    const text = await page.eval(() => document.querySelector('.dlg-overlay').textContent);
    for (const t of ['Última regressão: 2 passaram, 0 falharam, 0 não terminaram, 0 não foram executadas.', 'Por fazer', 'Guardar e Executar Regressão', 'Adicionar…']) assert.ok(text.includes(t), `${t}: ${text}`);
    await page.click('.dlg-overlay .vp-add');
    await page.waitDialog('Adicionar Item do Plano');
    assert.ok((await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].at(-1).textContent)).includes('O que é verificado:'));
    await page.dialogButton('Cancelar');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await lang('en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#9297 Run Regression is a process: one at a time, its project not closed nor switched, its result its own; Stop stops it, nothing kept', E, async (page) => {
  for (const name of ['RegOther', 'RegOne']) await makeProject(env, { name, template: 'gates-fpga' });
  await page.openProject('RegOne');
  const kept = (name) => readWs(env, name, 'build/regression.json').catch(() => null);
  const errors = async () => (await page.consoleText()).split('\n').filter((l) => /^ERROR/.test(l));
  // Stop, as the run starts; then once its last (its only) check has ended, before its result is kept: nothing kept
  // (the second one's place in the run by its check's line: two turns of the page's timers after it)
  for (const late of [false, true]) {
    assert.equal(await page.eval(async (l) => {
      const { regressionProcess } = await import('/js/regression-run.js'), { stopProcesses } = await import('/js/implement.js'), { onLogLine } = await import('/js/console.js');
      const off = onLogLine((line) => { if (l && line.startsWith('passed: tb_gates')) setTimeout(() => setTimeout(stopProcesses)); });
      try {
        const run = regressionProcess();
        if (!l) stopProcesses();
        return await run;
      } finally { off(); }
    }, late), null, late ? 'stopped after its last check' : 'stopped as it starts');
    assert.equal(await kept('RegOne'), null);
  }
  assert.equal((await page.consoleText()).split('\n').filter((l) => l === 'Process stopped by the user.').length, 2);
  assert.deepEqual(await errors(), []);
  // another run, another project opened and the project closed during the run: refused
  const r = await page.eval(async () => {
    const { regressionProcess } = await import('/js/regression-run.js');
    const run = regressionProcess(), second = await regressionProcess();
    await window.SilinxApp.openProject('RegOther');
    const opened = window.Silinx.project?.name;
    await window.SilinxApp.closeProject();
    const closed = window.Silinx.project?.name;
    const result = await run;
    return { second, opened, closed, passed: result.counts.passed, busy: window.Silinx.busy, job: window.Silinx.currentJob };
  });
  assert.deepEqual(r, { second: null, opened: 'RegOne', closed: 'RegOne', passed: 1, busy: false, job: null });
  assert.deepEqual(await errors(), ['ERROR: A process is already running (use Stop to cancel it)', 'ERROR: Open Project: A process is running: stop it (or wait for it to finish) first.',
    'ERROR: Close Project: A process is running: stop it (or wait for it to finish) first.']);
  assert.equal(JSON.parse(await kept('RegOne')).counts.passed, 1);
  assert.equal(await kept('RegOther'), null);
  // over: the other project opens
  await page.openProject('RegOther');
  assert.equal(await page.eval(() => window.Silinx.project.name), 'RegOther');
}, { timeout: 180000 });

uiTest('#11308 several devices with a test bench of one name: the regression runs each one\'s, an item\'s and an escape\'s Device asked; one device alone: not asked; Portuguese', E, async (page) => {
  const gate = (op) => `module gate(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n`;
  const TB = 'module tb;\n  reg a = 1, b = 0; wire y;\n  gate u (.a(a), .b(b), .y(y));\n  initial begin #10 if (y !== 1) $error("y is %b", y); $finish; end\nendmodule\n';
  await makeProject(env, { name: 'VPlanTwo', template: 'uart-two-fpga' });
  const file = '/api/projects/VPlanTwo/file?path=';
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const parts = ['aa', 'bb'].map((label, k) => ({ id: `N${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, module: 'gate' }));
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), 'aa/src/gate.v': gate('&'), 'bb/src/gate.v': gate('|'), 'aa/sim/tb.v': TB, 'bb/sim/tb.v': TB }))
    await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject('VPlanTwo');
  const open = () => page.eval(async () => { (await import('/js/verification-plan-ui.js')).verificationPlan(); });
  const top = (sel) => page.eval((s) => { const el = [...document.querySelectorAll('.dlg-overlay')].at(-1).querySelector(s); return el && [...el.options].map((o) => o.textContent); }, sel);
  await open();
  await page.waitDialog('Verification Plan');
  await page.click('.dlg-overlay .vp-add');
  await page.waitDialog('Add Plan Item');
  assert.deepEqual(await top('.vp-node'), ['(not said)', 'aa', 'bb', 'Bench', 'Library']);
  await setItem(page, { id: 'g', module: 'gate', what: 'its logic', method: 'directed', bench: 'tb', node: 'bb' });
  await page.dialogButton('OK');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .vp-row').length === 1, [], { what: 'the item added' });
  assert.deepEqual(await rows(page), [['g', 'gate (bb)', 'Directed', 'tb', 'its logic', 'Not run']]);
  await page.click('.dlg-overlay .ve-add');
  await page.waitDialog('Add Escape');
  assert.deepEqual(await top('.vp-node'), ['(not said)', 'aa', 'bb', 'Bench', 'Library']);
  await page.dialogButton('Cancel');
  await page.dialogButton('Save and Run Regression');
  await page.waitNoDialog();
  await page.waitConsole(/^Process "Run Regression" failed$/m, { timeout: 60000 });
  const con = (await page.consoleText()).split('\n');
  for (const l of ['FAILED: tb (aa) at 10 ns', 'passed: tb (bb) at 10 ns', '  done: g (gate, directed): its test bench passes', 'Regression: 2 checks, 1 passed, 1 failed, 0 did not finish, 0 did not run; the plan: 1 of 1 items done.'])
    assert.ok(con.some((x) => x.startsWith(l.replace('1 items', '1 item'))), `${l}\n${con.join('\n')}`);
  assert.deepEqual(JSON.parse(await readWs(env, 'VPlanTwo', 'verification.json')).items[0].node, 'bb');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await open();
  await page.waitDialog('Plano de Verificação');
  await page.click('.dlg-overlay .vp-add');
  await page.waitDialog('Adicionar Item do Plano');
  assert.deepEqual(await top('.vp-node'), ['(não indicado)', 'aa', 'bb', 'Bancada', 'Biblioteca']);
  assert.ok(await page.eval(() => [...document.querySelectorAll('.dlg-overlay')].at(-1).textContent.includes('Dispositivo:')));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
}, { timeout: 120000 });
