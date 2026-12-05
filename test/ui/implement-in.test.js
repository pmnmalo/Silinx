// UI: Implement in… (#7196, the project model #7189's phase 8): a Basys2 project's bench holding a chip of its module g, its
// pins wired to the board's JA1 and JA2; the chip selected, its side panel's Implement in (the bench's devices) and
// Implement: the chip gone from the bench, its ports on B2 and A3 in the constraints file, the console's lines; in
// Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { addPart, addWire } from '../../core/circuit-edit.js';
import { modulePart } from '../../core/circuit-modules.js';
import { setModuleParts } from '../../core/circuit-parts.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const G = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a : in std_logic; y : out std_logic); end g;\narchitecture r of g is begin y <= not a; end r;\n';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

uiTest('#7196 Implement in…: a chip of the bench into the Basys2, its ports on its board pins\' package pins; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ImplIn', board: 'basys2', files: { 'basys2/src/g.vhd': G } });
  // (the chip on the bench, its a on JA1, its y on JA2)
  const file = path.join(env.server.workspace, 'ImplIn', 'bench', 'bench.circ.json');
  setModuleParts([modulePart({ name: 'g', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'basys2/src/g.vhd').def]);
  let m = addPart(JSON.parse(fs.readFileSync(file, 'utf8')), { type: 'module:g', at: [10, 40], id: 'U1' }).model;
  m = addWire(m, { from: 'U1.1', to: 'F1.JA1' }).model;
  m = addWire(m, { from: 'U1.4', to: 'F1.JA2' }).model;
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  await page.openProject('ImplIn');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
    await page.waitFor((ed) => document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip drawn' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'U1' }));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-implement-in`), [ED], { what: 'its Implement in' });
    assert.deepEqual(await page.eval((ed) => [[...document.querySelector(`${ed} .circ-implement-in`).options].map((o) => o.value), document.querySelector(`${ed} .circ-implement-go`).textContent,
      document.querySelector(`${ed} .circ-implement`).closest('label').querySelector('span').textContent], ED), [['basys2'], 'Implementar', 'Implementar em']);
    await page.click(`${ED} .circ-implement-go`);
    await page.waitConsole(/^U1 \(g\) implementado em basys2: retirado da bancada com 2 fio\(s\); instancie g no topo de basys2 para o usar$/m);
    await page.waitConsole(/^basys2\/constraints\/top\.ucf: a on B2, y on A3$/m);
    await page.waitFor((ed) => !document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip gone' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).parts.map((p) => p.id), ['F1']);
  const ucf = fs.readFileSync(path.join(env.server.workspace, 'ImplIn', 'basys2', 'constraints', 'top.ucf'), 'utf8');
  assert.match(ucf, /NET "a"\s+LOC = "B2"/);
  assert.match(ucf, /NET "y"\s+LOC = "A3"/);
  assert.deepEqual(await problems(page), []);
});
