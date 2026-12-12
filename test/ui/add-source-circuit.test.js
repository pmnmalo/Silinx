// UI (#8042, the maintainer's): no Digital Electronic Circuit inside an FPGA. Add Source on the Basys2's row lists no
// Digital Electronic Circuit; on the bench's row (the project's) it does, second as before. A project of before with a
// circuit in the Basys2's folder opens with the warning saying how to fix it (its HDL generated as any drawing's), the
// file left as it is. In Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

// the row `key`'s Add Source: the source types its list shows
async function typesOf(page, key, cancel = 'Cancel') {
  await page.eval((k) => document.querySelector(`#hier .row[data-key="${k}"] .row-tag[data-tag=add]`).click(), key);
  await page.waitDialog();
  const list = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map((r) => r.lastChild.textContent));
  await page.dialogButton(cancel);
  await page.waitNoDialog();
  return list;
}
const FPGA = ['Boolean Algebra', 'Module (HDL)', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net',
  'Register Map', 'Clock Manager (DCM / PLL)', 'Block Memory', 'Test Bench', 'Memory Initialization File (.mem)', 'Guided Lab', 'C Function (HLS)', 'C++ Function (HLS)'];
const BENCH = ['Boolean Algebra', 'Digital Electronic Circuit', 'Module (HDL)', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)',
  'Petri Net', 'Register Map', 'Test Bench', 'Memory Initialization File (.mem)', 'Guided Lab', 'C Function (HLS)', 'C++ Function (HLS)'];   // (register maps, memory files and HLS on the bench too, #8133)
const FPGA_PT = ['Álgebra Booleana', 'Módulo (HDL)', 'Esquemático', 'Máquina de Estados Finitos (FSM)', 'Máquina de Estados Algorítmica (ASM)', 'Rede de Petri',
  'Mapa de Registos', 'Gestor de Relógio (DCM / PLL)', 'Memória de Bloco', 'Bancada de Teste', 'Ficheiro de Inicialização de Memória (.mem)', 'Laboratório Guiado', 'Função C (HLS)', 'Função C++ (HLS)'];

uiTest('#8042 Add Source: no Digital Electronic Circuit on the Basys2\'s row, the bench\'s row offering it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NoCircFpga', board: 'basys2', top: '' });
  await page.openProject('NoCircFpga');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"] .row-tag[data-tag=add]'), [], { what: 'the bench\'s Add Source' });
  assert.deepEqual(await typesOf(page, 'device'), FPGA);
  assert.deepEqual(await typesOf(page, 'project'), BENCH);
  try {
    await setLang(page, 'pt');
    assert.deepEqual(await typesOf(page, 'device', 'Cancelar'), FPGA_PT);
    assert.ok((await typesOf(page, 'project', 'Cancelar')).includes('Circuito Eletrónico Digital'));
  } finally {
    await setLang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#8042 a project of before with a circuit in the Basys2\'s folder: its warning on opening says how to fix it, in Portuguese too; the file left as it is', E, async (page) => {
  const circ = fs.readFileSync(new URL('../../examples/breadboard-circuit/bench/bench.circ.json', import.meta.url), 'utf8').replace('"name": "bench"', '"name": "old"');
  const TAKES = 'it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs';
  const TAKES_PT = 'recebe .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, esquemáticos, diagramas de estados, fluxogramas ASM, redes de Petri, tabelas de verdade, mapas de registos e laboratórios guiados';
  for (const [name, lang, warn] of [
    ['OldCircEn', 'en', `WARNING: Open Project: basys2/src/old.circ.json: a circuit is not a source of an FPGA: ${TAKES} (left as it is: move it to the bench (its row's Move to ▸ Bench), or remove it from the project)`],
    ['OldCircPt', 'pt', `WARNING: Abrir Projeto: basys2/src/old.circ.json: um circuito não é uma fonte de uma FPGA: ${TAKES_PT} (deixado como está: mova-o para a bancada (Mover para ▸ Bancada da sua linha), ou remova-o do projeto)`],
  ]) {
    await makeProject(env, { name, board: 'basys2', top: '' });
    fs.writeFileSync(path.join(env.server.workspace, name, 'basys2/src/old.circ.json'), circ);
    try {
      await setLang(page, lang);
      await page.openProject(name);
      await page.waitFor((w) => document.querySelector('#console-log')?.textContent.includes(w), [warn], { what: `the warning in ${lang}` });
    } finally {
      await setLang(page, 'en');
    }
    assert.ok(fs.existsSync(path.join(env.server.workspace, name, 'basys2/src/old.circ.json')));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
