// Portuguese strings of Merge Contribution… (#4206, web/js/merge-dialog.js): Project ▸ Merge Contribution… and Undo
// Merge, their windows; and of the merge view of text files (#4214, web/js/merge-view.js); merged into the dictionary
// of i18n.js.
import { t } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

export const MERGE_PT = {
  'Merge Contribution…': 'Juntar Contribuição…', 'Merge Contribution': 'Juntar Contribuição', 'Undo Merge': 'Desfazer Junção',
  'Merge': 'Juntar', 'Contribution:': 'Contribuição:', 'This project': 'Este projeto',
  'Merge another person\'s copy of this project into it: its folder, or a .zip of it (File ▸ Export Project (.zip)…, Silinx): choose it, or drop it on the Contribution row. What only one side changed is taken; for what both changed, you choose.':
    'Junte a este projeto a cópia de outra pessoa: a sua pasta, ou um .zip dela (Ficheiro ▸ Exportar Projeto (.zip)…, Silinx): escolha-a, ou largue-a na linha Contribuição. O que só um dos lados alterou é aceite; o que ambos alteraram, escolhe você.',
  // (the preview's warnings, #10710: core/merge-apply.js)
  'the contribution names no origin (a copy made before Silinx recorded it, or no copy of this project): a two-way merge, each file that differs is a choice':
    'a contribuição não diz a sua origem (uma cópia feita antes de o Silinx a registar, ou não é uma cópia deste projeto): uma junção a dois, cada ficheiro que difere é uma escolha',
  'the contribution is a copy of another project (its origin is not this project): a two-way merge, each file that differs is a choice':
    'a contribuição é uma cópia de outro projeto (a sua origem não é este projeto): uma junção a dois, cada ficheiro que difere é uma escolha',
  'the ancestor the contribution carries is not its origin\'s: not used': 'o antepassado que a contribuição traz não é o da sua origem: não usado',
  // (what was chosen, #8841: no Silinx project)
  'the contribution has no silinx.json: it is no Silinx project': 'a contribuição não tem silinx.json: não é um projeto Silinx',
  'Changed there: taken': 'Alterado lá: aceite', 'Added there: taken': 'Acrescentado lá: aceite', 'Removed there: removed': 'Removido lá: removido',
  'Changed here: kept': 'Alterado cá: mantido', 'Changed on both sides: merged by its objects': 'Alterado dos dois lados: juntado pelos seus objetos',
  'Made again from its drawing': 'Gerado de novo a partir do seu desenho', 'Changed on both sides: choose': 'Alterado dos dois lados: escolha',
  // the merge view (#4214)
  'Previous Conflict': 'Conflito Anterior', 'Next Conflict': 'Conflito Seguinte', 'The conflict before this one': 'O conflito antes deste',
  'The next conflict': 'O conflito seguinte', 'Apply the merge with these choices': 'Aplicar a junção com estas escolhas',
  'Close the merge view: nothing is merged': 'Fechar a vista de junção: nada é juntado', 'The file shown': 'O ficheiro mostrado',
  'Common Ancestor': 'Antepassado Comum', 'Result': 'Resultado', 'Both': 'Ambos', 'Edited': 'Editado',
  'Choose Mine, Theirs or Both, or write the lines here.': 'Escolha O meu, O deles ou Ambos, ou escreva aqui as linhas.',
  'Mine (here)': 'O meu (cá)', 'Theirs (GitHub)': 'O deles (GitHub)',
  'Mine (this project)': 'O meu (este projeto)', 'Theirs (the contribution)': 'O deles (a contribuição)', 'Merge Lines…': 'Juntar Linhas…',
  'Changed on both sides: merged by its lines': 'Alterado dos dois lados: juntado pelas suas linhas',
  'Renamed: its changes merged into the new file': 'Mudou de nome: as suas alterações juntadas no novo ficheiro',
  'Pull from GitHub (merge)': 'Receber do GitHub (junção)', 'Merge Contribution (lines)': 'Juntar Contribuição (linhas)',
};
// the actions a merge view ends with, as their buttons say them
const ACTIONS_PT = { 'Pull from GitHub': 'Receber do GitHub (Pull)', 'Merge': 'Juntar', 'Merge Branch': 'Juntar Ramo' };
// (the console's lines, #10710: core/merge-apply.js mergeLines, core/merge-undo.js undoMergeLines)
const HOW_PT = { 'three-way, through the ancestor the contribution carries': 'a três, através do antepassado que a contribuição traz',
  'three-way, through the project\'s snapshot of the contribution\'s origin': 'a três, através da cópia que o projeto guardou da origem da contribuição', 'two-way (no common ancestor)': 'a dois (sem antepassado comum)' };
const donePt = d => (d === 'its description merged' ? 'a sua descrição juntada' : d.replace('file(s) written', 'ficheiro(s) escrito(s)').replace(/(\d+) removed/, '$1 removido(s)')
  .replace(/(\d+) renamed/, '$1 renomeado(s)').replace('HDL file(s) made again from their drawings', 'ficheiro(s) HDL gerado(s) de novo a partir dos seus desenhos'));
export const MERGE_PT_PATTERNS = [
  [/^project '(.+)': no merge to undo$/, "projeto '$1': nenhuma junção a desfazer"],
  [/^project '(.+)' changed since the merge: Undo Merge would lose those changes \(it is not undone\)$/, "o projeto '$1' mudou depois da junção: Desfazer Junção perderia essas alterações (não é desfeita)"],
  [/^project '(.+)': the last Undo Merge did not finish: Undo Merge again, then merge$/, "projeto '$1': o último Desfazer Junção não terminou: use Desfazer Junção de novo e depois junte"],
  [/^project '(.+)': the last merge did not finish \(some of its files may be written\): Undo Merge puts the project back as it was before it, then merge again$/, "projeto '$1': a última junção não terminou (alguns dos seus ficheiros podem estar escritos): Desfazer Junção repõe o projeto como estava antes dela; depois junte de novo"],
  [/^(\S.*): not merged \(not a project file\)$/, '$1: não juntado (não é um ficheiro do projeto)'],
  [/^(\S.*): not merged \(not UTF-8 text\): the project's kept as it is$/, '$1: não juntado (não é texto UTF-8): o do projeto fica como está'],
  [/^the contribution's ancestor \(the copy given out (?:on ([\d-]+)|before)\) is not kept: a two-way merge, each file that differs is a choice$/, (m, d) => `o antepassado da contribuição (a cópia entregue ${d ? `em ${d}` : 'antes'}) não está guardado: uma junção a dois, cada ficheiro que difere é uma escolha`],
  [/^Merged (.+) into '(.+)' \((three-way, .+?|two-way \(no common ancestor\))\): nothing to take, the project is as it was\.$/, (m, a, b, how) => `Juntado ${a} em '${b}' (${HOW_PT[how] ?? how}): nada a aceitar, o projeto está como estava.`],
  [/^Merged (.+) into '(.+)' \((three-way, .+?|two-way \(no common ancestor\))\): (.+)\.$/, (m, a, b, how, done) => `Juntado ${a} em '${b}' (${HOW_PT[how] ?? how}): ${donePt(done)}.`],
  [/^Merge Contribution: (.+) holds nothing that differs from '(.+)'\.$/, "Juntar Contribuição: $1 não tem nada de diferente de '$2'."],
  [/^Merge Contribution: (.+) compared with (.+)\.$/, 'Juntar Contribuição: $1 comparado com $2.'],
  [/^Undid the last merge of '(.+)': (\d+) file\(s\) put back, (\d+) removed\.$/, "Desfeita a última junção de '$1': $2 ficheiro(s) reposto(s), $3 removido(s)."],
  [/^Undo Merge: changed since the merge stopped, kept as now: (.+)\.$/, 'Desfazer Junção: alterado depois de a junção ter parado, mantido como está: $1.'],
  [/^Undo Merge: (?!changed since)(.+)$/, (m, x) => (t(x) === x ? m : `Desfazer Junção: ${t(x)}`)],
  [/^Through their common ancestor: (\d+) file\(s\) differ, (\d+) conflict\(s\) to choose\.$/, 'Através do antepassado comum: $1 ficheiro(s) diferem, $2 conflito(s) a escolher.'],
  [/^With no common ancestor: each file that differs is a choice \((\d+)\)\.$/, 'Sem antepassado comum: cada ficheiro que difere é uma escolha ($1).'],
  [/^Choose Mine or Theirs for (\d+) conflict\(s\) more\.$/, 'Escolha O meu ou O deles para mais $1 conflito(s).'],
  [/^the contribution is an? (Xilinx ISE|AMD Vivado|Intel Quartus) project: only a Silinx project \(its \.zip or its folder\) is merged$/, 'a contribuição é um projeto $1: só um projeto Silinx (o seu .zip ou a sua pasta) é juntado'],
  [/^(.+): not a \.zip \(choose the contribution's folder or its \.zip\)$/, '$1: não é um .zip (escolha a pasta da contribuição ou o seu .zip)'],
  [/^Read-only, This project$/, 'Só de leitura, Este projeto'],
  [/^Read-only, the folder '(.+)'$/, 'Só de leitura, a pasta \'$1\''],
  [/^Read-only, (.+\.zip)$/i, 'Só de leitura, $1'],
  // the merge view (#4214)
  [/^Conflict (\d+) of (\d+)$/, 'Conflito $1 de $2'],
  [/^⋯ (\d+) unchanged line\(s\)$/, '⋯ $1 linha(s) sem alteração'],
  [/^File (\d+) of (\d+)$/, 'Ficheiro $1 de $2'],
  [/^(\d+) conflict\(s\) of lines$/, '$1 conflito(s) de linhas'],
  [/^(\d+) conflict\(s\) of lines merged$/, '$1 conflito(s) de linhas juntados'],
  [/^(\d+) of (\d+) conflict\(s\) resolved$/, '$1 de $2 conflito(s) resolvido(s)'],
  [/^Merge: (\d+) conflict\(s\) in (\d+) file\(s\), the same lines changed on both sides: choose Mine, Theirs or Both for each, or edit its lines, then (.+)\.$/,
    (m, n, f, a) => `Junção: ${n} conflito(s) em ${f} ficheiro(s), as mesmas linhas alteradas dos dois lados: escolha O meu, O deles ou Ambos para cada um, ou edite as suas linhas, e depois ${ACTIONS_PT[a] || a}.`],
  [/^Merge: (\d+) conflict\(s\) left to resolve \((.+)\): choose Mine, Theirs or Both, or edit its lines\.$/,
    'Junção: $1 conflito(s) por resolver ($2): escolha O meu, O deles ou Ambos, ou edite as suas linhas.'],
];
