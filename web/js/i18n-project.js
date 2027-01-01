// Portuguese of the project's application lines (#5254): the Console's lines of the project's lifecycle (a project
// opened, New Source, the wizards' sources, a drawing's HDL made, Remove from Project, Undo / Redo, Rename, Export
// Project, Import Project), drawn in the interface's language while their messages keep their English (appLog, merged
// into the dictionary of i18n.js); the MCP's keep their English. A part of a line that is a label of its own (a source
// type, a wizard's title, a command's name) is translated too, by t(), read when a text is translated.
import { t } from './i18n.js';

// "N source file(s), M other file(s)": an import's counts, whatever its parts (#5253)
const counts = (s) => s.replace(/(\d+) source file\(s\)/g, '$1 ficheiro(s) de fonte').replace(/(\d+) other file\(s\)/g, '$1 outro(s) ficheiro(s)')
  .replace(/(\d+) file\(s\)/g, '$1 ficheiro(s)');
// a part of Rename's line: a module renamed, or a file moved (core/rename-module.js, web/js/rename.js)
const halfway = (kind, what) => (/^the devices? /.test(what) ? `a mudança de nome ${what.startsWith('the devices') ? 'dos dispositivos' : 'do dispositivo'} ${what.replace(/^the devices? /, '').replace(' to ', ' para ')}` : /^the module /.test(what) ? `a mudança de nome do módulo ${what.slice(11).replace(' to ', ' para ')}` : kind === 'deletion' ? `a eliminação de ${what}` : kind === 'addition' ? `a adição de ${what}` : `a mudança de nome de ${what.replace(' to ', ' para ')}`);
const halfwayMove = (kind, m, to) => `${kind === 'copy' ? 'a cópia' : 'a passagem'} do módulo ${m} para ${to === 'the Library' ? 'a Biblioteca' : to === 'the bench' ? 'a bancada' : to}`;
const halfwayCopy = w => { const [a, b] = w.split(' to '); return `a cópia ${/, /.test(a) ? 'dos dispositivos' : 'do dispositivo'} ${a} para ${b}`; };
const halfwayOff = w => `a eliminação ${/, /.test(w) ? 'dos dispositivos' : 'do dispositivo'} ${w} da bancada`;
const halfwayWhy = why => why.replace(/^(.+) changed since by another program$/, 'alterado entretanto por outro programa: $1');
// (what the person does for a change left halfway to be finished, #10853: core/change-note.js toFinish)
const heldPt = w => w.replace(/^the workspace's folder (.+)$/, 'a pasta $1 da área de trabalho');
const toFinishPt = s => {
  const g = /^the workspace's/.test(s.replace(/^.*?(the workspace's|silinx\.json)/, '$1'));   // (a pasta, o ficheiro)
  return s.replace(/^free some space on the disk of (.+)$/, (_, w) => `liberte espaço no disco ${g ? heldPt(w).replace(/^a /, 'da ') : `de ${w}`}`)
    .replace(/^close the program that has (.+) open(, or give back the right to write in it)?$/, (_, w, r) => `feche o programa que tem ${heldPt(w)} ${g ? 'aberta' : 'aberto'}${r ? ', ou devolva-lhe o direito de escrita' : ''}`)
    .replace(/^check that (.+) is whole and can be read and written$/, (_, w) => `verifique que ${heldPt(w)} está ${g ? 'completa' : 'completo'} e pode ser ${g ? 'lida e escrita' : 'lido e escrito'}`);
};
const renamed = (p) => p.replace(/^module '(.+)' renamed to '(.+)' \((\d+) file\(s\) updated\)$/, "módulo '$1' passou a chamar-se '$2' ($3 ficheiro(s) atualizado(s))");

// the kinds of source a device takes (#7863, core/source-guard.js): a file's kind, a kind of device, the kinds it takes
const KIND_PT = { 'a schematic': 'um esquemático', 'a state diagram': 'um diagrama de estados', 'an ASM chart': 'um fluxograma ASM', 'a Petri net': 'uma rede de Petri', 'a truth table': 'uma tabela de verdade', 'a circuit': 'um circuito', 'a register map': 'um mapa de registos', 'a guided lab': 'um laboratório guiado' };
const KINDS_PT = { schematics: 'esquemáticos', 'state diagrams': 'diagramas de estados', 'ASM charts': 'fluxogramas ASM', 'Petri nets': 'redes de Petri', 'truth tables': 'tabelas de verdade', circuits: 'circuitos', 'register maps': 'mapas de registos', 'guided labs': 'laboratórios guiados' };
const DEVICE_PT = { 'the bench': 'da bancada', 'the Library': 'da Biblioteca', 'an FPGA': 'de uma FPGA', 'a PIC24': 'de um PIC24', 'an STM32': 'de um STM32', 'an ESP32': 'de um ESP32' };
const kindPt = (k) => KIND_PT[k] ?? k.replace(/^a (\.\S+) file$/, 'um ficheiro $1');
const devicePt = (d) => DEVICE_PT[d] ?? d.replace(/^an? /, 'de um ');
const takesPt = (t) => (t === 'it takes no source' ? 'não recebe nenhuma fonte' : `recebe ${t.replace(/^it takes /, '').split(/, | and /).map((x) => KINDS_PT[x] ?? x).join(', ').replace(/, ([^,]+)$/, ' e $1')}`);

// a place of a module, said (#9242)
const inPlace = (p) => (p === 'the bench' ? 'na bancada' : p === 'the Library' ? 'na Biblioteca' : `em ${p}`);

export const PROJECT_PT = {
  'Rename: nothing to rename.': 'Mudar o Nome: nada a mudar.',
  'Rename Signal': 'Mudar o Nome do Sinal',   // (a drawing's signal renamed everywhere: its command, its Undo, #7644)
  // Duplicate… (#5862, web/js/design-duplicate.js, core/duplicate-source.js)
  // (the moves between the two scopes, #7430)
  'Move to Library': 'Mover para a Biblioteca', 'Make Local Copy': 'Fazer Cópia Local',
  // (Move to ▸, #7603: core/module-moves.js)
  'Move to': 'Mover para', 'Bench': 'Bancada', 'Leave a Copy': 'Deixar uma Cópia',
  'List in Its Modules': 'Listar nos Seus Módulos',
  'Make Library Module': 'Fazer Módulo da Biblioteca',   // (a row dragged with Option / Ctrl, #8047)
  'Move All to Library': 'Mover Tudo para a Biblioteca', 'Only This Module': 'Só Este Módulo',   // (Move to Library's sub-modules, #8229)
  'Make Local Copies': 'Fazer Cópias Locais',   // (a used Library module's Remove, #8231)
  'Duplicate…': 'Duplicar…', 'The copy is a module of its own, with this name, added to the project.': 'A cópia é um módulo próprio, com este nome, acrescentado ao projeto.',
  'The copy is added to the project.': 'A cópia é acrescentada ao projeto.', 'Choose a file to duplicate.': 'Escolha um ficheiro a duplicar.',
  'build/ is written by Silinx itself.': 'build/ é escrita pelo próprio Silinx.',
};

// (Move to ▸'s words, #7603) a place: the bench, the Library, a device's id (`start`: a sentence's start); what uses a module;
// what a move did besides
// a signal's role, a rename's (#7644)
const SIGNAL_ROLE = { Input: 'Entrada', Output: 'Saída', Register: 'Registo', Clock: 'Relógio', Reset: 'Reset' };
const placePt = (p, start = false) => (p === 'the bench' ? `${start ? 'A' : 'a'} bancada` : p === 'the Library' ? `${start ? 'A' : 'a'} Biblioteca` : p);
const userPt = (u) => u.replace(/^(\S+)'s top$/, 'o topo de $1').replace(/^(\S+)'s modules$/, 'os módulos de $1').replace(/^(\S+) on the bench$/, '$1 na bancada');   // (another chip of it, Implement in's, #7724)
// a use's words in a Remove's warning (#7625, core/module-remove.js useWords)
const usePt = (u) => u.replace(/^as (\S+)'s top$/, 'como topo de $1').replace(/^listed in (\S+)$/, 'listado em $1').replace(/^as (\S+) on the bench$/, 'como $1 na bancada').replace(/^as (\S+) in (\S+)$/, 'como $1 em $2');
const tailPt = (x) => x.replace(/^(\S+) no longer lists it in its Modules$/, '$1 deixa de o listar nos seus Módulos')
  // (a module made a Library module both places use, #8047: the target listing it, or a chip of it on the bench)
  .replace(/^(\S+) lists it in its Modules$/, '$1 lista-o nos seus Módulos').replace(/^(\S+) lists them in its Modules$/, '$1 lista-os nos seus Módulos').replace(/^(\w+): its virtual chip (\S+) placed on the bench$/, '$1: o seu chip virtual $2 colocado na bancada').replace(/^its HDL now in (VHDL|Verilog), (\S+)'s language$/, 'o seu HDL agora em $1, a linguagem de $2')
  // (a microcontroller's drawing moved, #7803: its code removed, its HDL or code made where it goes)
  .replace(/^(\S+) removed: the bench has no HDL$/, '$1 removido: a bancada não tem HDL')   // (a drawing onto the bench, #8219)
  .replace(/^(\S+) removed$/, '$1 removido').replace(/^(\S+) generated from (\S+)$/, '$1 gerado a partir de $2')
  .replace(/^(\S+): its device's language is (C\+\+|C|MicroPython): its file is now (\S+) \((\S+) removed\)$/, '$1: a linguagem do seu dispositivo é $2: o seu ficheiro é agora $3 ($4 removido)');

export const PROJECT_PT_PATTERNS = [
  // a project opened (web/js/project.js)
  [/^Project "(.+)" opened \(no device on its bench\)\.$/, 'Projeto "$1" aberto (nenhum dispositivo na sua bancada).'],
  // (the flow's items and steps on a bench with no device, #8129: shown, disabled with the reason)
  [/^Place an FPGA on the bench to implement or program it$/, 'Coloque uma FPGA na bancada para a implementar ou programar'],
  [/^Try it: the bench$/, 'Experimentar: a bancada'],
  [/^Project "(.+)" opened \((\S+)\)\.$/, 'Projeto "$1" aberto ($2).'],
  [/^Project "(.+)" opened \(the (.+) board\)\.$/, 'Projeto "$1" aberto (a placa $2).'],   // (a processor board's, #5756)
  [/^Project "(.+)" is still being saved: it stays open\. Try again in a moment\.$/, 'O projeto "$1" ainda está a ser gravado: fica aberto. Tente de novo daqui a pouco.'],   // (web/js/view-state.js, #9934)
  [/^Not finished: project "(.+)" stays open\. Finish it, or wait for it, then try again; if it never ends, reload the page: what is saved is kept\.$/, 'Não terminou: o projeto "$1" fica aberto. Termine-o, ou espere que termine, e tente de novo; se nunca terminar, recarregue a página: o que está gravado mantém-se.'],   // (web/js/project.js, #9938)
  [/^Project "(.+)" is left once this has ended\.$/, 'O projeto "$1" é deixado assim que isto terminar.'],
  // (a device in a sub-circuit of the bench, its row's meta, #7716: (Arduino Uno, in U1); not git's (in conflict), #7869)
  [/^\((.+, )?in (?!conflict\)$)([A-Za-z]\w*(?:\/[A-Za-z]\w*)*)\)$/, '($1em $2)'],
  [/^Project "(.+)" opened \(on its bench: (.+)\)\.$/, 'Projeto "$1" aberto (na sua bancada: $2).'],   // (#7547, #7925)
  // (a bench's change: what it holds now, #7925)
  // (a first FPGA placed on a bench that held none, #7925 A3: its folder, no file moved)
  [/^its folder (\S+), its constraints file (\S+); no top module yet: the bench's own modules stay where they are \(a module's Move to moves one into it\)$/,
    'a sua pasta $1, o seu ficheiro de restrições $2; ainda sem módulo de topo: os módulos da própria bancada ficam onde estão (o Mover para de um módulo move um para ela)'],
  [/^(\S+): on its bench now: (.+)\.$/, (_, n, d) => `${n}: na sua bancada agora: ${d === 'no device' ? 'nenhum dispositivo' : d}.`],
  // (its files moved into its device's folder as it opened, #7013: core/device-folder.js deviceFolderLine)
  [/^Project "(.+)": its files moved into its device's folder, (\S+)\/ \((.+)\), its version before kept\.$/, 'Projeto "$1": os seus ficheiros foram movidos para a pasta do seu dispositivo, $2/ ($3), guardada antes a sua versão.'],
  // (its device named by the folder that has its files, #11712: core/device-folder.js folderRenamed)
  [/^Project "(.+)": its device (\S+) named (\S+), as the folder that has its files, its version before kept\.$/, 'Projeto "$1": o seu dispositivo $2 passou a chamar-se $3, como a pasta que tem os seus ficheiros, guardada antes a sua versão.'],
  [/^ERROR: Project "(.+)": its device (\S+) not named (\S+), as the folder that has its files \((.+)\): left as they were, its version before kept\.$/, 'ERROR: Projeto "$1": o seu dispositivo $2 não passou a chamar-se $3, como a pasta que tem os seus ficheiros ($4): ficaram como estavam, guardada antes a sua versão.'],
  [/^ERROR: Project "(.+)": its device (\S+) not named (\S+), as the folder that has its files \((.+?)\): not all put back, (.+), its version before kept\.$/, 'ERROR: Projeto "$1": o seu dispositivo $2 não passou a chamar-se $3, como a pasta que tem os seus ficheiros ($4): nem tudo foi reposto, $5, guardada antes a sua versão.'],
  // (a change that a stop left halfway, #11406, #11407: core/change-note.js)
  [/^Project "([^"]+)": the deletion of the devices? (.+) from the bench, stopped halfway, was finished\.$/, (_, p, w) => `Projeto "${p}": ${halfwayOff(w)}, parada a meio, foi terminada.`],
  [/^WARNING: Project "([^"]+)": the deletion of the devices? (.+) from the bench, stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, w, why) => `WARNING: Projeto "${p}": ${halfwayOff(w)}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the deletion of the devices? (.+) from the bench, stopped halfway, could be neither finished nor taken back \((.+)\): look for its folder and its board on the bench\.$/, (_, p, w, why) => `WARNING: Projeto "${p}": ${halfwayOff(w)}, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure a sua pasta e a sua placa na bancada.`],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was deleted; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi eliminado; tente de novo'],
  [/^Project "([^"]+)": the (rename|deletion|addition) of (.+), stopped halfway, was finished\.$/, (_, p, k, w) => `Projeto "${p}": ${halfway(k, w)}, parada a meio, foi terminada.`],
  [/^WARNING: Project "([^"]+)": the rename of (.+), stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, w, why) => `WARNING: Projeto "${p}": ${halfway('rename', w)}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  // (a module's move or copy from a place to another, #11608, #11619)
  [/^Project "([^"]+)": the (move|copy) of the module (\w+) to (.+), stopped halfway, was finished\.$/, (_, p, k, m, to) => `Projeto "${p}": ${halfwayMove(k, m, to)}, parada a meio, foi terminada.`],
  [/^WARNING: Project "([^"]+)": the (move|copy) of the module (\w+) to (.+), stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, k, m, to, why) => `WARNING: Projeto "${p}": ${halfwayMove(k, m, to)}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the (move|copy) of the module (\w+) to (.+), stopped halfway, could be neither finished nor taken back \((.+)\): look for (its files in both places|both names in its files)\.$/, (_, p, k, m, to, why, look) => `WARNING: Projeto "${p}": ${halfwayMove(k, m, to)}, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure ${/^its/.test(look) ? 'os seus ficheiros nos dois sítios' : 'os dois nomes nos seus ficheiros'}.`],
  // (Implement in…, #11672)
  [/^Project "([^"]+)": the implementation of the module (\w+) in (.+), stopped halfway, was finished\.$/, 'Projeto "$1": a implementação do módulo $2 em $3, parada a meio, foi terminada.'],
  [/^WARNING: Project "([^"]+)": the implementation of the module (\w+) in (.+), stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, m, to, why) => `WARNING: Projeto "${p}": a implementação do módulo ${m} em ${to}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the implementation of the module (\w+) in (.+), stopped halfway, could be neither finished nor taken back \((.+)\): look for its files in both places, and its chip on the bench\.$/, (_, p, m, to, why) => `WARNING: Projeto "${p}": a implementação do módulo ${m} em ${to}, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure os seus ficheiros nos dois sítios, e o seu chip na bancada.`],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was implemented; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi implementado; tente de novo'],
  // (Remove of used Library modules with local copies, #11672)
  [/^Project "([^"]+)": the removal of (\w+(?:, \w+)*), with local copies, stopped halfway, was finished\.$/, 'Projeto "$1": a remoção de $2, com cópias locais, parada a meio, foi terminada.'],
  [/^WARNING: Project "([^"]+)": the removal of (\w+(?:, \w+)*), with local copies, stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, m, why) => `WARNING: Projeto "${p}": a remoção de ${m}, com cópias locais, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the removal of (\w+(?:, \w+)*), with local copies, stopped halfway, could be neither finished nor taken back \((.+)\): look for its local copies and its files in lib\/\.$/, (_, p, m, why) => `WARNING: Projeto "${p}": a remoção de ${m}, com cópias locais, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure as suas cópias locais e os seus ficheiros em lib/.`],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was removed; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi removido; tente de novo'],
  // (Convert to Schematic, #11711)
  [/^Project "([^"]+)": the copy of the devices? (.+), stopped halfway, was finished\.$/, (_, p, w) => `Projeto "${p}": ${halfwayCopy(w)}, parada a meio, foi terminada.`],
  [/^WARNING: Project "([^"]+)": the copy of the devices? (.+), stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, w, why) => `WARNING: Projeto "${p}": ${halfwayCopy(w)}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the copy of the devices? (.+), stopped halfway, could be neither finished nor taken back \((.+)\): look for its folder and its board on the bench\.$/, (_, p, w, why) => `WARNING: Projeto "${p}": ${halfwayCopy(w)}, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure a sua pasta e a sua placa na bancada.`],
  [/^Project "([^"]+)": the change of the device (\S+), stopped halfway, was finished\.$/, 'Projeto "$1": a troca do dispositivo $2, parada a meio, foi terminada.'],
  [/^WARNING: Project "([^"]+)": the change of the device (\S+), stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, d, why) => `WARNING: Projeto "${p}": a troca do dispositivo ${d}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the change of the device (\S+), stopped halfway, could be neither finished nor taken back \((.+)\): look for its board on the bench, its folder and its constraints file\.$/, (_, p, d, why) => `WARNING: Projeto "${p}": a troca do dispositivo ${d}, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure a sua placa na bancada, a sua pasta e o seu ficheiro de restrições.`],
  [/^Project "([^"]+)": the conversion of the module (\S+) to a schematic, stopped halfway, was finished\.$/, 'Projeto "$1": a conversão do módulo $2 num esquemático, parada a meio, foi terminada.'],
  [/^WARNING: Project "([^"]+)": the conversion of the module (\S+) to a schematic, stopped halfway, could not be finished \((.+)\): taken back\.$/, (_, p, m, why) => `WARNING: Projeto "${p}": a conversão do módulo ${m} num esquemático, parada a meio, não pôde ser terminada (${halfwayWhy(why)}): foi desfeita.`],
  [/^WARNING: Project "([^"]+)": the conversion of the module (\S+) to a schematic, stopped halfway, could be neither finished nor taken back \((.+)\): look for its HDL file and its schematic\.$/, (_, p, m, why) => `WARNING: Projeto "${p}": a conversão do módulo ${m} num esquemático, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure o seu ficheiro HDL e o seu esquemático.`],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was changed; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi alterado; tente de novo'],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was converted; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi convertido; tente de novo'],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was moved; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi movido; tente de novo'],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was copied; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi copiado; tente de novo'],
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): nothing was renamed; try again$/, '\'$1\' foi alterado entretanto (por outra janela, separador ou ferramenta): não foi mudado nenhum nome; tente de novo'],
  [/^WARNING: Project "([^"]+)": the rename of (.+), stopped halfway, could be neither finished nor taken back \((.+)\): look for both names in its files\.$/, (_, p, w, why) => `WARNING: Projeto "${p}": ${halfway('rename', w)}, parada a meio, não pôde ser terminada nem desfeita (${halfwayWhy(why)}): procure os dois nomes nos seus ficheiros.`],
  // (left halfway still, #10853, and what the person does)
  [/^WARNING: Project "([^"]+)": the (deletion|addition) of (.+), stopped halfway, could not be finished \((.+)\)\.$/, (_, p, k, w, why) => `WARNING: Projeto "${p}": ${halfway(k, w)}, parada a meio, não pôde ser terminada (${halfwayWhy(why)}).`],
  [/^WARNING: Project "([^"]+)": its rename from "([^"]+)" to "([^"]+)", stopped halfway, could be neither finished \((.+)\) nor taken back \((.+)\)\.$/, 'WARNING: Projeto "$1": a mudança do seu nome de "$2" para "$3", parada a meio, não pôde ser terminada ($4) nem desfeita ($5).'],
  [/^(WARNING: Project .+, stopped halfway, .+) To finish it, (.+), then open the project again\.$/, (_, line, what) => `${t(line)} Para a terminar, ${toFinishPt(what)}, e volte a abrir o projeto.`],
  // (the configuration folder's files that cannot be read, #11552: server/damaged-files.js)
  [/^WARNING: Silinx's settings could not be read \(config\.json: (.+)\): their defaults are used\. The file was kept as (.+), beside it\.$/, (_, w, k) => `WARNING: as definições do Silinx não puderam ser lidas (config.json: ${w === 'damaged' ? 'danificado' : w}): são usadas as de origem. O ficheiro foi guardado como ${k}, ao lado.`],
  [/^WARNING: Silinx's file (.+) could not be read \((.+)\): what it held is not known\. It was kept as (.+), beside it\.$/, (_, f, w, k) => `WARNING: o ficheiro ${f} do Silinx não pôde ser lido (${w === 'damaged' ? 'danificado' : w}): o que guardava não é conhecido. Foi guardado como ${k}, ao lado.`],
  [/^Project "([^"]+)": its rename from "([^"]+)", stopped halfway, was finished\.$/, 'Projeto "$1": a mudança do seu nome, antes "$2", parada a meio, foi terminada.'],
  [/^WARNING: Project "([^"]+)": its rename to "([^"]+)", stopped halfway, could not be finished \((.+)\): taken back\.$/, 'WARNING: Projeto "$1": a mudança do seu nome para "$2", parada a meio, não pôde ser terminada ($3): foi desfeita.'],
  // (a git command stopped before its files passed the import gate: core/gate-mark.js)
  [/^WARNING: Project "([^"]+)": (Pull|Merge Branch|Switch Branch) stopped halfway \((.+)\): untrusted until you trust it again\.$/,
    (_, p, op, why) => `WARNING: Projeto "${p}": ${op} parou a meio (${why}): sem confiança até voltar a confiar nele.`],
  [/^WARNING: Project "([^"]+)": a (Pull|Merge Branch|Switch Branch) that another computer began may be under way: untrusted until it ends, or until you trust it again\.$/,
    (_, p, op) => `WARNING: Projeto "${p}": um ${op} que outro computador começou pode estar a decorrer: sem confiança até acabar, ou até voltar a confiar nele.`],
  // (a move that failed, undone, #7925: core/project-open.js moveIntoFolder)
  [/^ERROR: Project "(.+)": its files not moved into its device's folder, (\S+)\/ \((.+)\): left as they were, its version before kept\.$/, 'ERROR: Projeto "$1": os seus ficheiros não foram movidos para a pasta do seu dispositivo, $2/ ($3): ficaram como estavam, guardada antes a sua versão.'],
  [/^ERROR: Project "(.+)": its files not moved into its device's folder, (\S+)\/ \((.+?)\): not all put back, (.+), its version before kept\.$/, 'ERROR: Projeto "$1": os seus ficheiros não foram movidos para a pasta do seu dispositivo, $2/ ($3): nem tudo foi reposto, $4, guardada antes a sua versão.'],
  // (its bench moved to its root, format 4's, #7426; the modules its devices list moved into its Library, #7428)
  // (Move to Library, Make Local Copy: what was done, their refusals, #7430: core/library-moves.js)
  // (a module and its sub-modules, #8229: its question, what was done)
  // (each module's moves in brackets of no bracket, its tail one '; .+': no part matches the same text two ways, CodeQL js/redos, #8338, #8339)
  // (a pattern whose tail '; .+' may begin at any of many '); ' looks for the line's full stop first, (?=.*\.$): with none, it
  // fails at once, not after each tail tried to the end, quadratic, #9482)
  [/^(\w+) instantiates (.+) of (the bench|\S+): move (them|it) to the Library too, or (\w+) alone\?( \(submodules true or false\))?$/, (m, mod, subs, p, them, alone, mcp) => `${mod} instancia ${subs} ${p === 'the bench' ? 'da bancada' : `de ${p}`}: movê-${them === 'them' ? 'los' : 'lo'} também para a Biblioteca, ou só ${alone}?${mcp ? ' (submodules true ou false)' : ''}`],
  [/^Move to Library: (\w+ \([^()]+\)(?:; \w+ \([^()]+\))+); (\S+) lists them in its Modules((?:; .+)?)\.$/, (m, what, dev, tail) => `Mover para a Biblioteca: ${what}; ${dev} lista-os nos seus Módulos${tail.split('; ').slice(1).map((x) => `; ${tailPt(x)}`).join('')}.`],
  [/^(?=.*\.$)Move to Library: (\w+) \((.+?)\); (\S+) lists it in its Modules((?:; .+)?)\.$/, (m, mod, files, dev, tail) => `Mover para a Biblioteca: ${mod} (${files}); ${dev} lista-o nos seus Módulos${tail.split('; ').slice(1).map((x) => `; ${tailPt(x)}`).join('')}.`],
  // (a drawing of the bench, which has no HDL file: its HDL made in lib/, said, #8219)
  [/^Move to Library: (\w+) \(([^()]+)\)(; .+)\.$/, (m, mod, files, tail) => `Mover para a Biblioteca: ${mod} (${files})${tail.split('; ').slice(1).map((x) => `; ${tailPt(x)}`).join('')}.`],
  [/^Move to Library: (\w+) \((.+)\)\.$/, 'Mover para a Biblioteca: $1 ($2).'],
  [/^Make Local Copy: (\w+) copied into (\S+) as (\w+) \((\S+)\)(?:; its instances there renamed \((.+?)\))?; (\S+)'s top module is now (\w+); (\S+) no longer lists (\w+)\.$/, (m, mod, dev, copy, path, inst, d2, c2, d3, m3) => `Fazer Cópia Local: ${mod} copiado para ${dev} como ${copy} (${path})${inst ? `; as suas instâncias aí renomeadas (${inst})` : ''}; o módulo de topo de ${d2} é agora ${c2}; ${d3} deixa de listar ${m3}.`],   // (its top its copy, #8230)
  [/^Make Local Copy: (\w+) copied into (\S+) as (\w+) \((\S+)\); its instances there renamed \((.+)\); (\S+) no longer lists (\w+)\.$/, 'Fazer Cópia Local: $1 copiado para $2 como $3 ($4); as suas instâncias aí renomeadas ($5); $6 deixa de listar $7.'],
  // (the bench's use, #7736: its chips retargeted)
  [/^Make Local Copy: (\w+) copied into the bench as (\w+) \((\S+)\)(?:; its (\d+) chip\(s\) on the bench now of \w+)?(?:; its instances there renamed \((.+)\))?\.$/, (m, mod, copy, path, n, inst) => `Fazer Cópia Local: ${mod} copiado para a bancada como ${copy} (${path})${n ? `; os seus ${n} chip(s) na bancada agora de ${copy}` : ''}${inst ? `; as suas instâncias aí renomeadas (${inst})` : ''}.`],
  [/^Make Local Copy: (\w+) copied into (\S+) as (\w+) \((\S+)\); (\S+) no longer lists (\w+)\.$/, 'Fazer Cópia Local: $1 copiado para $2 como $3 ($4); $5 deixa de listar $6.'],
  [/^Make Local Copy: (\w+) copied into (\S+) as (\w+) \((\S+)\)(?:; its instances there renamed \((.+?)\))?(?:; (\S+)'s top module is now (\w+))?\.$/, (m, mod, dev, copy, path, inst, d2, c2) => `Fazer Cópia Local: ${mod} copiado para ${dev} como ${copy} (${path})${inst ? `; as suas instâncias aí renomeadas (${inst})` : ''}${d2 ? `; o módulo de topo de ${d2} é agora ${c2}` : ''}.`],   // (a device that did not list it, #8230)
  [/^(\S+) instantiates (\w+), which several devices have, each its own: left as it is\.$/, '$1 instancia $2, que vários dispositivos têm, cada um o seu: fica como está.'],   // (#9242)
  // (a source refused where its device does not take it, #7863: core/source-guard.js; a project opened with one, left as it is)
  [/^(\S+): (an? .+?) is not a source of (.+?): (it takes .+?)( \(left as it is: move it( to the bench \(its row's Move to ▸ Bench\))?, or remove it from the project\))?$/, (m, f, k, d, takes, left, bench) => `${f}: ${kindPt(k)} não é uma fonte ${devicePt(d)}: ${takesPt(takes)}${left ? ` (deixado como está: mova-o${bench ? ' para a bancada (Mover para ▸ Bancada da sua linha)' : ''}, ou remova-o do projeto)` : ''}`],
  // (a move or a rename that failed halfway, #9367: core/take-back.js)
  [/^Nothing was changed: what was done before the error was taken back\.$/, 'Nada foi alterado: o que tinha sido feito antes do erro foi anulado.'],
  [/^What was done before the error could not all be taken back: (.+)\.$/, 'Nem tudo o que tinha sido feito antes do erro pôde ser anulado: $1.'],
  [/^'(.+)' could not be removed entirely \((.+)\), nor made whole again \((.+)\): its complete copy is in '(.+)'$/, "'$1' não pôde ser removido por inteiro ($2), nem reposto ($3): a sua cópia completa está em '$4'"],
  [/^'(.+)' could not be deleted entirely \((.+)\), nor made whole again \((.+)\): its complete copy is in '(.+)'$/, "'$1' não pôde ser apagado por inteiro ($2), nem reposto ($3): a sua cópia completa está em '$4'"],
  [/^'(.+)' is a file, not a folder$/, "'$1' é um ficheiro, não uma pasta"],
  [/^'(.+)' is a folder, not a file$/, "'$1' é uma pasta, não um ficheiro"],
  [/^'(.+)' was not copied whole$/, "'$1' não foi copiado por inteiro"],
  [/^(\w+) is a Library module already \((\S+)\)$/, '$1 já é um módulo da Biblioteca ($2)'],
  [/^(\S+) already exists: the Library has a file of that name$/, '$1 já existe: a Biblioteca tem um ficheiro com esse nome'],
  [/^(\w+) is no Library module: its file is (\S+)$/, '$1 não é um módulo da Biblioteca: o seu ficheiro é $2'],
  [/^no device '(.*)' in the project$/, "nenhum dispositivo '$1' no projeto"],
  // (Move to ▸, #7603: core/module-moves.js; a place said: a device's id, the bench, the Library)
  [/^Move to (the bench|the Library|\S+)$/, (m, p) => `Mover para ${placePt(p)}`],
  // (a row dragged with Option / Ctrl, #8047: its question, its commands)
  [/^Copy (\w+) to (the bench|\S+)$/, (m, mod, p) => `Copiar ${mod} para ${placePt(p)}`],
  [/^Duplicate (\w+) in (the bench|\S+), or make it a Library module that (the bench|\S+) and (the bench|\S+) both use\?$/, (m, mod, to, a, b) => `Duplicar ${mod} ${to === 'the bench' ? 'na bancada' : `em ${to}`}, ou fazê-lo um módulo da Biblioteca que ${placePt(a)} e ${placePt(b)} usam ambos?`],
  [/^Duplicate in (the bench|\S+)$/, (m, p) => `Duplicar ${p === 'the bench' ? 'na bancada' : `em ${p}`}`],
  [/^Add to (the bench|\S+)$/, (m, p) => `Acrescentar ${p === 'the bench' ? 'à bancada' : `a ${p}`}`],
  [/^(?=.*\.$)Move to (the bench|\S+): (\w+) \((.+?)\)((?:; .+)?)\.$/, (m, p, mod, files, tail) => `Mover para ${placePt(p)}: ${mod} (${files})${tail.split('; ').slice(1).map((x) => `; ${tailPt(x)}`).join('')}.`],
  [/^Move to (the bench|\S+): (\w+) copied into (?:the bench|\S+) as (\w+) \((\S+)\); (the bench|\S+) keeps \w+\.$/, (m, p, mod, copy, path, from) => `Mover para ${placePt(p)}: ${mod} copiado para ${placePt(p)} como ${copy} (${path}); ${placePt(from, true)} mantém ${mod}.`],
  [/^(\w+) is still used in (the bench|the Library|\S+) \((.+)\): leave a copy there, or move it to the Library(\.?)$/, (m, mod, p, users, dot) => `${mod} ainda é usado ${p === 'the bench' ? 'na bancada' : p === 'the Library' ? 'na Biblioteca' : `em ${p}`} (${users.split(', ').map(userPt).join(', ')}): deixe lá uma cópia, ou mova-o para a Biblioteca${dot}`],
  [/^(\w+) is a hand-written HDL module: it goes in an FPGA, not in (\S+) \(a microcontroller takes a drawing, its code made in its language\)$/, '$1 é um módulo HDL escrito à mão: vai para uma FPGA, não para $2 (um microcontrolador recebe um desenho, o seu código feito na sua linguagem)'],
  [/^(\w+) is in (the bench|the Library|\S+) already$/, (m, mod, p) => `${mod} já está ${p === 'the bench' ? 'na bancada' : p === 'the Library' ? 'na Biblioteca' : `em ${p}`}`],
  [/^(\S+) already exists: (the bench|\S+) has a file of that name$/, (m, f, p) => `${f} já existe: ${placePt(p, true)} tem um ficheiro com esse nome`],
  [/^(\S+): not imported: (A module named '\w+' already exists in .+|'\w+' is a Library module \(\S+\): the Library has .+)$/, (m, f, why) => `${f}: não importado: ${t(why)}`],
  // (a name's place said, #9242: core/module-names.js takenMessage)
  [/^a module named '(\w+)' exists already in (the bench|the Library|\w+): rename it first$/, (m, n, p) => `já existe um módulo chamado '${n}' ${inPlace(p)}: mude-lhe primeiro o nome`],
  [/^A module named '(\w+)' already exists in (the bench|\w+)(: a Library module's name is every device's)?\. Choose another name\.$/, (m, n, p, l) => `Já existe um módulo chamado '${n}' ${inPlace(p)}${l ? ': o nome de um módulo da Biblioteca é de todos os dispositivos' : ''}. Escolha outro nome.`],
  [/^'(\w+)' is a Library module \((\S+)\): the Library has one of that name already\. Choose another name\.$/, "'$1' é um módulo da Biblioteca ($2): a Biblioteca já tem um com esse nome. Escolha outro nome."],
  // (an opening whose version before could not be kept, #10853: core/project-open.js, its other lines as when it was)
  [/^Project "(.+)": its version before this opening's changes could not be kept \((.+)\)\.$/, 'Projeto "$1": a sua versão anterior às alterações desta abertura não pôde ser guardada ($2).'],
  [/^Project "(.+)": its version before (\S.*)'s first save in the newer format could not be kept \((.+)\)\.$/, 'Projeto "$1": a sua versão anterior à primeira gravação de $2 no formato mais recente não pôde ser guardada ($3).'],
  [/^(.+), its version before not kept\.$/, (m, a) => t(`${a}, its version before kept.`).replace(/guardada antes a sua versão\.$/, 'sem ficar guardada antes a sua versão.')],
  [/^Project "(.+)": (.+) changed outside Silinx or with no silinx-sync line: not removed from the bench, which has no HDL \(#8219\), its text being in no version\.$/,
    'Projeto "$1": $2 alterado fora do Silinx ou sem linha silinx-sync: não retirado da bancada, que não tem HDL (#8219), por o seu texto não estar em nenhuma versão.'],
  [/^Project "(.+)": its bench moved to its root, (\S+) \((\S+) before\), its version before kept\.$/, 'Projeto "$1": a sua bancada foi movida para a sua raiz, $2 ($3 antes), guardada antes a sua versão.'],
  // (its logic analyzer's settings on its devices, #11281: core/capture-migrate.js)
  [/^Project "(.+)": its logic analyzer's settings on its bench's (FPGAs?) \((.+)\), each its own now, its version before kept\.$/, (m, p, n, l) => `Projeto "${p}": as definições do seu analisador lógico ${n === 'FPGA' ? 'na FPGA' : 'nas FPGAs'} da sua bancada (${l}), agora próprias de cada uma, guardada antes a sua versão.`],
  [/^ERROR: Project "(.+)": its logic analyzer's settings not put on its devices \((.+)\): (?:not all put back, (.+)|left as it was), its version before kept\.$/, (m, p, e, l) => `ERROR: Projeto "${p}": as definições do seu analisador lógico não foram postas nos seus dispositivos (${t(e)}): ${l ? `nem tudo reposto, ${l}` : 'deixado como estava'}, guardada antes a sua versão.`],
  // (its device's settings on its bench's part, format 5's, #7892)
  [/^Project "(.+)": its device's settings \((.+)\) on its bench's part, (\S+), its version before kept\.$/, 'Projeto "$1": as definições do seu dispositivo ($2) na sua peça da bancada, $3, guardada antes a sua versão.'],
  // (its description in format 6, what it is read from its bench, #7925; one that said otherwise, its bench's kept; one not written)
  [/^Project "(.+)": its description in format 6, what it is \(its top, profile, board and device\) read from its bench, (\S+), its version before kept\.$/, 'Projeto "$1": a sua descrição no formato 6, o que é (o seu topo, perfil, placa e dispositivo) lido da sua bancada, $2, guardada antes a sua versão.'],
  [/^WARNING: Project "(.+)": its silinx\.json said (.+), which its bench, (\S+), does not hold: what it holds kept \((.+)\)\.$/, 'WARNING: Projeto "$1": o seu silinx.json dizia $2, que a sua bancada, $3, não tem: mantido o que ela tem ($4).'],
  [/^ERROR: Project "(.+)": its description not written in format 6 \((.+)\): left as it was, its version before kept\.$/, 'ERROR: Projeto "$1": a sua descrição não foi escrita no formato 6 ($2): ficou como estava, guardada antes a sua versão.'],
  [/^ERROR: Project "(.+)": its description not written in format 6 \((.+?)\): not all put back, (.+), its version before kept\.$/, 'ERROR: Projeto "$1": a sua descrição não foi escrita no formato 6 ($2): nem tudo foi reposto, $3, guardada antes a sua versão.'],
  [/^Project "(.+)": the modules its devices list moved into its Library, lib\/ \((.+)\), its version before kept\.$/, 'Projeto "$1": os módulos que os seus dispositivos listam foram movidos para a sua Biblioteca, lib/ ($2), guardada antes a sua versão.'],
  // (its device's folder renamed with its board, #7410: core/device-folder.js folderMovedLine)
  [/^Its device's folder (\S+)\/ renamed (\S+)\/ with its (board|device)\.$/, (m, a, b, w) => `A pasta do seu dispositivo, ${a}/, mudou de nome para ${b}/ com ${w === 'board' ? 'a sua placa' : 'o seu dispositivo'}.`],
  // New Source… (web/js/new-source.js): its type, its language
  [/^Created (.+?)(?: \((VHDL(?:-93|-2008)?|Verilog)\))? '(\S+)'\.$/, (m, type, lang, p) => `Nova fonte criada: ${t(type)}${lang ? ` (${lang})` : ''} '${p}'.`],
  // a drawing's HDL made (web/js/drawings.js, core/drawing-sync.js)
  [/^(\S+) generated from (\S+) \(every source has its HDL\)$/, '$1 gerado a partir de $2 (todas as fontes têm o seu HDL)'],
  [/^(\S+) generated from (\S+) \(its HDL file (\S+) was removed from the project\)$/, '$1 gerado a partir de $2 (o seu ficheiro HDL $3 foi removido do projeto)'],
  [/^(\S+) generated from (\S+) \(its HDL file (\S+) is no longer in the project folder\)$/, '$1 gerado a partir de $2 (o seu ficheiro HDL $3 já não está na pasta do projeto)'],
  [/^(\S+) generated from (\S+) \((\S+) holds something else\)$/, '$1 gerado a partir de $2 ($3 contém outra coisa)'],
  [/^(\S+) replaced by the HDL generated from (\S+), linked to it$/, '$1 substituído pelo HDL gerado a partir de $2, ligado a ele'],
  [/^(\S+) generated again from (\S+), back in the project$/, '$1 gerado de novo a partir de $2, de volta ao projeto'],
  // (a top's generics for its board: core/board-generics.js topForBoardText)
  [/^(\S+): (\w+ = \w+(?:, \w+ = \w+)*), the (.+)'s (clock[\w, ]*) \(the defaults of its generics\)\.$/, (m, f, v, b, what) =>
    `${f}: ${v}, ${what.replace('clock', 'o relógio').replace('inputs', 'as entradas').replace('LEDs', 'os LEDs').replace('display', 'o mostrador').replace(' and ', ' e ')} da ${b} (os valores por omissão dos seus genéricos).`],
  [/^WARNING: (\S+): (\w+) was (\w+)(?:, not the (.+)'s (\w+))?: it is now the (.+)'s, (\w+)\.$/, (m, f, n, v, was, w, now, x) =>
    `WARNING: ${f}: ${n} era ${v}${was ? `, não o da ${was}, ${w}` : ''}: é agora o da ${now}, ${x}.`],
  [/^WARNING: (\S+): (\w+) is (\S+), kept as written: the (.+)'s is (\w+)\.$/, 'WARNING: $1: $2 é $3, mantido como está escrito: o da $4 é $5.'],
  // (vga-fpga's pixels' clock: core/example-clock.js clockForBoardLine, #10609)
  [/^(\S+): its pixels' clock, ([\d.]+) MHz, made from the (.+)'s, slower than a pixel's 25 MHz, by (\S+)\.$/, '$1: o relógio dos seus píxeis, $2 MHz, feito a partir do da $3, mais lento do que os 25 MHz de um píxel, por $4.'],
  [/^(\S+): its pixels' clock, ([\d.]+) MHz, made from the (.+)'s, no whole multiple of a pixel's 25 MHz, by (\S+)\.$/, '$1: o relógio dos seus píxeis, $2 MHz, feito a partir do da $3, que não é um múltiplo inteiro dos 25 MHz de um píxel, por $4.'],
  [/^(\S+): its pixels' clock from the (.+)'s own again; (\S+) taken away\.$/, '$1: o relógio dos seus píxeis é de novo o da $2; $3 retirado.'],
  [/^(\S+): its pixels' clock from the (.+)'s own again\.$/, '$1: o relógio dos seus píxeis é de novo o da $2.'],
  // (gates-fpga on a board whose switches read '0' when on or whose LEDs light at '0', #9753: core/example-levels.js)
  [/^(\S+): an inverter, (\w+), after the switches, which read '0' when on on the (.+); its test bench and its stimuli inverted with it\.$/,
    "$1: um inversor, $2, a seguir aos interruptores, que na $3 dão '0' quando ligados; a sua bancada de teste e os seus estímulos invertidos com ele."],
  [/^(\S+): its inverter (\w+) taken away, the (.+)'s switches read '1' when on; its test bench and its stimuli as the example's\.$/,
    "$1: o seu inversor $2 retirado, os interruptores da $3 dão '1' quando ligados; a sua bancada de teste e os seus estímulos como os do exemplo."],
  [/^(\S+): an inverter, (\w+), before the LEDs, which light at '0' on the (.+); its test bench and its stimuli inverted with it\.$/,
    "$1: um inversor, $2, antes dos LEDs, que na $3 acendem com '0'; a sua bancada de teste e os seus estímulos invertidos com ele."],
  [/^(\S+): its inverter (\w+) taken away, the (.+)'s LEDs light at '1'; its test bench and its stimuli as the example's\.$/,
    "$1: o seu inversor $2 retirado, os LEDs da $3 acendem com '1'; a sua bancada de teste e os seus estímulos como os do exemplo."],
  [/^(\S+): its module made$/, '$1: o seu módulo gerado'],
  [/^(\S+) updated from (\S+)$/, '$1 atualizado a partir de $2'],
  [/^(\S+) is in VHDL-2008, its own: its HDL made in it \(process\(all\)\)$/, '$1 está em VHDL-2008, a sua própria: o seu HDL feito nela (process(all))'],
  [/^(\S+) is in VHDL-2008, its project's: its HDL made in it \(process\(all\)\)$/, '$1 está em VHDL-2008, a do seu projeto: o seu HDL feito nela (process(all))'],
  // (a drawing's HDL file checked against it, #5872: core/drawing-sync.js)
  [/^(\S+) updated from (\S+) \(the drawing was changed outside Silinx\)$/, '$1 atualizado a partir de $2 (o desenho foi alterado fora do Silinx)'],
  [/^(\S+) updated from (\S+) \(its text before, from a file with no silinx-sync line, is kept in version (\S+)\)$/, '$1 atualizado a partir de $2 (o seu texto anterior, de um ficheiro sem linha silinx-sync, fica guardado na versão $3)'],
  [/^(\S+) updated from (\S+) \(its text before could not be kept in a version: (.+)\)$/, '$1 atualizado a partir de $2 (o seu texto anterior não pôde ser guardado numa versão: $3)'],
  [/^(\S+) is made from (\d+) drawings, (.+): this run uses (\S+)\. Remove from the project those you do not want, and run again\.$/, '$1 é gerado a partir de $2 desenhos, $3: esta execução usa $4. Retire do projeto os que não quer e execute de novo.'],
  [/^(\S+) was changed outside Silinx: made again from (\S+), the drawing being its source; the changed file is kept in version (\S+) \("(.+)"\)\.$/,
    '$1 foi alterado fora do Silinx: gerado de novo a partir de $2, o desenho sendo a sua fonte; o ficheiro alterado fica guardado na versão $3 ("$4").'],
  [/^(\S+) was changed outside Silinx: made again from (\S+), the drawing being its source; the changed file could not be kept in a version: (.+)\.$/,
    '$1 foi alterado fora do Silinx: gerado de novo a partir de $2, o desenho sendo a sua fonte; o ficheiro alterado não pôde ser guardado numa versão: $3.'],
  [/^the drawings' HDL files not checked: (.+)$/, 'os ficheiros HDL dos desenhos não foram verificados: $1'],
  // (a module's symbol in step with its interface, #5872: core/symbol-sync.js)
  [/^(\S+) updated: the ports of (\S+) changed$/, '$1 atualizado: os portos de $2 mudaram'],
  [/^(\S+) updated: the ports of (\S+) changed \((.+)\)$/, (m, f, mod, what) => `${f} atualizado: os portos de ${mod} mudaram (${what.replace(/\badded\b/g, 'acrescentados').replace(/\bremoved\b/g, 'removidos')})`],
  [/^(\S+): (\d+) instance\(s\) of (\S+) out of date \((.+)\): Update Symbol \(its right-click menu\) or update_symbols updates them, their wires kept\.$/,
    '$1: $2 instância(s) de $3 desatualizada(s) ($4): Atualizar Símbolo (o seu menu de botão direito) ou update_symbols atualiza-as, mantendo os seus fios.'],
  // Remove from Project (web/js/design.js)
  [/^Removed (\S+) and its HDL file (\S+) from the project \(the files are kept in the project folder\)\.$/, 'Removidos do projeto $1 e o seu ficheiro HDL $2 (os ficheiros ficam na pasta do projeto).'],
  // (one Remove, #7625: a Library module's uses named, each removed)
  [/^(\S+) is used (\d+) times?: (.+)\.$/, (m, mod, n, list) => `${mod} é usado ${n} ${n === '1' ? 'vez' : 'vezes'}: ${list.split(', ').map(usePt).join(', ')}.`],
  // (a used Library module's Remove asked, #8231: core/library-moves.js inUseQuestion)
  [/^(\S+ is used \d+ times?: .+\.) Remove (\w+) \(its instances then shown as missing\), or make a local copy of it in each place that uses it\?( \(in_use remove or copy\))?$/, (m, w, mod, mcp) => `${t(w)} Remover ${mod} (as suas instâncias ficam então em falta), ou fazer uma cópia local dele em cada sítio que o usa?${mcp ? ' (in_use remove ou copy)' : ''}`],
  [/^(\S+) no longer lists (\S+)\.$/, '$1 deixa de listar $2.'],
  [/^(\S+) is no longer (\S+)'s top module: (\S+) has none\.$/, '$1 deixa de ser o módulo de topo de $2: $3 fica sem nenhum.'],
  [/^(\S+) \((\S+)\) deleted from the bench\.$/, '$1 ($2) apagado da bancada.'],
  [/^Removed (\d+) uses$/, 'Removidos $1 usos'],
  // (a missing module's references removed, #7940: core/module-remove.js)
  [/^(\S+) removed from the project: its source is missing, no file to delete\.$/, '$1 removido do projeto: a sua fonte está em falta, nenhum ficheiro a apagar.'],
  [/^(\S+) is not used on the bench: nothing to remove \(an instance of it in another module is that module's code\)$/, '$1 não é usado na bancada: nada a remover (uma instância dele noutro módulo é código desse módulo)'],
  [/^Removed (\S+) from (\S+)$/, 'Removido $1 de $2'],
  [/^Removed (.+) from the project \(the file is kept in the project folder\)\.$/, 'Removido $1 do projeto (o ficheiro fica na pasta do projeto).'],
  // (the files deleted too, #5720: core/project-entries.js removedMessage)
  [/^Removed (\S+) and its HDL file (\S+) from the project and deleted them( \(moved to the workspace's \.trash folder\))?\.$/, (m, a, b, tr) => `Removidos do projeto ${a} e o seu ficheiro HDL ${b}, e apagados${tr ? ' (movidos para a pasta .trash da área de trabalho)' : ''}.`],
  [/^Removed (.+) from the project and deleted it( \(moved to the workspace's \.trash folder\))?\.$/, (m, a, tr) => `Removido ${a} do projeto, e apagado${tr ? ' (movido para a pasta .trash da área de trabalho)' : ''}.`],
  // Open Project's Delete (#5785, web/js/open-project-delete.js, core/project-delete.js): the question, the console's lines
  [/^Delete (?:the project '(.+)'|these (\d+) projects)\?\n((?:'.+'\n)*)\n(Its folder is|Their folders are|It is|They are) (?:moved to the workspace's \.trash folder|deleted from this browser's storage)\.(?:\n'(.+)' is open: it is closed first\.)?\nThis cannot be undone\.$/,
    (m, one, n, list, who, open) => `${one ? `Apagar o projeto '${one}'?` : `Apagar estes ${n} projetos?`}\n${list}\n${{ 'Its folder is': 'A sua pasta é movida', 'Their folders are': 'As suas pastas são movidas', 'It is': 'É apagado', 'They are': 'São apagados' }[who]}${/folder/.test(who) ? ' para a pasta .trash da área de trabalho' : ' do armazenamento deste navegador'}.${open ? `\n'${open}' está aberto: é fechado primeiro.` : ''}\nNão se pode anular.`],
  [/^Project '(.+)' deleted( \(moved to the workspace's \.trash folder\))?\.$/, (m, p, tr) => `Projeto '${p}' apagado${tr ? ' (movido para a pasta .trash da área de trabalho)' : ''}.`],
  [/^Project '(.+)' closed, to be deleted\.$/, "Projeto '$1' fechado, para ser apagado."],
  [/^'(.+)' is not deleted while a process of it runs: stop it \(or wait for it to finish\) first\.$/, "'$1' não é apagado enquanto um processo dele corre: pare-o (ou espere que termine) primeiro."],
  // (core/build-folder.js)
  [/^'(build(?:\/\w+)*)' is a link, not a folder of the project: remove the link, then build again(\.?)$/, "'$1' é uma ligação, não uma pasta do projeto: remova a ligação e compile de novo$2"],
  // (a device whose build cannot follow it, #11296, core/bench-device-moves.js)
  [/^'(\w+)' is not (renamed|removed) while a process of '(.+)' runs: stop it \(or wait for it to finish\) first(\.?)$/, (m, d, w, p, e) => `'${d}' não é ${w === 'renamed' ? 'renomeado' : 'removido'} enquanto um processo de '${p}' corre: pare-o (ou espere que termine) primeiro${e}`],
  [/^the project '([^']+)' is not renamed: the MCP server's record of the projects it cloned could not be kept \((?:(mcp-clones\/\S+) in Silinx's configuration folder cannot be read \((.+)\)|(.+))\)\. Check Silinx's configuration folder, then rename it again\.$/,
    (m, p, f, why, code) => `o projeto '${p}' não é renomeado: o registo do servidor MCP dos projetos que clonou não pôde ser guardado (${f ? `${f}, na pasta de configuração do Silinx, não pode ser lido (${why})` : code}). Verifique a pasta de configuração do Silinx e renomeie-o de novo.`],
  [/^the build of '(\w+)' \((build\/nodes\/\w+)\) could not be moved \((.+)\): close what holds its files open, then try again(\.?)$/, "a compilação de '$1' ($2) não pôde ser movida ($3): feche o que tem os seus ficheiros abertos e tente de novo$4"],
  [/^'(.+)' is not deleted while it is shared live: stop sharing it first\.$/, "'$1' não é apagado enquanto é partilhado em direto: pare de o partilhar primeiro."],
  [/^the link of '([\w-]+)' to its GitHub repository was not moved to '([\w-]+)' \((.*)\): '\2' is no clone of it, and a new project named '\1' would be\.$/, "a ligação de '$1' ao seu repositório do GitHub não foi movida para '$2' ($3): '$2' não é um clone dele, e um projeto novo com o nome '$1' seria."],
  // (an Undo's or a Redo's file that could not be removed, #10854: web/js/history.js)
  [/^([^:]+): ([^:]+) could not be removed \((.*)\): it stays in the project's folder\.$/, (m, l, p, why) => `${t(l)}: ${p} não pôde ser removido (${why}): fica na pasta do projeto.`],
  // (the browser edition's versions its storage refused to move or delete, #10557: core/project-rename.js, project-delete.js)
  [/^the versions of '([\w-]+)' were not moved to '([\w-]+)' \((.*)\): '\2' has none of them, and a new project named '\1' would get them\.$/, "as versões de '$1' não foram movidas para '$2' ($3): '$2' não tem nenhuma delas, e um projeto novo com o nome '$1' ficaria com elas."],
  [/^the versions of '([\w-]+)' were not deleted \((.*)\): they still take room in this browser's storage, and no project has them\.$/, "as versões de '$1' não foram apagadas ($2): ainda ocupam espaço no armazenamento deste navegador, e nenhum projeto as tem."],
  [/^the versions of '([\w-]+)' were not deleted \((.*)\): a new project named '\1' would get them\.$/, "as versões de '$1' não foram apagadas ($2): um projeto novo com o nome '$1' ficaria com elas."],
  [/^'(.+)' is another person's project, followed live: it is not deleted\.$/, "'$1' é o projeto de outra pessoa, seguido em direto: não é apagado."],
  // Edit ▸ Undo / Redo of a project's command (web/js/app.js): the command's name
  // (in a project shared live with editors, #5739: a command's change and a later one in the same places)
  [/^(Undo|Redo): (.+?): not (?:undone|redone): (.+) changed since in the same places; the project kept as it is\.$/, (m, w, a, p) => `${w === 'Undo' ? 'Anular' : 'Refazer'}: ${t(a)}: não ${w === 'Undo' ? 'anulado' : 'refeito'}: ${p} alterado desde então nos mesmos sítios; o projeto mantido como está.`],
  [/^(Undo|Redo): (.+)\.$/, (m, w, a) => `${w === 'Undo' ? 'Anular' : 'Refazer'}: ${t(a)}.`],
  // Rename… (web/js/rename.js, core/rename-module.js)
  [/^Rename: (.+)\.$/, (m, parts) => `Mudar o Nome: ${parts.split('; ').map(renamed).join('; ')}.`],
  // Duplicate… (#5862): the copy, its modules, the files with it; its refusals
  [/^Duplicate: (.+)\.$/, (m, p) => `Duplicar: ${p.replace(/module '(.+?)' copied as '(.+?)'/g, "módulo '$1' copiado como '$2'").replace(/ \((.+) with it\)$/, ' (com $1)')}.`],
  [/^(\S+) is written by Silinx itself: it is not duplicated\.$/, '$1 é escrito pelo próprio Silinx: não é duplicado.'],
  [/^(\S+) is not a text file: it is not duplicated\.$/, '$1 não é um ficheiro de texto: não é duplicado.'],
  [/^(\S+) cannot be read: it is not duplicated\.$/, '$1 não pode ser lido: não é duplicado.'],
  [/^no file '(.+)' in the project$/, "nenhum ficheiro '$1' no projeto"],
  [/^(\S+) declares the package '(.+)': a copy would declare it twice\.$/, "$1 declara o pacote '$2': uma cópia declará-lo-ia duas vezes."],
  [/^(\S+) declares (several modules|no module): only its file's name is chosen\.$/, (m, f, w) => `${f} declara ${w === 'no module' ? 'nenhum módulo' : 'vários módulos'}: só se escolhe o nome do seu ficheiro.`],
  [/^The copy keeps the file's kind: its name ends in (\S+)\.$/, 'A cópia mantém o tipo do ficheiro: o seu nome termina em $1.'],
  [/^no free name for a copy of (\S+)$/, 'nenhum nome livre para uma cópia de $1'],
  // Export Project (web/js/menus.js)
  [/^Exported (\S+): the whole Silinx project \(silinx\.json \+ all project files, (\d+) KB\)\.$/, 'Exportado $1: o projeto Silinx inteiro (silinx.json + todos os ficheiros do projeto, $2 KB).'],
  [/^Exported (\S+): Xilinx ISE project (\S+) \+ its sources \((\d+) KB\)\.$/, 'Exportado $1: o projeto Xilinx ISE $2 + as suas fontes ($3 KB).'],
  // Import Project (web/js/project-zip-dialogs.js): its counts as they are written
  [/^Imported (Silinx|Xilinx ISE) project '(.+)' \((.+)\)\.$/, (m, k, p, n) => `Importado o projeto ${k} '${p}' (${counts(n)}).`],
  [/^Importing folder '(.+)': (.+)\.$/, (m, f, n) => `A importar a pasta '${f}': ${counts(n.replace(/(\d+) (?:build|ISE output)\/hidden file\(s\) skipped/, '$1 ficheiro(s) gerado(s)/oculto(s) ignorado(s)'))}.`],
  [/^files listed in silinx\.json but not in the (folder|zip): (.+)$/, (m, w, f) => `ficheiros listados em silinx.json mas não ${w === 'zip' ? 'no zip' : 'na pasta'}: ${f}`],
  [/^files referenced by the \.xise but not found: (.+)$/, 'ficheiros referidos pelo .xise mas não encontrados: $1'],
  // the wizards' sources (web/js/clock-wizard.js, bram-wizard.js, modwizard.js, chart-wizards.js, tt-wizard.js,
  // petri-wizard.js, circuit-wizard.js) and Save as Test Bench (web/js/viewers.js)
  [/^Clocking Wizard: (created|wrote again) (\S+), the module (\S+): (.+)\.$/, (m, w, p, n, o) => `Assistente de Relógio: ${w === 'created' ? 'criou' : 'reescreveu'} ${p}, o módulo ${n}: ${o}.`],
  [/^Block Memory: (created|wrote again) (\S+), the module (\S+): (\d+) x (\d+), (.+)\.$/, (m, w, p, n, d, b, s) => `Memória de Bloco: ${w === 'created' ? 'criou' : 'reescreveu'} ${p}, o módulo ${n}: ${d} x ${b}, ${s === 'inferable HDL' ? 'HDL inferível' : s}.`],
  [/^Module Wizard: created (\S+) \((VHDL|Verilog), (sequential|combinational)\)\. Fill in the TODO comments with the logic\.$/,
    (m, p, l, k) => `Assistente de Módulo: criou ${p} (${l}, ${k === 'sequential' ? 'sequencial' : 'combinatório'}). Preencha os comentários TODO com a lógica.`],
  [/^Schematic Wizard: created (\S+) with (\d+) I\/O marker\(s\)\.$/, 'Assistente de Esquemático: criou $1 com $2 marcador(es) de E/S.'],
  [/^(.+ Wizard): created (\S+) with (\d+) input\(s\), (\d+) output\(s\) and (\d+) state\(s\)\.$/, (m, w, p, i, o, s) => `${t(w)}: criou ${p} com ${i} entrada(s), ${o} saída(s) e ${s} estado(s).`],
  [/^(.+ Wizard): created (\S+) with (\d+) input\(s\) and (\d+) output\(s\)\.$/, (m, w, p, i, o) => `${t(w)}: criou ${p} com ${i} entrada(s) e ${o} saída(s).`],
  [/^Digital Electronic Circuit Wizard: created (\S+) \((.+), (\d+) part\(s\), (\d+) wire\(s\)\)\.$/, (m, p, a, n, w) => `Assistente de Circuito Eletrónico Digital: criou ${p} (${t(a)}, ${n} peça(s), ${w} fio(s)).`],
  [/^(\S+ Wizard): created (\S+) for '(.+)', (\d+) net\(s\) on pins\.$/, (m, w, p, top, n) => `${t(w)}: criou ${p} para '${top}', ${n} rede(s) em pinos.`],
  [/^Save as Test Bench: created (?:the test bench (\S+)|(\S+)) from the stimuli of '(.+)' \((\d+) cycle\(s\)\); click (\S+) in the Simulation tab \(or Simulate in its menu\) to simulate it and check the design\.$/,
    (m, name, p, mod, n, tb) => `Guardar como Bancada de Teste: criou ${name ? `a bancada de teste ${name}` : p} a partir dos estímulos de '${mod}' (${n} ciclo(s)); clique em ${tb} no separador Simulação (ou em Simular no seu menu) para a simular e verificar o projeto.`],
  // (a drawing's signal renamed everywhere, #7644: core/signal-rename.js, core/rename-signal-project.js)
  [/^(Input|Output|Register|Clock|Reset) (\w+) renamed (\w+)(?: \((\d+) uses? renamed\))?(?:; (\d+) other file\(s\) updated: (.+))?$/, (m, r, a, b, n, k, list) =>
    `${SIGNAL_ROLE[r]} ${a} renomead${r === 'Input' || r === 'Output' ? 'a' : 'o'} ${b}${n ? ` (${n} ${n === '1' ? 'uso renomeado' : 'usos renomeados'})` : ''}${k ? `; ${k} outro(s) ficheiro(s) atualizado(s): ${list}` : ''}`],
  [/^(\w+): a name is needed$/, '$1: é preciso um nome'],
  [/^'(.*)' is not a valid name: letters, digits and _, starting with a letter \(no __, no _ at its end\)$/, "'$1' não é um nome válido: letras, dígitos e _, a começar por uma letra (sem __, sem _ no fim)"],
  [/^'(.*)' is a reserved word of (.+): choose another name$/, (m, n, l) => `'${n}' é uma palavra reservada de ${l.replace(' and ', ' e ')}: escolha outro nome`],
  [/^'(.*)' is already a name of (\w+): choose another name$/, "'$1' já é um nome de $2: escolha outro nome"],
  [/^(\w+) has no signal '(.*)'$/, "$1 não tem nenhum sinal '$2'"],
  [/^(\S+): (\S+) \((\w+)\) has no pin (\w+): its symbol is out of date \(Update Symbol\)$/, '$1: $2 ($3) não tem o pino $4: o seu símbolo está desatualizado (Atualizar Símbolo)'],
  [/^(\S+): (\d+) instance\(s\) of (\w+) connected by \.\*: its port (\w+) is now (\w+), connect it by name$/, '$1: $2 instância(s) de $3 ligada(s) por .*: o seu porto $4 é agora $5, ligue-o pelo nome'],
];
