// UI (#6476): a System's FPGA node's constraints file (the uart-zynq example's zybo/leds.xdc) checked as it is typed
// against its node's top, board and device, as Check Constraints and the MCP's check_constraints check it: a port that is
// not the node's top's marked; the top's ports completed; its toolbar's Check Syntax the node's too. No error in the
// page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const marked = (page) => page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => `${d.severity}:${d.line}: ${d.message}`));

uiTest('#6476 a System\'s FPGA node\'s XDC checked as typed against its node\'s top; its ports completed; its Check Syntax', E, async (page) => {
  await makeProject(env, { name: 'NodeXdc', template: 'uart-zynq' });
  await page.openProject('NodeXdc');
  await page.showMessages();
  await page.eval((f) => window.SilinxApp.openFile(f), 'zybo/leds.xdc');
  await page.waitFor(() => window.Silinx.active?.id === 'file:zybo/leds.xdc' && window.Silinx.active.editor);
  const n = await page.eval(() => window.Silinx.active.editor.getValue().split('\n').length);
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: 'set_property PACKAGE_PIN T16 [get_ports no_such_port]\n' }, userEvent: 'input' }); });
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().some((d) => /no_such_port/.test(d.message)), [], { what: 'the port\'s mark', timeout: 10000 });
  assert.ok((await marked(page)).includes(`warning:${n}: get_ports no_such_port: the top has no such port`), (await marked(page)).join(' | '));
  // the node's top's ports completed (leds' led)
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
  await page.type('le');
  await page.waitForSelector('.doc:not([hidden]) .cm-tooltip-autocomplete li', { timeout: 8000 });
  assert.ok(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .cm-tooltip-autocomplete li')].some((li) => li.querySelector('.xl-hint-kind')?.textContent === 'P' && /^led/.test(li.querySelector('.cm-completionLabel').textContent))));
  // its Check Syntax: Check Constraints against the node's top
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length - 2, to: v.state.doc.length } }); });
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Constraints" (completed successfully|failed)[^\n]*$/);
  assert.match(await page.consoleText(), /get_ports no_such_port: the top has no such port/);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
