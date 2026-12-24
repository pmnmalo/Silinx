// UI (#6475): every family's constraints file checked as it is typed, as a UCF (core/constraints-diagnostics.js), its
// Check Syntax running Check Constraints (a PCF); a JSON and a TOML file checked as typed (core/data-check.js): their errors and
// warnings marked on their lines, their Check Syntax's lines exactly (Portuguese: Verificar Sintaxe). No error in the
// page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
const bar = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .btn')].filter((b) => !b.hidden).map((b) => b.textContent.trim()));
const marked = (page) => page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => `${d.severity}:${d.line}: ${d.message}`));
// (its header in English or, in Portuguese, translated, #9178)
const lastCheck = async (page) => { const t = await page.consoleText(); return t.slice(Math.max(t.lastIndexOf('Started : "Check Syntax'), t.lastIndexOf('Iniciado : "Verificar Sintaxe'))).split('\n').filter(Boolean).slice(1); };
const append = (page, text) => page.eval((x) => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: x }, userEvent: 'input' }); }, text);

uiTest('#6475 a JSON and a settings.toml checked as typed, their Check Syntax; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DataCheck', template: 'uart-zynq', files: { 'cfg/data.json': '{\n  "a": 1,\n  "a": 2,\n}\n', 'settings.toml': 'CIRCUITPY_WEB_API_PORT = 80\n' } });
  await page.openProject('DataCheck');
  await page.showMessages();
  // the JSON: its error and its warning marked; Check Syntax's lines
  await open(page, 'cfg/data.json');
  assert.deepEqual(await bar(page), ['Check Syntax']);
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().length === 2, [], { what: 'the JSON\'s marks', timeout: 8000 });
  assert.deepEqual(await marked(page), ["error:4: a ',' before '}': JSON has no trailing comma", "warning:3: the key 'a' set twice (first at line 2): the last one is read"]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Verificar Sintaxe' });
    await page.waitConsole(/Processo "Verificar Sintaxe" falhou \(1 erro\(s\), 1 aviso\(s\)\)$/);   // (the process's result in Portuguese, #9178)
    assert.deepEqual(await lastCheck(page), ['Analyzing JSON file "cfg/data.json"',
      'ERROR:SilinxData - "cfg/data.json" Line 4: a \',\' before \'}\': JSON has no trailing comma',
      'WARNING:SilinxData - "cfg/data.json" Line 3: the key \'a\' set twice (first at line 2): the last one is read',
      'Processo "Verificar Sintaxe" falhou (1 erro(s), 1 aviso(s))']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // the settings.toml: clean; a table added, its warning marked as typed
  await open(page, 'settings.toml');
  assert.deepEqual(await marked(page), []);
  await append(page, '[extra]\nk = 1\n');
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().length === 1, [], { what: 'the TOML\'s warning', timeout: 8000 });
  assert.deepEqual(await marked(page), ['warning:2: CircuitPython reads only the keys before the first table: those under [extra] are not read']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

const BLINK = 'module blink(input clk, input [1:0] btn_n, output [1:0] led_n);\n  assign led_n = btn_n ^ {2{clk}};\nendmodule\n';
const UP5K = { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' };

uiTest('#6475 a PCF checked as typed, as a UCF: a port that is not the top\'s marked; its Check Syntax', E, async (page) => {
  await makeProject(env, { name: 'PcfCheck', board: 'icebreaker', device: UP5K, top: 'blink', constraints: 'icebreaker/blink.pcf', files: { 'icebreaker/src/blink.v': BLINK, 'icebreaker/blink.pcf': 'set_io clk 35\n' } });
  await page.openProject('PcfCheck');
  await page.showMessages();
  await open(page, 'icebreaker/blink.pcf');
  assert.deepEqual(await bar(page), ['Templates ▾', 'Check Syntax']);   // (its own Language Templates, #6532)
  assert.equal(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].at(-1).textContent), 'PCF');
  await append(page, 'set_io no_such_port 11\n');
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().some((d) => /the top has no such port/.test(d.message)), [], { what: 'the PCF\'s mark', timeout: 8000 });
  assert.ok((await marked(page)).includes('warning:2: set_io no_such_port: the top has no such port'), (await marked(page)).join(' | '));
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Constraints" (completed successfully|failed)[^\n]*$/);
  assert.match(await page.consoleText(), /set_io no_such_port: the top has no such port/);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#10335 a UCF with an output on an input-only pin: the error marked as typed and in Check Constraints', E, async (page) => {
  await makeProject(env, { name: 'InputOnly', board: 'nexys2', device: { family: 'spartan3e', part: 'xc3s1200e', package: 'fg320', speed: '-4' }, top: 'inv', constraints: 'nexys2/inv.ucf',
    files: { 'nexys2/src/inv.v': 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n', 'nexys2/inv.ucf': 'NET "a" LOC = "G18" ;\n' } });
  await page.openProject('InputOnly');
  await page.showMessages();
  await open(page, 'nexys2/inv.ucf');
  await append(page, 'NET "y" LOC = "R4" ;\n');
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().some((d) => /input-only pin/.test(d.message)), [], { what: 'the UCF\'s mark', timeout: 8000 });
  assert.ok((await marked(page)).includes('error:2: y is an output and R4 is an input-only pin'), (await marked(page)).join(' | '));
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Constraints" failed \(1 error\(s\)[^\n]*$/);
  assert.match(await page.consoleText(), /ERROR:ConstraintSystem - "nexys2\/inv\.ucf" Line 2: y is an output and R4 is an input-only pin/);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
