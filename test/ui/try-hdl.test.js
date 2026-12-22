// UI (#9243): an HDL module's Try it in the code editor, in VHDL and in Verilog: one click opens the RTL schematic of the
// module at the cursor with Try it on, its inputs set in the panel, its outputs following; an edit not saved is saved first;
// a package, a test bench and a file with errors say why in the console, nothing opened; none on a constraints file; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const D = '.doc:not([hidden])', ED = `${D} .sch-editor`, BTN = `${D} .editor-bar .try-hdl-btn`;
const VHD = (name, op) => `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${name} is\n  port (a, b : in std_logic; y : out std_logic);\nend ${name};\n\narchitecture rtl of ${name} is\nbegin\n  y <= a ${op} b;\nend rtl;\n`;
const V = 'module v_or(input a, input b, output y);\n  assign y = a | b;\nendmodule\n\nmodule v_two(input a, input b, output y);\n  assign y = a ^ b;\nendmodule\n';
const S = 'xc3s250e/src';
const open = async (page, f) => {
  await page.eval((p) => window.SilinxApp.openFile(p), f);
  await page.waitFor((p) => window.Silinx.active?.id === `file:${p}` && !!window.Silinx.active.editor, [f], { what: f });
};
const trying = async (page, mod) => {
  await page.waitFor((m, ed) => window.Silinx.active?.id === `rtl:${m}` && document.querySelector(ed)?.classList.contains('sim-mode'), [mod, ED], { what: `${mod} tried`, timeout: 30000 });
};
const bit = (page, n) => page.click(`${ED} .se-simbar .fsm-bit[data-input="${n}"]`);
const y = (page) => page.eval(() => { const v = window.Silinx.active.viewer, d = v.getDoc(); return String(v.liveSim.portValue(d.ports.find((p) => p.name.toLowerCase() === 'y').id).v); });
const errors = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(ERROR|ERRO|WARNING|AVISO)/.test(l));

uiTest('#9243 the code editor\'s Try it: a VHDL and a Verilog module\'s RTL schematic opened, Try it on, the module at the cursor, an edit saved first; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryHdl', top: 'g_and', files: { [`${S}/g_and.vhd`]: VHD('g_and', 'and'), [`${S}/v_or.v`]: V } });
  await page.openProject('TryHdl');
  await open(page, `${S}/g_and.vhd`);
  assert.deepEqual(await page.eval((b) => { const e = document.querySelector(b); return [e.textContent, e.title]; }, BTN), ['Try it', 'Try it: open the RTL schematic of the module at the cursor and try it, its inputs set by hand']);
  await page.click(BTN);
  await trying(page, 'g_and');
  assert.equal(await y(page), '0');
  await bit(page, 'a'); assert.equal(await y(page), '0');
  await bit(page, 'b'); assert.equal(await y(page), '1');
  // an edit not saved yet: saved, the new function tried
  await open(page, `${S}/g_and.vhd`);
  await page.eval((t) => window.Silinx.active.editor.setValue(t), VHD('g_and', 'nor'));
  await page.click(BTN);
  await page.waitFor(() => window.Silinx.active?.id === 'rtl:g_and' && window.Silinx.active.viewer?.liveSim, [], { what: 'tried again', timeout: 30000 });
  assert.equal(await y(page), '1');
  // Verilog, the module at the cursor: the second, then the first; in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await open(page, `${S}/v_or.v`);
  await page.eval(() => window.Silinx.active.editor.setCursor({ line: 5, ch: 2 }));
  assert.deepEqual(await page.eval((b) => { const e = document.querySelector(b); return [e.textContent, e.title]; }, BTN), ['Experimentar', 'Experimentar: abrir o esquemático RTL do módulo onde está o cursor e experimentá-lo, com as entradas definidas à mão']);
  await page.click(BTN);
  await trying(page, 'v_two');
  await bit(page, 'a'); assert.equal(await y(page), '1');
  await bit(page, 'b'); assert.equal(await y(page), '0');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await open(page, `${S}/v_or.v`);
  await page.eval(() => window.Silinx.active.editor.setCursor({ line: 1, ch: 2 }));
  await page.click(BTN);
  await trying(page, 'v_or');
  await bit(page, 'a'); await bit(page, 'b'); assert.equal(await y(page), '1');
  assert.deepEqual(await errors(page), []);
}, { timeout: 120000 });

uiTest('#9243 the code editor\'s Try it refused: a package, a test bench; none on a constraints file; Portuguese', E, async (page) => {
  const pj = await makeProject(env, { name: 'TryHdlNo', top: 'g_and', files: { [`${S}/g_and.vhd`]: VHD('g_and', 'and'), [`${S}/p.vhd`]: 'package p is\n  constant N : integer := 3;\nend p;\n',
    [`${S}/top.ucf`]: '# none\n', [`${S}/tb.v`]: 'module tb;\n  reg a;\n  initial a = 0;\nendmodule\n' } });
  assert.ok(pj !== null);
  await page.openProject('TryHdlNo');
  await page.eval(async (f) => { const { S: s } = window.SilinxApp; const e = s.project.files.find((x) => x.path === f); e.role = 'sim'; await window.SilinxApp.saveProjectJson(); await window.SilinxApp.reloadProject(); }, `${S}/tb.v`);
  await open(page, `${S}/top.ucf`);
  assert.equal(await page.eval((b) => document.querySelector(b), BTN), null);
  const n0 = (await errors(page)).length;
  for (const f of ['p.vhd', 'tb.v']) {
    await open(page, `${S}/${f}`);
    await page.click(BTN);
    await page.waitFor((k) => window.Silinx.active?.path?.endsWith(k) && [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes(k === 'tb.v' ? 'tb is a test bench' : 'p.vhd has no module')), [f], { what: `${f} refused` });
  }
  assert.deepEqual((await errors(page)).slice(n0), ['ERROR: Try it: p.vhd has no module to try: a package, or a file with errors (Check Syntax says them)', 'ERROR: Try it: tb is a test bench: it is run by Simulate']);
  assert.equal(await page.eval(() => [...document.querySelectorAll('.doc')].length && !window.SilinxApp.findDoc('rtl:tb')), true);
  const pt = await page.eval(async () => { const { t } = await import('/js/i18n.js'), i = await import('/js/i18n.js'); i.setLanguage('pt'); const r = ['tb is a test bench: it is run by Simulate', 'p.vhd has no module to try: a package, or a file with errors (Check Syntax says them)'].map((x) => t(x)); i.setLanguage('en'); return r; });
  assert.deepEqual(pt, ['tb é uma bancada de teste: corre com Simular', 'p.vhd não tem módulo para experimentar: é um pacote ou um ficheiro com erros (Verificar Sintaxe di-los)']);
});
