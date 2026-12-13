// UI: a circuit holding a circuit (#7195, the project model #7189's phase 7): mid holds leaf, leaf holds the module g;
// mid opened, Try it: its switches through leaf's circuit (run by the circuit simulation, core/circuit-chip.js) to its
// LEDs; its Check with no warning, in Portuguese too; the Design pane's rows down to g (no depth limit, web/js/design.js).
// A Circuit project's (its src/): a circuit no FPGA's source, nor its top, #8042.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { moduleBenchModel } from '../../core/circuit-module-bench.js';
import { modulePart } from '../../core/circuit-modules.js';
import { setModuleParts } from '../../core/circuit-parts.js';
import { normalizeCircuit } from '../../core/circuit.js';
import { generateCircuit } from '../../core/circuit-hdl.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

const port = (name, dir) => ({ name, dir, width: 1 });
const PORTS = [port('a', 'in'), port('b', 'in'), port('y', 'out'), port('z', 'out')];
const G = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a, b : in std_logic; y, z : out std_logic); end g;\narchitecture r of g is begin y <= not a; z <= a and b; end r;\n';
// the circuit `name` holding the module `inner`: its drawing (linked to its HDL file) and its HDL
function holder(name, inner) {
  const m = normalizeCircuit({ ...moduleBenchModel({ name: inner, ports: PORTS }).model, name });
  setModuleParts(['g', 'leaf'].map((n) => modulePart({ name: n, ports: PORTS }, `src/${n}.vhd`).def));
  return { [`src/${name}.circ.json`]: JSON.stringify({ ...m, generatedFile: `src/${name}.vhd` }, null, 2), [`src/${name}.vhd`]: generateCircuit(m, 'vhdl').code };
}

uiTest('#7195 a circuit holding a circuit: Try it through it; its Check with no warning, Portuguese too; the Design pane down to g', () => env, async (page) => {
  await makeProject(env, { name: 'Nested', kind: 'design', top: 'mid', files: { 'src/g.vhd': G, ...holder('leaf', 'g'), ...holder('mid', 'leaf') } });
  await page.openProject('Nested');
  await page.leftTab('design');
  // (the Design pane: mid, its chip of leaf, leaf's of g, each its part's label, its module's name, #8223: its drawing's, not its HDL's u_u1)
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:mid/leaf/g"] .lbl')?.textContent === 'g', [], { what: 'g under leaf under mid' });
  // (its file in its tip, the row naming none since #7576, #7600)
  assert.deepEqual(await page.eval(() => { const r = document.querySelector('#hier .row[data-key="m:mid/leaf"]'); return [r.querySelector('.lbl').textContent.trim(), r.title.split('/').pop()]; }), ['leaf', 'leaf.circ.json']);
  await page.eval(() => window.SilinxApp.openFile('src/mid.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'mid drawn' });
  const sw = await page.eval((ed) => Object.fromEntries(window.Silinx.active.circuitEditor.getModel().parts.filter((p) => p.label).map((p) => [p.label, p.id])), ED);
  const lit = () => page.eval((ed, s) => ['y', 'z'].map((l) => (document.querySelector(`${ed} [data-id=${s[l]}] .circ-led.lit`) ? 1 : 0)).join(''), ED, sw);
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  const want = async (v, what) => page.waitFor((ed, s, w) => ['y', 'z'].map((l) => (document.querySelector(`${ed} [data-id=${s[l]}] .circ-led.lit`) ? 1 : 0)).join('') === w, [ED, sw, v], { what });
  await want('10', 'a=0 b=0: y lit');
  const flip = async (l) => { const r = await page.eval((ed, id) => { const b = document.querySelector(`${ed} [data-id=${id}] .circ-sw-body`).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, ED, sw[l]); await page.click(r); };
  await flip('a');
  await want('00', 'a=1 b=0: none lit');
  await flip('b');
  await want('01', 'a=1 b=1: z lit');
  assert.equal(await lit(), '01');
  await page.click(`${ED} .circ-sim-btn`);
  await page.click(`${ED} .circ-check`);
  await page.waitConsole(/completed successfully(?! with)/);
  assert.deepEqual(await problems(page), []);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.click(`${ED} .circ-check`);
    await page.waitConsole(/concluído com sucesso|completed successfully(?! with)/);
    assert.deepEqual(await problems(page), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
