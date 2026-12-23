// Portuguese of a project's versions (#5740, web/js/versions.js): the project row's Save Version… and Versions…, a source's (#6529), what made each
// version, and the console's lines of a version saved or restored; merged into the dictionary of i18n.js.
import { t } from './i18n.js';
export const VERSIONS_PT = {
  'Save Version…': 'Guardar Versão…', 'Save Version': 'Guardar Versão', 'Versions…': 'Versões…', 'Restore Project': 'Restaurar Projeto',
  // (a version's files against now, #5741)
  'Restore': 'Restaurar', 'changed since': 'alterado desde então',
  'added in it': 'acrescentado nela', 'changed in it': 'alterado nela', 'removed in it': 'removido nela', 'added since': 'acrescentado desde então', 'removed since': 'removido desde então',
  'Version name (optional):': 'Nome da versão (opcional):', 'Restore Version': 'Restaurar Versão', 'Versions': 'Versões', 'Time': 'Hora', 'Made': 'Feita',
  'No versions of this project yet: Save Version… keeps one, and one is kept as you work.': 'Ainda não há versões deste projeto: Guardar Versão… guarda uma, e é guardada uma à medida que trabalha.',
  // (a source's Versions… on its Design row, #6529)
  'No version has this file yet: Save Version… on the project\'s row keeps one, and one is kept as you work.': 'Ainda nenhuma versão tem este ficheiro: Guardar Versão… na linha do projeto guarda uma, e é guardada uma à medida que trabalha.',
  // (what made a version: core/versions.js REASONS)
  'saved on its own': 'guardada automaticamente', 'saved by hand': 'guardada à mão', 'before Merge Contribution': 'antes de Juntar Contribuição',
  'before Remove from Project': 'antes de Remover do Projeto', 'before Delete': 'antes de Apagar', 'before a conversion': 'antes de uma conversão',
  'before an import': 'antes de uma importação', 'before a git pull or merge': 'antes de um pull ou merge do git', 'before Change Mode': 'antes de Mudar o Modo', 'before Change… a device': 'antes de Mudar… um dispositivo', 'before a function moved to the PL or back': 'antes de uma função movida para a PL ou de volta', 'before a document\'s new format': 'antes do novo formato de um documento', 'before a restore': 'antes de um restauro',
  'before an HDL file changed outside Silinx was made again from its drawing': 'antes de um ficheiro HDL alterado fora do Silinx ser gerado de novo a partir do seu desenho',
  'before a signal renamed in the HDL sources and constraints': 'antes de um sinal renomeado nas fontes HDL e nas restrições',
  'before a drawing moved to the bench, its HDL file changed outside Silinx removed': 'antes de um desenho movido para a bancada, o seu ficheiro HDL alterado fora do Silinx removido',
};

export const VERSIONS_PT_PATTERNS = [
  [/^Versions of (.+)$/, 'Versões de $1'],
  [/^restored version (\d+)$/, 'versão $1 restaurada'],
  [/^Version (\d+) against now:$/, 'A versão $1 comparada com agora:'],
  // (a project followed, #5742)
  [/^Version (\d+) changed \(its files are opened and compared in (.+)'s Silinx\):$/, 'A versão $1 alterou (os seus ficheiros abrem-se e comparam-se no Silinx de $2):'],
  [/^(.+)'s Silinx did not answer$/, 'o Silinx de $1 não respondeu'],
  [/^a version's files are opened and compared in (.+)'s Silinx, which keeps the versions$/, 'os ficheiros de uma versão abrem-se e comparam-se no Silinx de $1, que guarda as versões'],
  [/^The project is as version (\d+) has it\.$/, 'O projeto está como a versão $1 o tem.'],
  [/^Read-only, as it was in version (\d+)$/, 'Só de leitura, como estava na versão $1'],
  [/^as it was in version (\d+)$/, 'como estava na versão $1'],
  [/^(.+), as it was in version (\d+)$/, '$1, como estava na versão $2'],
  [/^Version (\d+) of (.+) has it already: no version saved\.$/, 'A versão $1 de $2 já o tem: nenhuma versão guardada.'],   // (ahead of the one below, which takes it too, #6273)
  [/^Version (\d+) of (.+) saved(?:: (.+))?\.$/, (m, n, p, l) => `Versão ${n} de ${p} guardada${l ? `: ${l}` : ''}.`],
  [/^Restored (.+) as version (\d+) had it: (\d+) file\(s\) written, (\d+) removed; the project before it kept as version (\d+) \(restore it to undo\)\.$/,
    'Restaurado $1 como a versão $2 o tinha: $3 ficheiro(s) escrito(s), $4 removido(s); o projeto antes disso guardado como versão $5 (restaure-a para anular).'],
  [/^(.+) is as version (\d+) has it already: nothing restored\.$/, '$1 já está como a versão $2 o tem: nada restaurado.'],
  // (the files a version does not hold, #9292: core/versions.js leftWarning, restorePlan)
  [/^Version (\d+) does not keep (.+) \(too large\): a restore of it changes nothing there\.$/, 'A versão $1 não guarda $2 (demasiado grande): restaurá-la não altera nada aí.'],
  [/^Restore Version: not restored, left as in the project now: (.+) \(not kept in version (\d+), or too large to keep before the restore\)\.$/, 'Restaurar Versão: não restaurado, deixado como está agora no projeto: $1 (não guardado na versão $2, ou demasiado grande para guardar antes do restauro).'],
  [/^Restore Version: '(.+)' is not restored: the version does not hold it$/, "Restaurar Versão: '$1' não é restaurado: a versão não o tem"],
  [/^Restore Version: '(.+)' is not restored: the file there now is too large for a version to keep, and would be lost$/, "Restaurar Versão: '$1' não é restaurado: o ficheiro que lá está agora é demasiado grande para uma versão o guardar, e perder-se-ia"],
  [/^Versions: (.+) is not a text file: it can only be restored$/, 'Versões: $1 não é um ficheiro de texto: só pode ser restaurado'],
  // (a damaged index repaired, #5908: core/versions.js indexWarning)
  [/^the versions' index of '(.+)' was damaged \((not JSON|not a versions' index)\): (?:set aside as (.+) and )?rebuilt, (\d+) version\(s\) taken from their own records; no version that could be read is lost$/,
    (m, p, why, aside, n) => `o índice das versões de '${p}' estava danificado (${why === 'not JSON' ? 'não é JSON' : 'não é um índice de versões'}): ${aside ? `posto de parte como ${aside} e ` : ''}refeito, ${n} versão(ões) tirada(s) dos seus próprios registos; nenhuma versão que se pudesse ler se perdeu`],
  [/^the versions' index of '(.+)' was repaired: (.+); the others kept$/, (m, p, what) => `o índice das versões de '${p}' foi reparado: ${what
    .replace(/(\d+) entry\(ies\) that could not be read left out \(([^)]*)\)/, '$1 entrada(s) que não se puderam ler deixada(s) de fora ($2)')
    .replace(/(\d+) version\(s\) taken from their own records/, '$1 versão(ões) tirada(s) dos seus próprios registos')}; as outras mantidas`],
  // (an error's own message: the server's or the browser's, in English)
  [/^(Save Version|Restore Version|Versions): ([\s\S]+)$/, (m, w, e) => `${t(w)}: ${t(e)}`],
  [/^(.+): no version of the project kept before it: ([\s\S]+)\.$/, (m, c, e) => `${t(c)}: nenhuma versão do projeto guardada antes: ${e}.`],
];
