// UI: New Source without the wizard (#2176): an FSM, an ASM chart and a Petri net start with an empty drawing and no
// ports, with no problem and nothing in the log as they open, the Errors tab not in front (#7540: the problem of an empty
// drawing listed once it is checked); the first state drawn becomes the initial state. The empty FSM and ASM chart are
// their modules' base all the same (#7839): their HDL file made (VHDL-93, Verilog), their rows' language badge from the
// start, "no states" a warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const DOC = '.doc:not([hidden])';
// New Source ▸ `type`, the name typed, Finish (its one panel, #7615): the drawing `id` open
async function create(page, type, name, id) {
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, type);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((i) => window.Silinx.active?.id === i, [id], { what: id });
}
const logProblems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t)));
const tab = (page) => page.eval(() => document.querySelector('#console-tabs .tab.active')?.dataset.page);
const diagRows = (page) => page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((r) => r.textContent));
const warnRows = (page) => page.eval(() => [...document.querySelectorAll('#console-warnings .diag')].map((r) => r.textContent));
// its Check (Validate) button clicked
const check = (page, label) => page.click(`${DOC} button`, { text: label });
// the Design pane's row of module `name`: its badges (the drawing's, its base, starred) and its file
const row = (page, name) => page.eval((n) => {
  const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === n);
  return r ? { badges: [...r.querySelectorAll('.badge')].map((b) => `${b.textContent}${b.classList.contains('base') ? '*' : ''}`), file: r.title.split('/').pop() } : null;
}, name);
const waitRow = (page, name, want) => page.waitFor((n, w) => {
  const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === n);
  return r && JSON.stringify([...r.querySelectorAll('.badge')].map((b) => `${b.textContent}${b.classList.contains('base') ? '*' : ''}`)) === JSON.stringify(w);
}, [name, want], { what: `${name}'s badges ${want}` });
const problems = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .asm-prob`)].map((li) => li.textContent), DOC);

uiTest('#2176 New Source without the wizard: the FSM empty, its first state drawn', E, async (page) => {
  await makeProject(env, { name: 'EmptyFsm' });
  await page.openProject('EmptyFsm');
  await create(page, 'Finite State Machine (FSM)', 'det', 'fsm:xc3s250e/src/det.fsm.json');
  const m = JSON.parse(await readWs(env, 'EmptyFsm', 'xc3s250e/src/det.fsm.json'));
  assert.deepEqual([m.name, m.states, m.transitions, m.inputs, m.outputs, m.initial], ['det', [], [], [], [], '']);
  // (its module all the same, #7839: its HDL file, its row's language badge from the start)
  // (and the gate-level Schematic of every state diagram's row, #4910)
  await waitRow(page, 'det', ['FSM*', 'Schematic', 'VHDL-93']);
  assert.deepEqual(await row(page, 'det'), { badges: ['FSM*', 'Schematic', 'VHDL-93'], file: 'det.fsm.json' });
  assert.equal(JSON.parse(await readWs(env, 'EmptyFsm', 'xc3s250e/src/det.fsm.json')).generatedFile, 'xc3s250e/src/det.vhd');
  assert.match(await readWs(env, 'EmptyFsm', 'xc3s250e/src/det.vhd'), /^entity det is\n {4}port \(\n {8}clk : in {2}std_logic;\n {8}rst : in {2}std_logic\n {4}\);\nend entity det;$/m);
  // (no problem as it opens, the Errors tab not in front, #7540; checked, its problem in the console's Errors, not in the
  // editor, #2737)
  await page.waitFor((d) => document.querySelector(`${d} .fsm-canvas`), [DOC], { what: 'the editor' });
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} .fsm-state`).length, DOC), 0);
  assert.deepEqual([await diagRows(page), await logProblems(page)], [[], []]);
  assert.notEqual(await tab(page), 'errors');
  await check(page, 'Check');
  // (a warning, #7839: its module made all the same; the Warnings tab in front)
  await page.waitFor(() => document.querySelectorAll('#console-warnings .diag').length === 1, [], { what: 'its problems' });
  assert.deepEqual([await warnRows(page), await diagRows(page)], [['WARNING:FSM - "xc3s250e/src/det.fsm.json": The diagram has no states: double-click the drawing to add one'], []]);
  assert.equal(await tab(page), 'warnings');
  assert.deepEqual(await problems(page), []);
  // the first state, double-clicked on the drawing
  await page.waitFor((d) => document.querySelector(`${d} .fsm-canvas`)?.getBoundingClientRect().width > 100, [DOC], { what: 'the drawing' });
  const c = await page.eval((d) => { const r = document.querySelector(`${d} .fsm-canvas`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, DOC);
  await page.dblclick(c);
  await page.waitForSelector(`${DOC} .fsm-inline`);
  await page.fill(`${DOC} .fsm-inline`, 'S0');
  await page.key('Enter');
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .fsm-name`)].some((t) => t.textContent === 'S0'), [DOC], { what: 'state S0' });
  assert.equal(await page.eval(() => window.Silinx.active.fsmEditor.getModel().initial), await page.eval(() => window.Silinx.active.fsmEditor.getModel().states[0].id));
  await page.waitFor(() => ![...document.querySelectorAll('#console-warnings .diag')].some((r) => /no states/.test(r.textContent)), [], { what: 'the problem gone' });
}, { timeout: 120000 });

uiTest('#2176 New Source without the wizard: the ASM chart empty, its first state box added', E, async (page) => {
  await makeProject(env, { name: 'EmptyAsm', preferredLanguage: 'verilog' });
  await page.openProject('EmptyAsm');
  await create(page, 'Algorithmic State Machine (ASM)', 'ctl', 'asm:xc3s250e/src/ctl.asm.json');
  const m = JSON.parse(await readWs(env, 'EmptyAsm', 'xc3s250e/src/ctl.asm.json'));
  assert.deepEqual([m.name, m.nodes, m.edges, m.inputs, m.outputs, m.initial], ['ctl', [], [], [], [], '']);
  // (its module all the same, in the project's Verilog, #7839)
  await waitRow(page, 'ctl', ['ASM*', 'Verilog']);
  assert.deepEqual(await row(page, 'ctl'), { badges: ['ASM*', 'Verilog'], file: 'ctl.asm.json' });
  assert.equal(JSON.parse(await readWs(env, 'EmptyAsm', 'xc3s250e/src/ctl.asm.json')).generatedFile, 'xc3s250e/src/ctl.v');
  assert.match(await readWs(env, 'EmptyAsm', 'xc3s250e/src/ctl.v'), /^module ctl \(\n {4}input {2}wire clk,\n {4}input {2}wire rst\n\);\n\nendmodule$/m);
  await page.waitForSelector(`${DOC} .asm-add`);
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} [data-node]`).length, DOC), 0);
  // (no problem as it opens, the Errors tab not in front, #7540; validated, its problems in the console's Errors, not in
  // the editor, #2730)
  await new Promise((r) => setTimeout(r, 1000));
  assert.deepEqual([await diagRows(page), await logProblems(page)], [[], []]);
  assert.notEqual(await tab(page), 'errors');
  await check(page, 'Validate');
  await page.waitFor(() => document.querySelectorAll('#console-warnings .diag').length === 1, [], { what: 'its problem' });
  assert.deepEqual([await warnRows(page), await diagRows(page)], [['WARNING:ASM - "xc3s250e/src/ctl.asm.json": The chart has no states'], []]);
  assert.deepEqual(await problems(page), []);
  // (the State tool, then a click on the drawing, #3971)
  await page.click(`${DOC} .asm-add`);
  await page.click(await page.eval((d) => { const r = document.querySelector(`${d} .asm-canvas`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, DOC));
  await page.waitFor((d) => document.querySelectorAll(`${d} [data-node]`).length === 1, [DOC], { what: 'the state box' });
  assert.equal(await page.eval(() => window.Silinx.active.asmEditor.getModel().nodes[0].type), 'state');
}, { timeout: 120000 });

uiTest('#2176 New Source without the wizard: the Petri net empty, with no problems', E, async (page) => {
  await makeProject(env, { name: 'EmptyPn' });
  await page.openProject('EmptyPn');
  await create(page, 'Petri Net', 'net', 'pn:xc3s250e/src/net.pn.json');
  const m = JSON.parse(await readWs(env, 'EmptyPn', 'xc3s250e/src/net.pn.json'));
  assert.deepEqual([m.name, m.places, m.transitions, m.arcs, m.inputs, m.outputs], ['net', [], [], [], [], []]);
  await page.waitFor((d) => /0 places · 0 transitions · 0 arcs/.test(document.querySelector(`${d} .petri-editor .asm-info`)?.textContent), [DOC], { what: 'an empty net' });
  assert.deepEqual(await logProblems(page), []);
}, { timeout: 120000 });
