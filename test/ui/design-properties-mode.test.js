// UI: Project Properties' Project Mode (#6182, after #4103's Project Kind; Design Properties' before #6808): New Project's three modes, Circuit, Board and
// System (core/project-mode.js MODES: their labels and words), the project's chosen; another one changed as Project ▸
// Change Mode… and the MCP's set_design_properties mode do (core/mode-change.js): what it does said under it as it is
// chosen (going down, what is lost; going up, what is done), the board a Circuit project takes going up, OK; the project
// in its new mode and the console's lines. No Project Kind, no profile (Embedded / SoC) left. In Portuguese. Both
// interfaces. (A design project's HDL of its own: test/ui/design-only.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const MODE = 'Project Mode:', BOARD = 'Evaluation Development Board:';
// the dialog's fields: the shown labels, the Project Mode's value and options, its words, the note under it (null:
// hidden), refused (red), OK enabled
const fields = (page, mode = MODE) => page.eval((m) => {
  const labels = [...document.querySelectorAll('.dlg-overlay .form-grid > label')];
  const sel = labels.find(l => l.textContent === m)?.nextElementSibling;
  const n = document.querySelector('.dlg-overlay .mode-note');
  const ok = [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].find(b => b.classList.contains('primary'));
  return { shown: labels.filter(l => l.style.display !== 'none').map(l => l.textContent), mode: sel?.value, modes: sel ? [...sel.options].map(o => [o.value, o.textContent]) : null,
    about: document.querySelector('.dlg-overlay .mode-about')?.textContent, note: n.style.display === 'none' ? null : n.textContent, refused: n.classList.contains('kind-refused'), ok: !ok.disabled };
}, mode);
const choose = (page, label, v) => page.eval((l, x) => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(e => e.textContent === l).nextElementSibling; s.value = x; s.dispatchEvent(new Event('change')); }, label, v);
const settled = page => page.waitFor(() => !document.querySelector('.dlg-overlay .mode-note')?.dataset.busy, [], { what: 'the note' });
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
const consoleLines = async page => (await page.consoleText()).split('\n');
const MODES = [['circuit', 'Circuit'], ['board', 'Board'], ['system', 'System']];
const ABOUT = {
  circuit: 'Elementary components with no board: gates, flip-flops, circuits on a breadboard, schematics, truth tables and state machines, drawn and simulated.',
  board: 'One board, with its flow, its emulator and its programming: an FPGA\'s HDL and drawings synthesized and programmed, or a processor board\'s firmware built and run; or emulated.',
};
// (its board's part off its bench too, #6834, #6866)
const LOST = ['its board, basys2', 'its constraints file constraints/top.ucf (it stays on the disk)', 'its implementation, emulation and programming', 'its board\'s part on its bench bench/bench.circ.json (F1), and its wires\' ends there'];
// (Design Properties: the device's alone, #6808; Project Properties: the project's name and mode, Circuit → Board its board)
const FPGA_FIELDS = [BOARD, 'Family:', 'Device:', 'Package:', 'Speed:', 'Toolchain:', 'Preferred Language:'];

uiTest('#6182 #6808 Project Properties: Project Mode, New Project\'s three modes (no Project Kind); a Board project down to Circuit: what it loses said, done; back up to Board with a board', E, async (page) => {
  await makeProject(env, { name: 'ModeBoard', board: 'basys2', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('ModeBoard');
  await page.waitFor(() => window.Silinx.modules.some(m => m.name === 'traffic'), [], { what: 'its module' });
  // (Design Properties: the device's, no name nor mode)
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter(l => l.style.display !== 'none').map(l => l.textContent)), FPGA_FIELDS);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.menu('Project', 'Project Properties…');
  await page.waitDialog('Project Properties');
  await settled(page);
  let f = await fields(page);
  assert.deepEqual([f.mode, f.modes, f.about, f.note, f.ok], ['board', MODES, ABOUT.board, null, true]);
  assert.deepEqual(f.shown, ['Name:', MODE]);
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay label')].some(l => /Project Kind/.test(l.textContent))), false);
  // (down to Circuit: the FPGA fields hidden, what is lost said at once)
  await choose(page, MODE, 'circuit');
  await settled(page);
  f = await fields(page);
  assert.deepEqual([f.shown, f.about, f.refused, f.ok], [['Name:', MODE], ABOUT.circuit, false, true]);
  assert.equal(f.note, `Going down loses (nothing is deleted from the disk):${LOST.join('')}`);
  const n = (await consoleLines(page)).length;
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.profile === 'logic', [], { what: 'a Circuit project' });
  await page.waitConsole(/ModeBoard: Circuit now/);
  assert.deepEqual((await consoleLines(page)).slice(n).filter(l => !/^Project "ModeBoard" opened/.test(l)),
    ['ModeBoard: Circuit now (nothing deleted: what left the project stays on the disk).', ...LOST.map(l => `WARNING: lost: ${l}`)]);
  // (a Circuit project's Design Properties: none, said in the console)
  await page.menu('Project', 'Design Properties…');
  await page.waitConsole(/This project has no FPGA of its own: its name and its mode are in Project Properties/);
  assert.equal(await page.dialogCount(), 0);
  // (up to Board: its board, chosen there; what is done said)
  await page.menu('Project', 'Project Properties…');
  await page.waitDialog('Project Properties');
  await settled(page);
  f = await fields(page);
  assert.deepEqual([f.mode, f.shown, f.note], ['circuit', ['Name:', MODE], null]);
  await choose(page, MODE, 'board');
  await choose(page, BOARD, 'nexys2');
  await settled(page);
  f = await fields(page);
  assert.deepEqual([f.shown, f.refused, f.ok], [['Name:', MODE, BOARD], false, true]);
  assert.equal(f.note, 'Nothing is lost:its board nexys2its board placed on its bench bench/bench.circ.jsonits constraints file constraints/top.ucf, to be written');
  const k = (await consoleLines(page)).length;
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.profile === 'fpga' && window.Silinx.project.board === 'nexys2', [], { what: 'a Board project on the Nexys2' });
  await page.waitConsole(/ModeBoard: Board now/);
  assert.deepEqual((await consoleLines(page)).slice(k).filter(l => !/^Project "ModeBoard" opened/.test(l)), ['constraints/top.ucf regenerated for Digilent Nexys2: clk, rst, req, done, night, phase',
    'ModeBoard: Board now (nothing lost).', 'its board nexys2', 'its board placed on its bench bench/bench.circ.json', 'its constraints file constraints/top.ucf, to be written']);
  // (the warnings: the losses going down, said as Change Mode… says them; none else)
  assert.deepEqual(await warnings(page), LOST.map(l => `WARNING: lost: ${l}`));
});

uiTest('#6182 in Portuguese: Modo do Projeto, Circuito, Placa e Sistema, their words; going down, what is lost; no warnings', E, async (page) => {
  await makeProject(env, { name: 'ModoPt', board: 'basys2', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('ModoPt');
  await page.waitFor(() => window.Silinx.modules.some(m => m.name === 'traffic'), [], { what: 'its module' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Projeto', 'Propriedades do Projeto…');
    await page.waitDialog('Propriedades do Projeto');
    await settled(page);
    let f = await fields(page, 'Modo do Projeto:');
    assert.deepEqual([f.mode, f.modes], ['board', [['circuit', 'Circuito'], ['board', 'Placa'], ['system', 'Sistema']]]);
    assert.match(f.about, /^Uma placa, com o seu fluxo/);
    assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay label')].some(l => /Tipo de Projeto/.test(l.textContent))), false);
    await choose(page, 'Modo do Projeto:', 'circuit');
    await settled(page);
    f = await fields(page, 'Modo do Projeto:');
    assert.deepEqual([f.shown, f.ok], [['Nome:', 'Modo do Projeto:'], true]);
    assert.match(f.about, /^Componentes elementares sem placa/);
    assert.ok(f.note.startsWith('Descer perde (nada é apagado do disco):a sua placa, basys2o seu ficheiro de restrições constraints/top.ucf (fica no disco)'), f.note);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
    assert.equal(await page.eval(() => window.Silinx.project.profile), 'fpga');
    assert.deepEqual(await warnings(page), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
