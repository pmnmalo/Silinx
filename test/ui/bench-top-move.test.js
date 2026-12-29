// UI (#11328): Set as Top Module of a module of the bench, moved into an FPGA when asked, another FPGA having a module of its
// name: the FPGA it is moved into has it as its top, said so, the other's top and file as they were, whichever device is
// first and whichever file is last in the project; an FPGA that has one of the name already: refused, no top changed. The
// exact console lines.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TYPE = { aa: 'fpga-basys3', cc: 'fpga-basys2' };
const gate = (op) => `module gate(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n`;
const top = 'module top(input a, input b, output y);\n  assign y = a & b;\nendmodule\n';
const tops = async (name) => Object.fromEntries(JSON.parse(await readWs(env, name, 'bench.circ.json')).parts.map((p) => [p.label, p.module]));
const gates = (page) => page.eval(() => window.SilinxApp.S.project.files.map((f) => f.path).filter((f) => /gate/.test(f)).sort());
const REFUSED = (order) => `ERROR: Set as Top Module: 'gate' is in no board's folder of the bench: with several devices on the bench the project's top is its bench, and an FPGA board's top module is a module of its folder; move it into ${order.join(' or ')} first (its row's Move to ▸ ${order.join(' or ')}; the MCP's move_module)`;

// a bench of the FPGAs `order`, each its `top`, the bench's own `gate`; `files` written after them, in their order
async function open(page, name, order, files) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const file = `/api/projects/${name}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const parts = order.map((label, k) => ({ id: `N${k + 1}`, type: TYPE[label], x: k * 400, y: 0, label, module: 'top' }));
  const all = [['bench.circ.json', JSON.stringify({ ...own, parts, wires: [] }, null, 2)], ...order.map((d) => [`${d}/src/top.v`, top]), ...files];
  for (const [f, text] of all) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject(name);
  await page.waitFor(() => document.querySelectorAll('#hier .row[data-module="top"]').length === 2, [], { what: 'the tops\' rows' });
}
// Set as Top Module of the bench's own gate, its question answered with `button`
async function setTop(page, button) {
  const i = await page.waitFor(() => { const k = [...document.querySelectorAll('#hier .row')].findIndex((r) => r.source?.file === 'src/gate.v'); return k < 0 ? null : { k }; }, [], { what: 'the bench\'s gate' });
  await page.click('#hier .row > .lbl', { index: i.k, button: 'right' });
  await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  await page.waitDialog('Set as Top Module');
  await page.dialogButton(button);
}
const said = async (page) => (await page.consoleText()).split('\n').filter((l) => /Set as Top Module|Move to|^(ERROR|WARNING)\b/.test(l));

for (const order of [['aa', 'cc'], ['cc', 'aa']]) {
  for (const last of [false, true]) {
    uiTest(`#11328 (${order.join(', ')}; the other's file ${last ? 'after' : 'before'} the bench's): the module moved into cc is its top, aa's as it was`, E, async (page) => {
      const name = `Move${order.join('')}${last ? 'L' : 'F'}`, other = ['aa/src/gate.v', gate('|')], bench = ['src/gate.v', gate('^')];
      await open(page, name, order, last ? [bench, other] : [other, bench]);
      await setTop(page, 'Move to cc');
      await page.waitConsole(/^Set as Top Module: 'gate' is now cc's top module/m);
      assert.deepEqual(await tops(name), { aa: 'top', cc: 'gate' });
      assert.deepEqual(await gates(page), ['aa/src/gate.v', 'cc/src/gate.v']);
      assert.deepEqual([await readWs(env, name, 'aa/src/gate.v'), await readWs(env, name, 'cc/src/gate.v')], [gate('|'), gate('^')]);
      assert.deepEqual(await said(page), [REFUSED(order), 'Move to cc: gate (src/gate.v → cc/src/gate.v).',
        "Set as Top Module: 'gate' is now cc's top module (the bench stays the project's top)."]);
    }, { timeout: 90000 });
  }
}

uiTest('#11328 the FPGA has a module of the name already: the move refused, its top not that one', E, async (page) => {
  const name = 'MoveTaken', order = ['aa', 'cc'];
  await open(page, name, order, [['src/gate.v', gate('^')], ['cc/src/gate.v', gate('|')]]);
  await setTop(page, 'Move to cc');
  await page.waitConsole(/^ERROR: Move to cc: /m);
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  assert.deepEqual(await tops(name), { aa: 'top', cc: 'top' });
  assert.deepEqual(await gates(page), ['cc/src/gate.v', 'src/gate.v']);
  assert.deepEqual(await said(page), [REFUSED(order), 'ERROR: Move to cc: cc/src/gate.v already exists: cc has a file of that name']);
}, { timeout: 90000 });
