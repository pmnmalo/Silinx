// The console's lines of a project's files changed on the disk in Portuguese (#9255, web/js/project-watch.js): outside Silinx,
// in another tab, by the owner of a project followed; each file created or deleted; a document reloaded or closed; the
// question on a document edited while its version is restored. Exactly, file names left as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

test('#9255 the changed files\' lines and the restore\'s question in Portuguese', () => {
  const said = [
    ['Changed outside Silinx: src/a.vhd, src/b (1).vhd (created), src/c.v (deleted).', 'Alterado fora do Silinx: src/a.vhd, src/b (1).vhd (criado), src/c.v (apagado).'],
    ['Changed in another tab: silinx.json.', 'Alterado noutro separador: silinx.json.'],
    ['Changed by Ana: src/a.vhd.', 'Alterado por Ana: src/a.vhd.'],
    ['uno was changed in bench.circ.json by another program meanwhile: nothing done', 'uno foi entretanto alterado em bench.circ.json por outro programa: nada foi feito'],   // (#9394)
    ['bench.circ.json reloaded: changed outside Silinx.', 'bench.circ.json recarregado: alterado fora do Silinx.'],
    ['src/a.vhd reloaded: changed in another tab.', 'src/a.vhd recarregado: alterado noutro separador.'],
    ['src/a.vhd reloaded: changed by Ana.', 'src/a.vhd recarregado: alterado por Ana.'],
    ['src/c.v was deleted outside Silinx: closed.', 'src/c.v foi apagado fora do Silinx: fechado.'],
    ['src/c.v was deleted in another tab: closed.', 'src/c.v foi apagado noutro separador: fechado.'],
    ['src/c.v was deleted by Ana: closed.', 'src/c.v foi apagado por Ana: fechado.'],
    // (the page's own Git commands, #9544)
    ['Changed by Pull from GitHub: src/a.vhd, src/b.vhd (created), src/c.v (deleted).', 'Alterado pelo comando Receber do GitHub (Pull): src/a.vhd, src/b.vhd (criado), src/c.v (apagado).'],
    ['Changed by Switch Branch: src/a.vhd.', 'Alterado pelo comando Mudar de Ramo: src/a.vhd.'],
    ['Changed by Merge Branch: src/a.vhd.', 'Alterado pelo comando Juntar Ramo: src/a.vhd.'],
    ['src/a.vhd reloaded: changed by Switch Branch.', 'src/a.vhd recarregado: alterado pelo comando Mudar de Ramo.'],
    ['src/c.v was deleted by Pull from GitHub: closed.', 'src/c.v foi apagado pelo comando Receber do GitHub (Pull): fechado.'],
    ['This file was changed by Merge Branch, and it has changes in the editor not saved yet.', 'Este ficheiro foi alterado pelo comando Juntar Ramo, e tem alterações no editor ainda não guardadas.'],
    ['This file was deleted by Pull from GitHub, and it has changes in the editor not saved yet.', 'Este ficheiro foi apagado pelo comando Receber do GitHub (Pull), e tem alterações no editor ainda não guardadas.'],
    ['Changed by the command: src/a.vhd.', 'Alterado pelo comando: src/a.vhd.'],
    ['src/a.vhd: what was changed by the command was joined with the text being typed, not saved yet.', 'src/a.vhd: o que foi alterado pelo comando foi junto ao texto que está a ser escrito, ainda não guardado.'],   // (#11868)
    ['Changed by Undo / Redo: src/a.vhd.', 'Alterado por Anular / Refazer: src/a.vhd.'],
    ['This file was changed by the command, and it has changes in the editor not saved yet.', 'Este ficheiro foi alterado pelo comando, e tem alterações no editor ainda não guardadas.'],
    ['This file was deleted by Undo / Redo, and it has changes in the editor not saved yet.', 'Este ficheiro foi apagado por Anular / Refazer, e tem alterações no editor ainda não guardadas.'],
    ['This file was changed by the restore, and it has changes in the editor not saved yet.', 'Este ficheiro foi alterado pelo restauro e tem alterações no editor ainda não guardadas.'],
    ['This file was deleted by the restore, and it has changes in the editor not saved yet.', 'Este ficheiro foi apagado pelo restauro e tem alterações no editor ainda não guardadas.'],
  ];
  assert.deepEqual(said.map(([en]) => t(en)), said.map(([, pt]) => pt));
});
