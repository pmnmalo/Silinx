// UI: every module of a project is a part of the Circuit editor (#6839, core/circuit-modules.js). Its Parts panel's first
// group, Project modules, a row a module, its tip naming its file; a click on one its placing tool. A circuit holding one:
// the module drawn as a chip of its own, its Check with no warning, Try it running it (its outputs its module's). In
// Portuguese, Módulos do projeto. No console warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';

const INC2 = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n\nentity inc2 is\n  port (a : in std_logic_vector(1 downto 0); y : out std_logic_vector(1 downto 0); c : out std_logic);\nend entity;\n\narchitecture r of inc2 is\nbegin\n  y <= std_logic_vector(unsigned(a) + 1);\n  c <= a(1) and a(0);\nend architecture;\n';
// the module's part U1; switches a1, a0 on its inputs; LEDs y1, y0, c on its outputs (test/module-parts.test.js's)
const LAB = { format: 'silinx-circuit', version: 1, name: 'lab', lang: 'vhdl', parts: [{ id: 'P1', type: 'supply', x: 0, y: 0 }, { id: 'U1', type: 'module:inc2', x: 20, y: 20 },
  { id: 'S1', type: 'logic-switch', x: 10, y: 30, label: 'a1' }, { id: 'S2', type: 'logic-switch', x: 10, y: 34, label: 'a0' },
  { id: 'D1', type: 'led', x: 30, y: 5, label: 'y1' }, { id: 'D2', type: 'led', x: 34, y: 5, label: 'y0' }, { id: 'D3', type: 'led', x: 38, y: 5, label: 'c' }],
wires: [{ id: 'w1', points: [[10, 30], [20, 30], [20, 20]] }, { id: 'w2', points: [[10, 34], [21, 34], [21, 20]] },
  { id: 'w3', points: [[20, 17], [20, 5], [30, 5]] }, { id: 'w4', points: [[21, 17], [21, 8], [34, 8], [34, 5]] }, { id: 'w5', points: [[22, 17], [22, 10], [38, 10], [38, 5]] },
  { id: 'k1', points: [[31, 5], [31, 1], [0, 1]] }, { id: 'k2', points: [[35, 5], [0, 1]] }, { id: 'k3', points: [[39, 5], [0, 1]] }] };
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const modulesGroup = (page) => page.eval((ed) => {
  const title = [...document.querySelectorAll(`${ed} .circ-lib-title`)][0];
  return [title?.textContent, [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="Project modules"]`)].map((b) => [b.dataset.part, b.textContent.trim(), b.getAttribute('title')])];
}, ED);

// (the page's first circuit: the live models, not of its start-up, there before its Check, #9844; test/circuit-check-first.test.js's module)
uiTest('#9844 the first circuit the page opens, its Check: a module\'s chip that cannot run in Try it, the exact warning', E, async (page) => {
  await makeProject(env, { name: 'CheckFirst', files: { 'xc3s250e/src/stops.v': 'module stops (input a, output y);\n  assign y = ~a;\n  initial $finish;\nendmodule\n',
    'src/fc.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'fc', lang: 'verilog', parts: [{ id: 'U1', type: 'module:stops', x: 20, y: 20 }], wires: [] }, null, 2) } });
  await page.openProject('CheckFirst');
  await page.eval(() => window.SilinxApp.openFile('src/fc.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor && document.querySelector('.doc:not([hidden]) .circuit-editor .circ-lib-part[data-part="module:stops"]'), [], { what: 'the module\'s part in the panel' });
  await page.click(`${ED} .circ-check`);
  await page.waitConsole(/completed successfully with 1 warning/);
  assert.deepEqual(await problems(page), ['WARNING: U1 (stops): its module stops cannot run in Try it: its simulation stopped (finish)']);
});

uiTest('#6839 a project\'s modules in the Parts panel, a circuit holding one: drawn, checked with no warning, Try it running it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ModParts', files: { 'xc3s250e/src/inc2.vhd': INC2, 'src/lab.circ.json': JSON.stringify(LAB, null, 2) } });
  await page.openProject('ModParts');
  await page.eval(() => window.SilinxApp.openFile('src/lab.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor && document.querySelector('.doc:not([hidden]) .circuit-editor .circ-lib-part[data-part="module:inc2"]'), [], { what: 'the module\'s part in the panel' });
  // (the first group, its rows the project's modules: lab's own one too, inc2's)
  const [title, rows] = await modulesGroup(page);
  assert.match(title, /^Project modules \(\d+\)$/);
  assert.deepEqual(rows.find((r) => r[0] === 'module:inc2'), ['module:inc2', 'inc2', 'inc2, the project\'s module (xc3s250e/src/inc2.vhd): click it, then the drawing (Esc: done)']);
  // (a click: its placing tool)
  await page.click(`${ED} .circ-lib-part[data-part="module:inc2"]`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="module:inc2"]`)?.classList.contains('active'), [ED], { what: 'its placing tool' });
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  // (drawn: its body, its name; its pins a bit each)
  assert.match(await page.eval((ed) => document.querySelector(`${ed} [data-id="U1"] title`)?.textContent ?? '', ED), /^U1 {2}inc2: its module inc2$/);
  // (its Check: no warning)
  await page.click(`${ED} .circ-check`);
  await page.waitConsole(/Check Circuit|Verificar circuito|completed successfully(?! with)/);
  assert.deepEqual(await problems(page), []);
  // (Try it: the module run, its outputs y = a + 1, c on 3)
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor(() => !!window.Silinx.active.circuitEditor.sim(), [], { what: 'Try it' });
  const outs = await page.eval(async () => {
    const sim = window.Silinx.active.circuitEditor.sim(), got = [];
    for (const [a1, a0] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { sim.set('S1', !!a1); sim.set('S2', !!a0); sim.run(); const o = sim.outputs(); got.push(`${o.y1}${o.y0}${o.c}`); }
    return got;
  });
  assert.deepEqual(outs, ['010', '100', '110', '001']);
  await page.click(`${ED} .circ-sim-btn`);
  // (in Portuguese: Módulos do projeto, its tip)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => /^Módulos do projeto/.test([...document.querySelectorAll(`${ed} .circ-lib-title`)][0]?.textContent ?? ''), [ED], { what: 'Módulos do projeto' });
    assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="module:inc2"]`).getAttribute('title'), ED), 'inc2, módulo do projeto (xc3s250e/src/inc2.vhd): clique nele e depois no desenho (Esc: terminar)');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
});

uiTest('#6839 #6834 a project of HDL alone: its bench (the project\'s row) offers its modules, holds one, checked with no warning', E, async (page) => {
  await makeProject(env, { name: 'BenchMods', board: 'basys2', files: { 'basys2/src/inc2.vhd': INC2 } });
  await page.openProject('BenchMods');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project its bench' });
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && document.querySelector('.doc:not([hidden]) .circuit-editor .circ-lib-part[data-part="module:inc2"]'), [], { what: 'the bench\'s Project modules' });
  // (placed on the bench beside its board: drawn, its Check with no warning)
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor, m = ed.getModel(); m.parts.push({ id: 'U1', type: 'module:inc2', x: 50, y: 0 }); ed.setModel(m); });
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id="U1"]`), [ED], { what: 'the module on the bench' });
  await page.click(`${ED} .circ-check`);
  await page.waitConsole(/completed successfully(?! with)/);
  assert.deepEqual(await problems(page), []);
});
