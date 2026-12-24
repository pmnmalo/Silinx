// UI (#7410, the maintainer's decision, 2026-12-05): a single device's folder renamed with its board. traffic-fpga in its
// basys2/ given the Nexys2 in Design Properties: its folder nexys2/, said in the console, its drawings' links and its bench's
// device following, the project checking as before; one Undo brings basys2/ and the Basys2 back, no empty nexys2/ left on disk (#7411). In Portuguese, its line.
// #7925 A3: a board placed on a circuit, its folder only named (nothing in it yet): its part's label and paths renamed, nothing moved.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const roots = (name) => fs.readdirSync(path.join(env.server.workspace, name)).filter((f) => !f.startsWith('.')).sort();
const read = (name, f) => fs.readFileSync(path.join(env.server.workspace, name, f), 'utf8');
// the board chosen in Design Properties, its OK, Update Constraints declined (`asked`: when it is asked)
async function chooseBoard(page, board, { pt = false, asked = true } = {}) {
  await page.menu(pt ? 'Projeto' : 'Project', pt ? 'Propriedades do Desenho…' : 'Design Properties…');
  await page.waitDialog(pt ? 'Propriedades do Desenho' : 'Design Properties');
  await page.eval((b) => {
    const sel = [...document.querySelectorAll('.dlg-overlay select')].find((s) => [...s.options].some((o) => o.value === b));
    sel.value = b; sel.dispatchEvent(new Event('change'));
  }, board);
  await page.dialogButton('OK');
  if (!asked) return;   // (no constraints file yet: none to update)
  await page.waitDialog(pt ? 'Atualizar Restrições' : 'Update Constraints');
  await page.dialogButton(pt ? 'Não' : 'No');
  await page.waitNoDialog();
}

uiTest('#7410 Design Properties: basys2/ renamed nexys2/ with its board, its links and bench following; one Undo back; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Fold7410', template: 'traffic-fpga' });
  await page.openProject('Fold7410');
  await page.waitFor(() => (window.Silinx.project.constraints || '').startsWith('basys2/'), [], { what: 'its device\'s folder' });
  assert.ok(roots('Fold7410').includes('basys2'));
  await chooseBoard(page, 'nexys2');
  await page.waitConsole(/^Its device's folder basys2\/ renamed nexys2\/ with its board\.$/m);
  assert.deepEqual(roots('Fold7410').filter((f) => /^(basys2|nexys2)$/.test(f)), ['nexys2']);
  assert.equal(JSON.parse(read('Fold7410', 'nexys2/src/traffic.fsm.json')).generatedFile, 'nexys2/src/traffic.vhd');
  const dev = JSON.parse(read('Fold7410', 'bench.circ.json')).parts.find((p) => /^fpga-/.test(p.type));
  assert.deepEqual([dev.type, dev.label], ['fpga-nexys2', 'nexys2']);
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.constraints.split('/')[0]]), ['nexys2', 'nexys2']);
  // (its constraints kept, Update Constraints declined: the ports on another kind's part of the Nexys2 said, #8356, once the command ends)
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  const said = (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual(said.map((l) => l.replace(/: sw<0> on .*/, '')), ['WARNING: nexys2/constraints/top.ucf puts 5 port(s) on parts of the Digilent Nexys2 of another kind']);
  // one Undo: the board and the folder of before
  await page.menu('Edit', 'Undo Design Properties');
  await page.waitFor(() => window.Silinx.project.board === 'basys2', [], { what: 'the Basys2 back' });
  await page.waitFor(() => (window.Silinx.project.constraints || '').startsWith('basys2/'), [], { what: 'basys2/ back' });
  assert.deepEqual(await page.eval(async () => [...new Set((await import('/js/state-files.js')).filesState.fileTree.map((f) => f.split('/')[0]))].filter((f) => /^(basys2|nexys2)$/.test(f))), ['basys2']);
  // (on disk too: no empty folder of nexys2/ left, #7411)
  assert.deepEqual(roots('Fold7410').filter((f) => /^(basys2|nexys2)$/.test(f)), ['basys2']);
  // in Portuguese: its line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await chooseBoard(page, 'nexys2', { pt: true });
    await page.waitConsole(/^A pasta do seu dispositivo, basys2\/, mudou de nome para nexys2\/ com a sua placa\.$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#7925 A3 Design Properties: a board placed on a circuit, its folder basys2/ only named: its part\'s label and constraints renamed nexys2, nothing moved, no error', E, async (page) => {
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', module: '', wires: [],
    parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', constraints: 'basys2/constraints/top.ucf', lang: 'vhdl' }] };
  await makeProject(env, { name: 'Named7925', start: 'circuit', files: { 'bench.circ.json': `${JSON.stringify(bench, null, 2)}\n` } });
  // (its Try it's model, kept by its name, #9826)
  const { fileTree: _t, ...pj0 } = await env.server.api('GET', '/api/projects/Named7925');
  await env.server.api('PUT', '/api/projects/Named7925', { ...pj0, system: { emulate: { models: { basys2: 'postsynth' } } } });
  await page.openProject('Named7925');
  await page.waitFor(() => window.Silinx.project.constraints === 'basys2/constraints/top.ucf', [], { what: 'its board on its bench' });
  assert.ok(!roots('Named7925').includes('basys2'), 'its folder only named');
  await chooseBoard(page, 'nexys2', { asked: false });
  await page.waitConsole(/^Its device's folder basys2\/ renamed nexys2\/ with its board\.$/m);
  await page.waitFor(() => window.Silinx.project.board === 'nexys2' && window.Silinx.project.constraints === 'nexys2/constraints/top.ucf', [], { what: 'its board and constraints' });
  // (its bench saved with its board after the folder's line: read once it is)
  const dev = () => JSON.parse(read('Named7925', 'bench.circ.json')).parts.find((p) => /^fpga-/.test(p.type));
  for (let i = 0; i < 100 && dev().type !== 'fpga-nexys2'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual([dev().type, dev().label, dev().constraints], ['fpga-nexys2', 'nexys2', 'nexys2/constraints/top.ucf']);
  assert.deepEqual(JSON.parse(read('Named7925', 'silinx.json')).system, { emulate: { models: { nexys2: 'postsynth' } } });
  assert.deepEqual(roots('Named7925').filter((f) => /^(basys2|nexys2)$/.test(f)), []);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
