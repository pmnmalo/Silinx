// UI (#11532): two devices whose tops have one name, each one's constraints file checked against its own top as it is open and
// by its Check Syntax, a net of the other's top an error; Set as Top Module of the bench's module of that name, moved into the
// device asked: that device's top, the other's as it was. The MCP's check: test/mcp-constraints-devices.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const V = (a, y) => `module gate(input ${a}, output ${y});\n  assign ${y} = ${a};\nendmodule\n`;
const ucf = (a, y) => `NET "${a}" LOC = "P11";\nNET "${y}" LOC = "M5";\n`;

// a bench of two Basys2, aa and bb, their tops `tops`, with `files`
async function open(page, name, tops, files) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const file = `/api/projects/${name}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`));
  const parts = ['aa', 'bb'].map((label, k) => ({ id: `N${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, ...(tops[k] ? { module: tops[k] } : {}) }));
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), ...files })) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject(name);
}
const marks = (page) => page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => `${d.severity}:${d.line}: ${d.message}`));

uiTest('#11532 each device\'s constraints file against its own top: as it is open, by its Check Syntax; a net of the other\'s an error', () => env, async (page) => {
  await open(page, 'UcfTwo', ['gate', 'gate'], { 'aa/src/gate.v': V('a', 'y'), 'bb/src/gate.v': V('p', 'q'), 'aa/constraints/gate.ucf': ucf('a', 'y'), 'bb/constraints/gate.ucf': ucf('p', 'q') });
  for (const id of ['aa', 'bb']) {
    const f = `${id}/constraints/gate.ucf`;
    await page.eval(async (x) => { await window.SilinxApp.openFile(x); }, f);
    await page.waitFor((x) => window.Silinx.active?.path === x && window.Silinx.active.editor, [f], { what: f });
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
    await page.waitFor((x) => window.__console().includes(`Started : "Check Constraints" of ${x}`) && /Process "Check Constraints" (completed|failed)[^\n]*\s*$/.test(window.__console()), [f], { what: `${id}'s check` });
    assert.deepEqual(await marks(page), []);
  }
  const con = await page.consoleText();
  assert.equal(con.match(/Process "Check Constraints" completed successfully$/gm)?.length, 2, con);
  assert.deepEqual(con.split('\n').filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // (as it is typed: aa's net in bb's file)
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: 'NET "a" LOC = "L3";\n' }, userEvent: 'input' }); });
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().length > 0, [], { what: 'its mark' });
  assert.deepEqual(await marks(page), ['error:3: NET "a" does not exist in the top module \'gate\' (no port named \'a\')']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 90000 });

uiTest('#11308 Set as Top Module of the bench\'s module, moved into the device asked: that device\'s top, the other\'s own module of the name as it was', () => env, async (page) => {
  await open(page, 'TopMove', [null, null], { 'src/gate.v': V('a', 'y'), 'bb/src/gate.v': V('p', 'q') });
  await page.eval(() => { window.__set = import('/js/project-top-ui.js').then((m) => m.setTop('gate', false, null, 'src/gate.v')); });
  await page.waitDialog('Set as Top Module');
  await page.dialogButton('Move to aa');
  const tops = async () => JSON.parse(await env.server.api('GET', '/api/projects/TopMove/file?path=bench.circ.json')).parts.map((p) => [p.label, p.module ?? null]);
  for (let i = 0; i < 100 && (await tops())[0][1] !== 'gate'; i++) await new Promise((r) => setTimeout(r, 100));
  await page.eval(async () => { await window.__set; });
  assert.deepEqual(await tops(), [['aa', 'gate'], ['bb', null]]);
  const files = await page.eval(() => window.Silinx.fileTree.filter((f) => /gate\.v$/.test(f)).sort());
  assert.deepEqual(files, ['aa/src/gate.v', 'bb/src/gate.v']);
}, { timeout: 90000 });
