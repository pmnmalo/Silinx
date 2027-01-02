// Portuguese of the console's own lines (#6274): the interface's lines written where a process's go (console.js uiLog)
// and the application's (appLog), which no scan read before: a file saved, a folder renamed, the start-up's, the
// implementation's checks, the exercises' and the labs', a link opened, Try it's, the wizards'. A line's
// ERROR: / WARNING: / INFO: tag is kept by the console (appText); the patterns are of the rest, a message's own text
// (an error's) translated after them. Merged into the dictionary of i18n.js.
import { processPt, t, diagText } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

// where a file was changed: outside Silinx, in another tab, by a Git command of the page's (#9544: said in web/js/i18n-git.js),
// by the owner of a project followed (their name as it is)
const changedWhere = w => (w === 'outside Silinx' ? 'fora do Silinx' : w === 'in another tab' ? 'noutro separador' : t(w) !== w ? t(w) : `por ${w.slice(3)}`);

// a kind of part in words (core/board-constraints.js KIND_WORDS, #8356)
const KIND_PT = { 'a clock': 'um relógio', 'an LED': 'um LED', 'a switch or a button': 'um interruptor ou um botão', 'a button or a switch': 'um botão ou um interruptor',
  'a display\'s segment': 'um segmento de um mostrador', 'a display\'s point': 'o ponto de um mostrador', 'a digit\'s anode': 'o ânodo de um dígito',
  'a serial input': 'uma entrada série', 'a serial output': 'uma saída série', 'a VGA red line': 'uma linha do vermelho da VGA', 'a VGA green line': 'uma linha do verde da VGA',
  'a VGA blue line': 'uma linha do azul da VGA', 'the VGA HSYNC': 'o HSYNC da VGA', 'the VGA VSYNC': 'o VSYNC da VGA' };
const kindPt = (k) => KIND_PT[k] ?? k;

// a design's errors in one line, "a; b" (#9995), each in Portuguese: up to a '; ' that ends one (a message may have its own)
const eachError = (errs) => {
  const parts = errs.split('; '), out = [];
  while (parts.length) {
    const n = parts.findIndex((x, k) => diagText(parts.slice(0, k + 1).join('; ')) !== parts.slice(0, k + 1).join('; ')) + 1 || 1;
    out.push(diagText(parts.splice(0, n).join('; ')));
  }
  return out.join('; ');
};
// (what stands for a real device of the bench: core/bench-real.js realWord)
const REAL = { 'real board': 'uma placa real', QEMU: 'um QEMU' };

const whoseChange = who => ({ your: 'a sua alteração', a: 'uma alteração' })[who] ?? 'a alteração de outro programa';
export const CONSOLE_PT = {
  // (the help of an error drawn in Portuguese, #9788: web/js/diaghelp.js)
  'In English': 'Em inglês',
  // (a Simulate run's triggers, #5497: web/js/bench-triggers-ui.js)
  'Triggers…': 'Disparos…', 'Triggers': 'Disparos', 'Add Trigger': 'Adicionar Disparo', 'Remove the trigger': 'Remover o disparo',
  'What stops the run: a pin\'s edge, a UART byte, an SPI or an I²C transfer': 'O que para a simulação: um flanco de um pino, um byte da UART, uma transferência SPI ou I²C',
  'No trigger: the run stops at its time.': 'Nenhum disparo: a simulação para no seu tempo.', 'What stops the run': 'O que para a simulação', 'The signal it watches': 'O sinal que observa',
  'Edge': 'Flanco', 'The edge': 'O flanco', 'Any edge': 'Qualquer flanco', 'UART byte': 'Byte da UART', 'SPI transfer': 'Transferência SPI', 'I²C transfer': 'Transferência I²C',
  'Read or write': 'Leitura ou escrita', 'Byte': 'Byte', 'Data byte': 'Byte de dados', 'any value': 'qualquer valor',
  'A value as 0x41, 65 or \'A\'; empty: any': 'Um valor como 0x41, 65 ou \'A\'; vazio: qualquer',
  // (a device deleted from the bench, #7570: its confirmation's title)
  'Delete Device': 'Apagar Dispositivo',
  // (a device changed for another board, #7604: its menus' item, its dialog's)
  'Change': 'Mudar', 'What changes:': 'O que muda:',
  'The device database could not be loaded (is the Silinx server running?).': 'A base de dados dos dispositivos não pôde ser carregada (o servidor Silinx está a correr?).',   // (its item, Alterar…, Sharing's; its title, Mudar o Dispositivo, Device Change's)
  'A version of the project is kept first; one Undo brings it back.': 'Uma versão do projeto é guardada antes; um Anular trá-lo de volta.',
  // (a device placed on the bench, its command's name: its Undo's, #7536)
  'Place Device': 'Colocar Dispositivo', 'Place Devices': 'Colocar Dispositivos',
  // (a processor's breakpoints and Step, #6565: loaded after start-up as this dictionary)
  'Breakpoint (a click clears it)': 'Ponto de paragem (um clique tira-o)',
  // (the debugger's steps, #6609)
  'Step Into': 'Entrar', 'To the next line, into a call': 'Até à linha seguinte, entrando numa chamada',
  'Step Over': 'Passar', 'To the next line, a call run through': 'Até à linha seguinte, uma chamada corrida até ao fim',
  'Step Out': 'Sair', 'Until the routine returns': 'Até a rotina retornar',
  // (by instruction, #4690: a Zynq's compiled PS program)
  'Step Instruction': 'Passo de Instrução', 'To the processor\'s next instruction': 'Até à instrução seguinte do processador',
  'Set a breakpoint at this instruction, for this run': 'Pôr um ponto de paragem nesta instrução, para esta simulação',
  'Debugger': 'Depurador',   'Run to Cursor': 'Correr até ao Cursor', 'Run to the line of the editor\'s cursor': 'Correr até à linha do cursor do editor',
  // (Try it a processor's routine, #6577: web/js/try-routine-ui.js, loaded after start-up as this dictionary)
  'Call': 'Chamar', 'Close Try it': 'Fechar Experimentar', 'The routine called: one of the program\'s labels': 'A rotina chamada: um dos rótulos do programa',
  'Its input registers, as name=value': 'Os seus registos de entrada, como nome=valor', 'Call the routine with these registers, until it returns': 'Chamar a rotina com estes registos, até retornar',
  'The function called: one of this file\'s': 'A função chamada: uma deste ficheiro', 'Its arguments, separated by commas': 'Os seus argumentos, separados por vírgulas',   // (#6592)
  'Build the sketch with a caller and call the function': 'Construir o sketch com uma chamada e chamar a função',
  'Build the program with a caller by XC16 and call the function': 'Construir o programa com uma chamada pelo XC16 e chamar a função',   // (a PIC24's C, #6652)
  'Build the program with a caller by clang and call the function': 'Construir o programa com uma chamada pelo clang e chamar a função',   // (an STM32's C, #7081)
  'Build the program with a caller by msp430-elf-gcc and call the function': 'Construir o programa com uma chamada pelo msp430-elf-gcc e chamar a função',   // (an MSP430's C, #7082)
  'Its arguments, as Python\'s, separated by commas': 'Os seus argumentos, como em Python, separados por vírgulas', 'Call the function on its device, as Simulate runs it': 'Chamar a função no seu dispositivo, como Simular o corre',   // (#6603)
  'Try it: open the RTL schematic of the module at the cursor and try it, its inputs set by hand': 'Experimentar: abrir o esquemático RTL do módulo onde está o cursor e experimentá-lo, com as entradas definidas à mão',   // (#9243)
  'Try it: call a routine or a function of this program, see what it did': 'Experimentar: chamar uma rotina ou uma função deste programa, ver o que fez',
  'No template made: the exercise has problems.': 'Nenhum modelo feito: o exercício tem problemas.',
  'Expected from the Reference fills a vectors test: select one.': 'Esperado da Referência preenche um teste de vetores: selecione um.',
  'Expected from the Reference fills a run test: select one.': 'Esperado da Referência preenche um teste de execução: selecione um.',
  'Back-annotate Pin Locations: every port already has a LOC in the UCF (nothing to add).': 'Anotar a Localização dos Pinos: todos os portos já têm um LOC no UCF (nada a acrescentar).',
  'Stopping…': 'A parar…',
  // (the logic analyzer's, web/js/capture-ui.js)
  'Logic Analyzer Settings: the design has no top module that elaborates: correct it first (Check Syntax).': 'Definições do Analisador Lógico: o projeto não tem um módulo de topo que elabore: corrija-o primeiro (Verificar Sintaxe).',
  'Logic analyzer: no capture (Implement adds none).': 'Analisador lógico: nenhuma captura (Implementar não acrescenta nenhuma).',
  'Analyze Design Using the Logic Analyzer: the project has no capture: Logic Analyzer Settings first.': 'Analisar o Projeto com o Analisador Lógico: o projeto não tem captura: primeiro as Definições do Analisador Lógico.',
  'Analyze Design Using the Logic Analyzer: the device has no capture: Logic Analyzer Settings first.': 'Analisar o Projeto com o Analisador Lógico: o dispositivo não tem captura: primeiro as Definições do Analisador Lógico.',
  'Analyze Design Using the Logic Analyzer: the design has no top module that elaborates: correct it first (Check Syntax).': 'Analisar o Projeto com o Analisador Lógico: o projeto não tem um módulo de topo que elabore: corrija-o primeiro (Verificar Sintaxe).',
  'Logic analyzer: waiting again for the capture armed on the board…': 'Analisador lógico: de novo à espera da captura armada na placa…',
  'Logic analyzer: run Analyze Design Using the Logic Analyzer again to wait for its trigger again, or to arm a new capture.': 'Analisador lógico: corra de novo Analisar o Projeto com o Analisador Lógico para esperar outra vez pelo seu disparo, ou para armar uma nova captura.',
  'Logic analyzer: arming the capture on the board…': 'Analisador lógico: a armar a captura na placa…',
  'View the Last Capture: no capture yet: Analyze Design Using the Logic Analyzer first.': 'Ver a Última Captura: ainda não há captura: primeiro Analisar o Projeto com o Analisador Lógico.',
  'the Silinx server is not running (start it with: node bin/silinx.js serve)': 'o servidor do Silinx não está a correr (inicie-o com: node bin/silinx.js serve)',
  'the Silinx server was started again: open the address it shows in this browser, in another tab, and this page goes on by itself': 'o servidor do Silinx foi iniciado de novo: abra neste navegador, noutro separador, o endereço que ele mostra, e esta página continua por si',
  'the Silinx toolchain, in the browser (no Xilinx tool)': 'o toolchain do Silinx, no navegador (nenhuma ferramenta Xilinx)',
  'Sources changed since the last implementation run: processes marked out of date.': 'As fontes mudaram desde a última implementação: processos marcados como desatualizados.',
  'the project has no UCF: the ports are not connected to the board (use I/O Pin Planning).': 'o projeto não tem UCF: os portos não estão ligados à placa (use o Planeamento de Pinos de E/S).',
};

// a model's name (processes.js SIM_MODEL_NAMES), in either letter case
const MODEL = { 'post-synthesis': 'Pós-Síntese', 'post-translate': 'Pós-Translate', 'post-map': 'Pós-Map', 'post-place & route': 'Pós-Place & Route' };
const model = m => MODEL[m.toLowerCase()] ?? m;
const MODELS = '(Post-Synthesis|Post-Translate|Post-Map|Post-Place & Route)';
// (the display's persistence, Try it's notes', #5292)
// (a serial terminal's pin, web/js/bench-emu-fpga.js)
const serialPin = p => (p === 'not connected in the UCF' ? 'não ligado no UCF' : p.replace(/ \(pin (\S+)\)$/, ' (pino $1)'));
const DIGITS = 'Cada dígito do mostrador mantém o último padrão que mostrou entre os seus refrescamentos, como o seu olho faz na placa real.';

export const CONSOLE_PT_PATTERNS = [
  // (a register map merged, #10555: core/git-messages.js movedLines, core/regmap-merge.js)
  [/^(Merge Contribution: )?(\S.*): (\w+): (0x\w+) → (0x\w+): its address was taken here; a program that uses it by its number has to follow\.$/,
    (m, c, p, r, a, b) => `${c ? 'Juntar Contribuição: ' : ''}${p}: ${r}: ${a} → ${b}: o seu endereço já estava ocupado aqui; um programa que o use pelo número tem de o acompanhar.`],
  [/^Merge Contribution: (\S.*): the merge is not a valid drawing: (\w+): no free address left in the map for its (\d+) byte\(s\), and (0x\w+) is taken$/,
    'Juntar Contribuição: $1: a junção não é um desenho válido: $2: não há no mapa nenhum endereço livre para os seus $3 byte(s), e $4 está ocupado'],
  // (Merge Contribution's other warnings and errors, #10710: their own text after the command's name; one with no Portuguese left whole)
  [/^Merge Contribution: (.+?)(\.?)$/, (m, x, dot) => (t(x) === x ? m : `Juntar Contribuição: ${t(x)}${dot}`)],
  // (the bench holding the project's device, not deleted, #7923: core/device-settings.js)
  [/^bench\.circ\.json holds the project's device \(its board, device and settings\): not deleted; take the device off the bench first$/, 'bench.circ.json tem o dispositivo do projeto (a sua placa, dispositivo e definições): não apagado; retire primeiro o dispositivo da bancada'],
  // (a module's constraints files deleted with it, #8302: core/top-constraints.js constraintsDeletedMessage)
  // (I/O Pin Planning of a top with no file yet, its board's pins, #8302)
  // (after "I/O Pin Planning: ", i18n-messages.js's)
  // (a change the constraints file cannot take, with the line that stops it: core/constraints-edit.js, #10805, #10806)
  [/^(\S+) not changed: (?:line (\d+): )?([\s\S]+)$/, (m, p, n, e) => `${p} não foi alterado: ${n ? `linha ${n}: ` : ''}${t(e)}`],
  [/^missing ';' at the end of the constraint "([\s\S]*)"$/, 'falta um \';\' no fim da restrição "$1"'],
  [/^missing ';' after ([\s\S]*) \(before '([\s\S]*)'\)$/, 'falta um \';\' depois de $1 (antes de \'$2\')'],
  [/^unterminated string \(missing closing "\)$/, 'string por terminar (falta a " final)'],
  [/^syntax error: '([\s\S]*)' is not a UCF statement \((.*)\)$/, 'erro de sintaxe: \'$1\' não é uma instrução UCF ($2)'],
  [/^syntax error in "([\s\S]*)" \(expected ATTRIBUTE = value\)$/, 'erro de sintaxe em "$1" (esperava-se ATRIBUTO = valor)'],
  [/^NET "([\s\S]*)" has no constraint$/, 'NET "$1" não tem nenhuma restrição'],
  [/^a pin set inside '(\w+)' may be ([\s\S]+)'s: change it in the text$/, 'um pino dado dentro de um \'$1\' pode ser o de $2: altere-o no texto'],
  [/^the ports this command sets cannot be told, ([\s\S]+) may be one: change it in the text$/, 'não se sabe que portos este comando altera, $1 pode ser um deles: altere-o no texto'],
  [/^a comment is inside this statement: change it in the text$/, 'há um comentário dentro desta instrução: altere-a no texto'],
  [/^([\s\S]+) cannot be written: ([\s\S]+)$/, (m, n, e) => `não é possível escrever ${n}: ${t(e)}`],
  [/^the clock of ([\s\S]+) is set together with another's: change it in the text$/, 'o relógio de $1 é dado em conjunto com o de outro: altere-o no texto'],
  [/^([\s\S]+) cannot be changed without changing (its other properties|the clocks|the configuration|another statement|a line of several pins|\S+): change (?:it|them) in the text$/,
    (m, n, w) => `não é possível alterar ${n} sem alterar ${{ 'its other properties': 'as suas outras propriedades', 'the clocks': 'os relógios', 'the configuration': 'a configuração', 'another statement': 'outra instrução', 'a line of several pins': 'uma linha de vários pinos' }[w] || w}: faça-o no texto`],
  [/^(\S+) is new: (\S+)'s pins taken from the (.+)'s, written when it is saved\.$/, '$1 é novo: os pinos de $2 tomados dos da $3, escrito quando for guardado.'],
  [/^Deleted its constraints file (\S+)( \(moved to the workspace's \.trash folder\))?\.$/, (m, a, tr) => `Apagado o seu ficheiro de restrições ${a}${tr ? ' (movido para a pasta .trash da área de trabalho)' : ''}.`],
  [/^Deleted their constraints files (.+?)( \(moved to the workspace's \.trash folder\))?\.$/, (m, a, tr) => `Apagados os seus ficheiros de restrições ${a}${tr ? ' (movidos para a pasta .trash da área de trabalho)' : ''}.`],
  // (a device's constraints file named after its top, #8302: core/top-constraints.js renamedLine, the migration's lines)
  [/^(Set as Top Module: )?(\S+): its constraints file (\S+) renamed (\S+), its top (\S+)'s \(a constraints file per top module, #8302\)(\.?)$/,
    (m, p, id, a, b, t, dot) => `${p ? 'Definir como Módulo de Topo: ' : ''}${id}: o seu ficheiro de restrições ${a} renomeado ${b}, o do seu topo ${t} (um ficheiro de restrições por módulo de topo, #8302)${dot}`],
  [/^(\S+): its constraints file (\S+), its top (\S+)'s, recorded \(#8302\)$/, '$1: o seu ficheiro de restrições $2, o do seu topo $3, registado (#8302)'],
  [/^(\S+): its constraints file (\S+) is not named after its top, (\S+), whose file (\S+) is there too: (\S+) kept as its constraints file \(Set as Top Module on (\S+) takes (\S+)\)$/,
    '$1: o seu ficheiro de restrições $2 não tem o nome do seu topo, $3, cujo ficheiro $4 também lá está: $5 mantido como o seu ficheiro de restrições (Definir como Módulo de Topo em $6 escolhe $7)'],
  // (#8302's migration: each device's constraints file named after its top, core/project-open.js constraintsStep)
  [/^Project "(.+)": (\S+): its constraints file (\S+) renamed (\S+), its top (\S+)'s \(a constraints file per top module, #8302\), its version before kept\.$/,
    'Projeto "$1": $2: o seu ficheiro de restrições $3 renomeado $4, o do seu topo $5 (um ficheiro de restrições por módulo de topo, #8302), guardada antes a sua versão.'],
  [/^Project "(.+)": (\S+): its constraints file (\S+), its top (\S+)'s, recorded \(#8302\), its version before kept\.$/, 'Projeto "$1": $2: o seu ficheiro de restrições $3, o do seu topo $4, registado (#8302), guardada antes a sua versão.'],
  [/^Project "(.+)": (\S+): its constraints file (\S+) is not named after its top, (\S+), whose file (\S+) is there too: (\S+) kept as its constraints file \(Set as Top Module on (\S+) takes (\S+)\)$/,
    'Projeto "$1": $2: o seu ficheiro de restrições $3 não tem o nome do seu topo, $4, cujo ficheiro $5 também lá está: $6 mantido como o seu ficheiro de restrições (Definir como Módulo de Topo em $7 escolhe $8)'],
  [/^Project "(.+)": its bench's clock source (.+) set to (\S+ [kM]?Hz), the clock its design is written for \(50 Hz before, #11163\), its version before kept\.$/, 'Projeto "$1": a fonte de relógio $2 da sua bancada posta a $3, o relógio para que o seu desenho foi escrito (50 Hz antes, #11163), guardada antes a sua versão.'],
  [/^Project "(.+)": its constraints files not named after their tops \((.+)\): left as they were, its version before kept\.$/, 'Projeto "$1": os seus ficheiros de restrições não ficaram com o nome dos seus topos ($2): ficaram como estavam, guardada antes a sua versão.'],
  [/^Project "(.+)": its constraints files not named after their tops \((.+?)\): not all put back, (.+), its version before kept\.$/, 'Projeto "$1": os seus ficheiros de restrições não ficaram com o nome dos seus topos ($2): nem tudo foi reposto, $3, guardada antes a sua versão.'],
  // (a microcontroller's firmware built before it runs, #7787: web/js/firmware-first.js; its plan's reason, core/bench-plan.js)
  [/^Building (\S+)'s firmware first \((.+)\)$/, (m, id, why) => `A construir primeiro o firmware de ${id} (${t(why)})`],
  [/^no (\S+) yet$/, 'ainda não há $1'],
  [/^((?:Download BOOT\.bin|Run PS Program): )?(build\/\S+) is another device's, which had the name (\w+): compile the PS program again \(Compile PS Program\)$/, (m, p, f, id) => `${p ? `${t(p.slice(0, -2))}: ` : ''}${f} é de outro dispositivo, que tinha o nome ${id}: compile de novo o programa do PS (Compilar o Programa do PS)`],
  [/^its last build is of another device, which had its name$/, 'a sua última construção é de outro dispositivo, que tinha o seu nome'],
  [/^its last build left no record of its sources$/, 'a sua última construção não deixou registo das suas fontes'],
  [/^(\S+) (changed|is new|was removed) since its last build$/, (m, f, w) => `${f} ${{ changed: 'mudou', 'is new': 'é novo', 'was removed': 'foi removido' }[w]} desde a sua última construção`],
  [/^its (\w+) changed since its last build$/, 'o seu $1 mudou desde a sua última construção'],
  [/^(\S+): its firmware (\S+) did not build: the run does not start$/, '$1: o seu firmware $2 não foi construído: a execução não começa'],
  // (a drawing's missing code clicked, #7708: web/js/drawing-target-ui.js)
  [/^(\S+): its (\S+) not made: it has errors: (.+)$/, (m, p, l, why) => `${p}: o seu ${l} não gerado: tem erros: ${t(why)}`],
  [/^(\S+): its (\S+) not made$/, '$1: o seu $2 não gerado'],
  // (a circuit's Verilog, its translator not loaded, #10009: the project's opening, a command, the editor's banner)
  [/^(?:(\S+): its HDL cannot be made: |(— ))?the circuits' HDL generator could not be loaded \(([\s\S]*)\): check the connection and reload the page$/,
    (m, p, dash, why) => `${p ? `${p}: o seu HDL não pode ser gerado: ` : dash || ''}o gerador do HDL dos circuitos não pôde ser carregado (${why}): verifique a ligação e recarregue a página`],
  [/^(?:(\S+): its HDL cannot be made: |(— ))?the VHDL to Verilog translator could not be loaded \(([\s\S]*)\): check the connection and reload the page$/,
    (m, p, dash, why) => `${p ? `${p}: o seu HDL não pode ser gerado: ` : dash || ''}o tradutor de VHDL para Verilog não pôde ser carregado (${why}): verifique a ligação e recarregue a página`],
  // (a device changed for another board, #7604: core/device-change.js, its dialog's and the console's lines)
  [/^(\S+), its (.+), becomes:$/, '$1, a sua $2, passa a ser:'],
  [/^(\S+): its (.+) the (.+) now, where it was$/, '$1: a sua $2 é agora a $3, onde estava'],
  [/^(\S+): its (\S+) on the (.+)'s (\S+) \(its (\S+) has not its pins\)$/, '$1: a sua $2 no $4 da $3 (o seu $5 não tem os seus pinos)'],
  [/^(\S+): its (\S+) removed, no connector of the (.+) has its pins(?:, and its cable (.+))?$/, (m, id, f, b, c) => `${id}: a sua ${f} removida, nenhum conector da ${b} tem os seus pinos${c ? `, e o seu cabo ${c}` : ''}`],
  [/^(\S+): (\d+) wire\(s\) moved to the (.+)'s pins of the same names$/, '$1: $2 fio(s) movido(s) para os pinos de mesmo nome da $3'],
  [/^(\S+): (\d+) wire\(s\) removed, the (.+) has no pin of their names$/, '$1: $2 fio(s) removido(s), a $3 não tem pino com os seus nomes'],
  [/^its constraints remapped onto the (.+)'s pins by their names, the others by Auto-assign from Board$/, 'as suas restrições passadas para os pinos da $1 pelos seus nomes, as outras pela Atribuição Automática da Placa'],
  [/^(\S+): (\S+) written for the (.+): (\d+) I\/O\(s\) on the pins of the same names, (\d+) by Auto-assign from Board$/, '$1: $2 escrito para a $3: $4 E/S nos pinos de mesmo nome, $5 pela Atribuição Automática da Placa'],
  // (a device made its own chip's: its pins chosen by Silinx, #8078)
  [/^(\S+): (\S+) written for the (.+): (\d+) I\/O\(s\) on pins chosen by Silinx among its free I\/O pins \(its pins of before another package's\); change them in I\/O Pin Planning$/, '$1: $2 escrito para o $3: $4 E/S em pinos escolhidos pelo Silinx entre os seus pinos de E/S livres (os seus pinos de antes eram de outro encapsulamento); altere-os no Planeamento de Pinos de E/S'],
  [/^(\S+): no pin Silinx knows of the (.+) for (.+) \(I\/O Pin Planning\)$/, '$1: nenhum pino que o Silinx conheça do $2 para $3 (Planeamento de Pinos de E/S)'],
  [/^(\S+): no pin of the (.+) for (.+) \(I\/O Pin Planning\)$/, '$1: nenhum pino da $2 para $3 (Planeamento de Pinos de E/S)'],
  // (a port on another kind's part of its board, a port with no part of it, #8356: core/board-constraints.js)
  [/^(\S+) \((.+)\): (\S+) on (\S+), its (\S+), not (.+): its constraints are another board's \(Update Constraints, or I\/O Pin Planning\)$/, (m, id, b, net, loc, part, k) => `${id} (${b}): ${net} em ${loc}, a sua ${part}, não ${kindPt(k)}: as suas restrições são de outra placa (Atualizar Restrições, ou Planeamento de Pinos de E/S)`],
  [/^(\S+) on (\S+), the (.+)'s (\S+), not (.+): its pins are another board's \(Update Constraints, or I\/O Pin Planning\)$/, (m, net, loc, b, part, k) => `${net} em ${loc}, a ${part} da ${b}, não ${kindPt(k)}: os seus pinos são de outra placa (Atualizar Restrições, ou Planeamento de Pinos de E/S)`],
  [/^(\S+) puts (\d+) port\(s\) on parts of the (.+) of another kind: (.+): its pins are another board's \(Update Constraints, or I\/O Pin Planning\)$/, (m, f, n, b, list) => `${f} põe ${n} porto(s) em peças da ${b} de outro tipo: ${list.split('; ').map((x) => x.replace(/^(\S+) on (\S+), its (\S+), not (.+)$/, (q, net, loc, part, k) => `${net} em ${loc}, a sua ${part}, não ${kindPt(k)}`).replace(/^and (\d+) more$/, 'e mais $1')).join('; ')}: os seus pinos são de outra placa (Atualizar Restrições, ou Planeamento de Pinos de E/S)`],
  [/^(\S+): the (.+) has no part for (.+): left unconnected \(I\/O Pin Planning puts them on a connector's pins\)$/, '$1: a $2 não tem peça para $3: deixados sem ligação (o Planeamento de Pinos de E/S põe-nos nos pinos de um conector)'],
  [/^(\S+): (\S+) kept, no longer its constraints file$/, '$1: $2 mantido, já não é o seu ficheiro de restrições'],
  [/^(\S+): its constraints not written: (.+) \(I\/O Pin Planning\)$/, (m, id, why) => `${id}: as suas restrições não escritas: ${why.replace(/^no top module$/, 'sem módulo de topo').replace(/^the ports of (\S+) cannot be read$/, 'os portos de $1 não podem ser lidos')} (Planeamento de Pinos de E/S)`],
  [/^(\S+) is a (.+) already$/, '$1 já é uma $2'],
  [/^(\S+) is already the (.+)$/, '$1 já é o $2'],   // (a processor board's Change…, #7685)
  // (a processor board changed, #7604's second part: core/device-change-mcu.js)
  [/^(\S+): its Python firmware (.+) now \(the (.+) has no (.+)\)$/, '$1: o seu firmware Python é agora $2 (a $3 não tem $4)'],
  [/^(\S+): its Python firmware (.+) now$/, '$1: o seu firmware Python é agora $2'],
  [/^(\S+): its program's pins are the (.+)'s: check them on the (.+) \((.+)\)$/, '$1: os pinos do seu programa são os da $2: verifique-os na $3 ($4)'],
  [/^(\S+): its (\S+) the (.+)'s (\S+) now$/, '$1: a sua $2 é agora a $4 da $3'],
  [/^(\S+): its (\S+) removed, the (.+) has none of its kind(?:, and its cable (.+))?$/, (m, id, f, b, c) => `${id}: a sua ${f} removida, a ${b} não tem nenhuma desse tipo${c ? `, e o seu cabo ${c}` : ''}`],
  [/^(\S+): its USB id taken off \(the (.+)'s\)$/, '$1: o seu id USB retirado (o da $2)'],
  [/^(\S+): named (\S+), its folder with it$/, '$1: passa a chamar-se $2, com a sua pasta'],
  [/^(\S+): its program (\S+) kept$/, '$1: o seu programa $2 mantido'],
  // (its firmware another chip's, #10121)
  [/^(\S+): its firmware (\S+) was the (\S+)'s: its next Build, or its next run, makes the (\S+)'s$/, '$1: o seu firmware $2 era do $3: o próximo Construir, ou a próxima execução, faz o do $4'],
  [/^(\S+): its program (\S+) was built for the (\S+): build it again for the (\S+)$/, '$1: o seu programa $2 foi construído para o $3: construa-o de novo para o $4'],
  [/^(\S+): its program in (.+) does not run on the (.+) \((.+)\): a board of its type, (.+) \((.+)\)(, or a MicroPython program on another type)?$/,
    (m, id, l, b, ty, own, list, other) => `${id}: o seu programa em ${l} não corre na ${b} (${ty}): uma placa do seu tipo, ${own} (${list})${other ? ', ou um programa MicroPython noutro tipo' : ''}`],
  // (a device copied, its files its own, #11299: core/device-copy.js; its command's name)
  [/^Paste (\w+(?:, \w+)*)$/, 'Colar $1'],
  [/^(Paste: )?(\S+): a copy of (\S+), its files its own: (.+?)(\.?)$/, (m, p, id, from, files, dot) => `${p ? 'Colar: ' : ''}${id}: uma cópia de ${from}, com os seus próprios ficheiros: ${files}${dot}`],
  [/^(Paste: )?(\S+): a copy of (\S+), which has no files(\.?)$/, (m, p, id, from, dot) => `${p ? 'Colar: ' : ''}${id}: uma cópia de ${from}, que não tem ficheiros${dot}`],
  [/^(\S+): its top module (\S+) is not copied: (\S+) is out of (\S+)'s folder(\.?)$/, "$1: o seu módulo de topo $2 não é copiado: $3 está fora da pasta de $4$5"],
  // (a device deleted from the bench, its sources out of the project; placed again, back, #7570: core/device-remove.js)
  [/^(Delete: )?(\S+): its sources (.+) leave the project; its folder (\S+) stays on the disk and in the Files view \(Add to Project, or a device named (\S+) placed again, brings them back\)(\.?)$/,
    (m, p, id, files, dir, again, dot) => `${p ? 'Apagar: ' : ''}${id}: as suas fontes ${files} saem do projeto; a sua pasta ${dir} fica no disco e na vista Ficheiros (Adicionar ao Projeto, ou um dispositivo chamado ${again} colocado de novo, trá-las de volta)${dot}`],
  [/^Paste: its cables put back with it: (.+)$/, 'Colar: os seus cabos repostos com ele: $1'], [/^Paste: its cables not put back, an end gone or on another cable: (.+)$/, 'Colar: os seus cabos não repostos, uma ponta em falta ou noutro cabo: $1'],   // (#11685, a device cut)
  [/^(Delete: )?(.+): its cables deleted with it: (.+?)(\.?)$/, (m, p, id, ids, dot) => `${p ? 'Apagar: ' : ''}${id}: os seus cabos apagados com ele: ${ids}${dot}`],   // (#11685)
  [/^([\s\S]+)\.\n\nDelete (.+)\? One Undo brings it back\.$/, (m, lines, ids) => `${lines.split('\n').map((l) => t(l)).join('\n')}.\n\nApagar ${ids}? Um Anular trá-lo de volta.`],
  [/^(\S+): its folder's sources (.+) back in the project(?:, (\S+) its top module)?(\.?)$/, (m, id, files, top, dot) => `${id}: as fontes da sua pasta ${files} de volta ao projeto${top ? `, ${top} o seu módulo de topo` : ''}${dot}`],
  // (New Project's lines of a processor board's project, #5756: from web/js/i18n-wizards.js, off the start-up's bundle, #7541)
  // (core/processor-board.js processorProjectText)
  [/^Project '(.+)' made for the (.+): its firmware (\S+), which blinks its LED\.$/, "Projeto '$1' criado para a $2: o seu firmware $3, que faz piscar o seu LED."],
  // (an STM32 board's, #6647, an MSP430's, an AVR's, #7787: its program, its .hex its Build's)
  [/^Project '(.+)' made for the (.+): its program (\S+), which blinks its LED: Implement's Build makes its firmware (\S+)\.$/, "Projeto '$1' criado para a $2: o seu programa $3, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware $4."],
  [/^Project '(.+)' made for the (.+): its firmware (\S+), which beats a heart on its display\.$/, "Projeto '$1' criado para a $2: o seu firmware $3, que faz bater um coração no seu ecrã."],   // (#6646)
  // (from a processor board's example, #5874: core/processor-board.js processorExampleText)
  [/^Project '(.+)' made from the example (\S+) for the (.+): its firmware (\S+)\.$/, "Projeto '$1' criado a partir do exemplo $2 para a $3: o seu firmware $4."],
  // (a processor at a breakpoint, one not kept, #6565)
  // (a microcontroller's drawing its program does not call, #7197: core/device-units.js)
  // (an FPGA node's modules from outside its folder, #7197: server/bench-implement.js)
  // (a module placed in a device's Modules, #7197: core/module-drop.js listModule, core/implement-in-apply.js)
  [/^(\w+) placed in (\S+): its Modules now (.+?)( \(its source (\S+) where it is\))?$/, (m, mod, d, l, src, f) => `${mod} colocado em ${d}: os seus Módulos agora ${l}${src ? ` (a sua fonte ${f} onde está)` : ''}`],
  [/^(\w+) placed in (\S+): its Modules had it already \(its source (\S+) where it is\)$/, '$1 colocado em $2: os seus Módulos já o tinham (a sua fonte $3 onde está)'],
  [/^(\w+) is in (\S+)'s Modules already$/, '$1 já está nos Módulos de $2'],
  [/^(\w+): (\S+) keeps no list of modules \(an FPGA does\): put the module in its folder$/, '$1: $2 não tem lista de módulos (uma FPGA tem): ponha o módulo na sua pasta'],
  [/^(\w+): (\S+) lists drawn modules only \(their code made for its pins\): an HDL module goes in an FPGA$/, '$1: $2 só lista módulos desenhados (o seu código feito para os seus pinos): um módulo em HDL vai para uma FPGA'],
  [/^(\w+): no Library module: a device lists those of the Library \(lib\/\) alone; move its file into lib\/ first$/, '$1: não é um módulo da Biblioteca: um dispositivo só lista os da Biblioteca (lib/); mova primeiro o seu ficheiro para lib/'],
  [/^(\w+) is the device's already: instantiate it in its top$/, '$1 já é do dispositivo: instancie-o no seu topo'],
  [/^no device '(.+)' on the bench$/, "nenhum dispositivo '$1' na bancada"],
  // (a single device renamed, its folder with it, #7529: core/device-folder.js deviceRename)
  [/^The device (\S+) renamed (\S+), its folder with it\.$/, 'O dispositivo $1 renomeado $2, a sua pasta com ele.'],
  [/^'(.*)' is no device's name: a letter, then letters, digits and _$/, "'$1' não é um nome de dispositivo: uma letra, depois letras, algarismos e _"],
  [/^(\S+)\/ exists already in the project: name the device otherwise$/, '$1/ já existe no projeto: dê outro nome ao dispositivo'],
  [/^(\S+): its Library modules: (.+)$/, '$1: os seus módulos da Biblioteca: $2'],
  // (those it uses and its Modules do not list, #11288: core/library-used.js)
  [/^(\w+): (.+) used and not in its Modules: added$/, '$1: $2 em uso e fora dos seus Módulos: acrescentado'],
  [/^(\w+): (.+) used and not in its Modules, not added \((.+)\): built with (?:it|them)$/, '$1: $2 em uso e fora dos seus Módulos, não acrescentado ($3): usado na construção'],
  [/^(\S+): its module (\w+) \(its Modules\) is no module of the Library \(lib\/\)$/, '$1: o seu módulo $2 (os seus Módulos) não é um módulo da Biblioteca (lib/)'],
  [/^(\w+) \((\S+)\): not built: (\S+)'s program calls neither (\w+)\(\) nor (\w+)\(\)$/, "$1 ($2): não construído: o programa de $3 não chama $4() nem $5()"],
  // (a module's uses, the Design pane's Modules' tip, #7198)
  [/^(\w+): this change affects (\d+) instances$/, '$1: esta alteração afeta $2 instâncias'],
  [/^(\w+): its virtual chip (\S+) placed on the bench$/, '$1: o seu chip virtual $2 colocado na bancada'],
  [/^Drop Module: (.+)$/, 'Largar Módulo: $1'],
  [/^'(\S+)' is a module of (.+): a chip on the bench could not say whose it is\. Rename this one, or move it to the bench \(its row's Move to ▸\)$/,
    (m, mod, l) => `'${mod}' é um módulo de ${l.replaceAll(' and of ', ' e de ').replaceAll('the bench', 'a bancada').replaceAll('the Library', 'a Biblioteca')}: um chip na bancada não poderia dizer de qual é. Mude o nome deste, ou mova-o para a bancada (Mover para ▸ da sua linha)`],
  [/^Used (\d+) time\(s\): (.+)$/, (m, n, l) => `Usado ${n} vez(es): ${l.replace(/ in /g, ' em ').replace(/(^|, )top of /g, '$1topo de ')}`],   // (a device's top, #7531)
  [/^(\S+) stopped at (\S+), at (.+?)\.$/, '$1 parado em $2, aos $3.'],
  // (a trigger's stop, #5497: core/bench-trigger.js sawText; its warning)
  [/^stopped by the trigger (.+), at (\S+ \S+?)\.$/, (m, saw, at) => `parado pelo disparo ${saw.replace(/ rising$/, ' a subir').replace(/ falling$/, ' a descer').replace(/^(\S+) write to /, '$1 escrita em ').replace(/^(\S+) read from /, '$1 leitura de ').replace(/ \(a framing error\)$/, ' (um erro de trama)').replace(/ \(a parity error\)$/, ' (um erro de paridade)')}, aos ${at}.`],
  [/^(trigger: )?no (\S+) cable '(.+)' in this run: left out$/, (m, p, k, c) => `${p ? 'disparo: ' : ''}nenhum cabo ${k} '${c}' nesta simulação: fica de fora`],
  [/^(trigger: )?no pin or wire '(.+)' in this run: left out$/, (m, p, s) => `${p ? 'disparo: ' : ''}nenhum pino ou fio '${s}' nesta simulação: fica de fora`],
  [/^triggers\[(\d+)\]: (byte|mosi|miso): a byte, 0 to 255$/, 'triggers[$1]: $2: um byte, 0 a 255'],
  [/^triggers\[(\d+)\]: addr: an I²C address, 0 to 127$/, 'triggers[$1]: addr: um endereço I²C, 0 a 127'],
  [/^triggers\[(\d+)\]: on: the signal or the cable it watches$/, 'triggers[$1]: on: o sinal ou o cabo que observa'],
  [/^the run stopped at a trigger, no processor with it: it goes on, no step$/, 'a simulação parou num disparo, nenhum processador com ele: continua, sem passo'],
  [/^Breakpoint: (.+)$/, (m, e) => `Ponto de paragem: ${t(e)}`],
  // (the debugger's panels and lines, #6609: web/js/bench-sim-view.js)
  [/^Call stack of (\S+)$/, 'Pilha de chamadas de $1'], [/^Memory of (\S+)$/, 'Memória de $1'], [/^Variables of (\S+)$/, 'Variáveis de $1'],
  [/^Instructions of (\S+)$/, 'Instruções de $1'],
  [/^(\S+) stopped at (0x[0-9a-f]+ \(\S+:\d+\)), at (.+?)\.$/, '$1 parado em $2, aos $3.'],
  [/^its breakpoints by address \((.+)\) were the last run's alone: none in this one\.$/, 'os seus pontos de paragem por endereço ($1) eram só da simulação anterior: nenhum nesta.'],
  [/^no instruction of its program starts at (0x[0-9a-f]+)$/, 'nenhuma instrução do seu programa começa em $1'],
  [/^(\S+): only a Zynq's compiled PS program is stepped by instruction$/, '$1: só o programa compilado do PS de um Zynq anda instrução a instrução'],
  [/^Call stack: (.+)\.$/, 'Pilha de chamadas: $1.'],
  [/^Run to Cursor: (\S+) is not open in an editor$/, 'Correr até ao Cursor: $1 não está aberto num editor'],
  [/^Run to Cursor: its program has no source$/, 'Correr até ao Cursor: o seu programa não tem fonte'],
  [/^(\S+): no instruction at line (\d+) or after it$/, '$1: nenhuma instrução na linha $2 nem depois dela'],
  [/^(\S+): no statement at line (\d+) or after it$/, '$1: nenhuma instrução na linha $2 nem depois dela'],   // (a Pico's, #6649; an HDL file's, #6650)
  [/^Run to Cursor: (.+)$/, (m, e) => `Correr até ao Cursor: ${t(e)}`],
  // (a routine tried, #6577: core/try-routine.js tryLines; web/js/try-routine-ui.js)
  [/^(.+?) returned after (\d+) cycle\(s\)\.$/, '$1 retornou ao fim de $2 ciclo(s).'],
  [/^(\S+\(.*\)) returned (\S+) after (\d+) cycle\(s\)\.$/, '$1 retornou $2 ao fim de $3 ciclo(s).'],   // (a C function's, #6592)
  [/^(.+?) did not return within (\d+) cycles: stopped\.$/, '$1 não retornou em $2 ciclos: parado.'],
  // (a MicroPython function's, #6603: core/try-python.js)
  [/^(\S+\(.*\)) returned (.+) after (\d+) µs\.$/, '$1 retornou $2 ao fim de $3 µs.'],
  [/^(\S+\(.*\)) raised after (\d+) µs: (.+)$/, '$1 lançou uma exceção ao fim de $2 µs: $3'],
  [/^(\S+\(.*\)) did not return within (\d+) ms: stopped\.$/, '$1 não retornou em $2 ms: parado.'],
  [/^Printed: (.+)$/, 'Escreveu: $1'],
  [/^Globals changed: none\.$/, 'Variáveis globais alteradas: nenhuma.'], [/^Globals changed: (.+)$/, 'Variáveis globais alteradas: $1'],
  [/^Registers changed: none\.$/, 'Registos alterados: nenhum.'], [/^Registers changed: (.+)$/, 'Registos alterados: $1'],
  [/^Flags: (.+)$/, 'Flags: $1'],
  [/^Memory changed: none\.$/, 'Memória alterada: nenhuma.'], [/^Memory changed: (.+)$/, 'Memória alterada: $1'],
  [/^Pins changed: none\.$/, 'Pinos alterados: nenhum.'], [/^Pins changed: (.+)$/, 'Pinos alterados: $1'],
  [/^(\w+) built by XC16 on the local server…$/, '$1 construída pelo XC16 no servidor local…'],   // (a PIC24's C function, #6652)
  [/^(\w+) built by clang…$/, '$1 construída pelo clang…'],   // (an STM32's C function, #7081)
  [/^(\w+) built by Silinx's XC16 in this page…$/, '$1 construída pelo XC16 do Silinx nesta página…'],   // (a PIC24's C function in the browser edition, #7897)
  [/^(\w+) built by msp430-elf-gcc…$/, '$1 construída pelo msp430-elf-gcc…'],   // (an MSP430's C function or assembly routine, #7082)
  [/^Try it (\S+): (.+)$/, (m, f, l) => `Experimentar ${f}: ${t(l)}`],
  // the project's files and folders (web/js/app.js, design.js, design-remove.js, project.js, storage-offer.js)
  [/^(\S+) saved\.$/, '$1 guardado.'],
  // (what was changed in a shared project, not saved before the owner's page was loaded again, #12008: web/js/collab-share.js)
  [/^(\S.*): changed in the shared project and not saved before the page was loaded again: saved now\.$/, '$1: alterado no projeto partilhado e não guardado antes de a página ser carregada de novo: guardado agora.'],
  [/^(\S.*): changed before the page was loaded again, and not saved: (.+)\.$/, (m, p, why) => `${p}: alterado antes de a página ser carregada de novo, e não guardado: ${t(why)}.`],
  // (an editor's change that came after its file was renamed or deleted, #9376: core/collab-late.js)
  [/^(\S.*): your change, in the same lines as another program's, is kept in (.+)\.$/, '$1: a sua alteração, nas mesmas linhas que a de outro programa, fica guardada em $2.'],   // (#12008)
  // (the owner's own, and a drawing's that several drew in, #12001)
  [/^(\S.*): an editor's new file, of the name of another just made, is kept in (.+)\.$/, '$1: o ficheiro novo de um editor, com o nome de outro acabado de criar, fica guardado em $2.'],
  [/^(\S.*): an editor's new file, of the name of another just made, could not be kept\.$/, '$1: o ficheiro novo de um editor, com o nome de outro acabado de criar, não pôde ser guardado.'],
  [/^(\S.*): (your|a|another program's) change made before it was renamed is in (.+)\.$/, (m, p, who, to) => `${p}: ${whoseChange(who)} feita antes de mudar de nome está em ${to}.`],
  [/^(\S.*): (your|a|another program's) change made before it was renamed, of what (.+) changed too, is kept in (.+)\.$/, (m, p, who, to, apart) => `${p}: ${whoseChange(who)} feita antes de mudar de nome, do que ${to} também mudou, fica guardada em ${apart}.`],
  [/^(\S.*): (your|a|another program's) change made before it was deleted is kept in (.+)\.$/, (m, p, who, apart) => `${p}: ${whoseChange(who)} feita antes de ser apagado fica guardada em ${apart}.`],
  [/^(\S.*): (your|a|another program's) change made before it was (renamed|deleted) could not be kept\.$/, (m, p, who, how) => `${p}: ${whoseChange(who)} feita antes de ${how === 'renamed' ? 'mudar de nome' : 'ser apagado'} não pôde ser guardada.`],
  [/^(\S.*): an editor's change made before it was renamed is in (.+)\.$/, '$1: a alteração de um editor feita antes de mudar de nome está em $2.'],
  [/^(\S.*): an editor's change made before it was renamed, of what (.+) changed too, is kept in (.+)\.$/, '$1: a alteração de um editor feita antes de mudar de nome, do que $2 também mudou, fica guardada em $3.'],
  [/^(\S.*): an editor's change, of what another program changed too, is kept in (.+)\.$/, '$1: a alteração de um editor, do que outro programa também mudou, fica guardada em $2.'],
  [/^(\S.*): an editor's change, in the same lines as another program's, is kept in (.+)\.$/, '$1: a alteração de um editor, nas mesmas linhas que a de outro programa, fica guardada em $2.'],
  [/^(\S.*): an editor's change made before it was deleted is kept in (.+)\.$/, '$1: a alteração de um editor feita antes de ser apagado fica guardada em $2.'],
  [/^(\S.*): an editor's change made before it was (renamed|deleted) could not be kept\.$/, (m, p, how) => `${p}: a alteração de um editor feita antes de ${how === 'renamed' ? 'mudar de nome' : 'ser apagado'} não pôde ser guardada.`],
  // (only a file the owner shares is changed or deleted by an editor: core/collab-shared.js)
  [/^(\S.*): an editor's change not written: the device (\S+) is renamed by the project's owner, its folder with it\.$/, '$1: a alteração de um editor não foi escrita: é o dono do projeto que muda o nome do dispositivo $2, e a pasta com ele.'],
  [/^(\S.*): your change is not written, and is put back: the device (\S+) is renamed by the project's owner, its folder with it\.$/, '$1: a sua alteração não é escrita, e é reposta: é o dono do projeto que muda o nome do dispositivo $2, e a pasta com ele.'],
  [/^(\S.*): an editor's change not written: the file is not shared\.$/, '$1: a alteração de um editor não foi escrita: o ficheiro não é partilhado.'],
  [/^(\S.*): an editor's change not written: its HDL would be made in (.+), which is not shared\.$/, '$1: a alteração de um editor não foi escrita: o seu HDL seria feito em $2, que não é partilhado.'],
  [/^(\S.*): an editor's deletion not made: it was changed after the sharing ended\.$/, '$1: a eliminação feita por um editor não foi feita: o ficheiro foi alterado depois de a partilha terminar.'],
  [/^(\S.*): an editor's deletion undone: the file is not shared\.$/, '$1: a eliminação feita por um editor foi anulada: o ficheiro não é partilhado.'],
  [/^an editor's change came too long after its file was removed: it could not be kept\.$/, 'a alteração de um editor chegou demasiado tarde, depois de o seu ficheiro ser retirado: não pôde ser guardada.'],
  [/^(.+): saved in UTF-8 from now on: it was in Latin-1, which does not have '(.+)'; its accents are kept\.$/u, "$1: guardado em UTF-8 a partir de agora: estava em Latin-1, que não tem '$2'; os seus acentos mantêm-se."],
  [/^cannot save (.+?): ([\s\S]+)\. Your changes are kept and saved as soon as it is possible again\.$/,
    (m, p, e) => `não foi possível guardar ${p}: ${t(e)}. As alterações ficam guardadas logo que seja possível.`],
  [/^Folder (\S+) renamed to (\S+)\.$/, 'Pasta $1 mudada de nome para $2.'],
  [/^Folder (\S+) deleted \((\d+) file\(s\)(?:; moved to the workspace's \.trash folder: (.+))?\)\.$/,
    (m, d, n, tr) => `Pasta ${d} apagada (${n} ficheiro(s)${tr ? `; movida para a pasta .trash da área de trabalho: ${tr}` : ''}).`],
  [/^cannot (rename folder|delete folder|delete) (\S+): ([\s\S]*)$/,
    (m, w, p, e) => `não foi possível ${{ 'rename folder': 'mudar o nome da pasta', 'delete folder': 'apagar a pasta', delete: 'apagar' }[w]} ${p}: ${t(e)}`],
  [/^no file or folder '(.+)' in the project '(.+)'$/, "não há nenhum ficheiro nem pasta '$1' no projeto '$2'"],
  [/^(\S+) and its HDL file (\S+) added to the project\.$/, '$1 e o seu ficheiro HDL $2 acrescentados ao projeto.'],   // (a drawing's, #7530)
  [/^(\S+) added to the project\.$/, '$1 acrescentado ao projeto.'],
  [/^Set as Top Module: ([\s\S]+)\.$/, (m, e) => `Definir como Módulo de Topo: ${t(e)}.`],
  [/^cannot reload what changed on disk: ([\s\S]*)$/, (m, e) => `não foi possível recarregar o que mudou no disco: ${t(e)}`],
  [/^Project "(.+)" trusted: AMD Vivado, Intel Quartus Prime and programming a board or a PROM may run for it\.$/,
    'Projeto "$1" de confiança: o AMD Vivado, o Intel Quartus Prime e a programação de uma placa ou de uma PROM podem correr para ele.'],
  // (an implementation whose vendor's toolchain is not there: its scripts alone, #9339)
  [/^Scripts generated in (.+)\/build \((AMD Vivado|Intel Quartus Prime) not run\)\.$/, 'Scripts gerados em $1/build (o $2 não correu).'],
  // (a project that synthesized with XST, which Silinx no longer runs, #6940)
  [/^Project (.+) synthesized with XST \(Xilinx ISE\), which Silinx no longer runs: it builds with the Silinx toolchain\.$/,
    'O projeto $1 sintetizava com o XST (Xilinx ISE), que o Silinx já não corre: passa a construir com o toolchain do Silinx.'],
  [/^Project (.+) synthesized with XST \(Xilinx ISE\), which Silinx no longer runs, and the Silinx toolchain does not implement the (\S+): it is for design and simulation, with no implementation\.$/,
    'O projeto $1 sintetizava com o XST (Xilinx ISE), que o Silinx já não corre, e o toolchain do Silinx não implementa a $2: fica para projeto e simulação, sem implementação.'],
  [/^the Silinx toolchain does not implement the (\S+) \((.+)\), which only Xilinx ISE's XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation(\.?)$/,
    'o toolchain do Silinx não implementa a $1 ($2), que só o XST do Xilinx ISE implementava, e o Silinx já não o corre: um projeto nela fica para projeto e simulação, sem implementação$3'],
  [/^Delete from This Browser: ([\s\S]*)$/, (m, e) => `Apagar Deste Navegador: ${t(e)}`],
  // the start-up's lines (web/js/app.js)
  [/^(\S+) (\S+) Project Navigator — a digital and embedded systems lab: circuits, HDL and drawings, simulation, FPGA and processor boards\.$/,
    '$1 $2 Project Navigator — um laboratório de sistemas digitais e embebidos: circuitos, HDL e desenhos, simulação, placas de FPGA e de processadores.'],
  // (the Silinx toolchain's families, from the device database, #8609)
  [/^Silinx toolchain \(no ISE\): synthesis, place and route and bitstream by Silinx and Yosys, for (.+)$/,
    'Toolchain Silinx (sem ISE): síntese, colocação e encaminhamento e bitstream pelo Silinx e pelo Yosys, para $1'],
  [/^Browser edition: projects are stored (?:in the folder '(.+)' on the disk \(File > Use Browser Storage to keep them in this browser\)|in this browser \(File > Export Project \(\.zip\)… to keep a copy(; File > Open Workspace Folder… keeps them in a folder on the disk)?\))\. Implement Design and Generate Programming File run the Silinx toolchain here \(the Spartan-3E, the Spartan-6 of the Nexys3 and the Atlys, and the Artix-7 of the Basys 3 and the Nexys A7\); Configure Target Device programs the FPGA of the board and its Platform Flash over USB \(Chrome \/ Edge\)\.$/,
    (m, folder, open) => `Edição para navegador: os projetos são guardados ${folder != null ? `na pasta '${folder}' no disco (Ficheiro > Usar o Armazenamento do Navegador para os guardar neste navegador)`
      : `neste navegador (Ficheiro > Exportar Projeto (.zip)… para guardar uma cópia${open ? '; Ficheiro > Abrir Pasta de Trabalho… guarda-os numa pasta no disco' : ''})`}. Implementar Projeto e Gerar Ficheiro de Programação correm aqui o toolchain do Silinx (a Spartan-3E, a Spartan-6 da Nexys3 e da Atlys, e a Artix-7 da Basys 3 e da Nexys A7); Configurar Dispositivo programa a FPGA da placa e a sua Platform Flash por USB (Chrome / Edge).`],
  [/^cannot reach the Silinx server: ([\s\S]*)$/, (m, e) => `não foi possível contactar o servidor do Silinx: ${t(e)}`],
  // the wizards' (web/js/wizards.js, chart-wizards.js)
  [/^(.+?): created (\S+) with (\d+) input\(s\), (\d+) output\(s\) and (.+)\.$/, (m, w, p, i, o, x) => `${t(w)}: criado ${p} com ${i} entrada(s), ${o} saída(s) e ${t(x)}.`],
  // (a drawing moved to the bench, #8219, core/bench-hdl.js dropBenchHdl: its HDL file changed outside Silinx removed, kept in a version; its test bench left out)
  [/^(\S+) was changed outside Silinx or has no silinx-sync line: removed, the bench having no HDL \(#8219\); its text is kept in version (\S+) \("(\S+) changed outside Silinx"\)\.$/, '$1 foi alterado fora do Silinx ou não tem linha silinx-sync: removido, a bancada não tendo HDL (#8219); o seu texto está guardado na versão $2 ("$3 alterado fora do Silinx").'],
  [/^(\S+) was changed outside Silinx or has no silinx-sync line: removed, the bench having no HDL \(#8219\); it could not be kept in a version: (.+)\.$/, '$1 foi alterado fora do Silinx ou não tem linha silinx-sync: removido, a bancada não tendo HDL (#8219); não pôde ser guardado numa versão: $2.'],
  [/^(\S+) left out of the project: a bench has no HDL test bench, its simulation is Try it's \(#8219\); its file is kept\.$/, '$1 deixado fora do projeto: uma bancada não tem bancada de teste HDL, a sua simulação é a de Experimentar (#8219); o seu ficheiro é mantido.'],
  [/^(\S.*): not valid UTF-8: read as Latin-1, its accents kept$/, '$1: não é UTF-8 válido: lido como Latin-1, com os seus acentos'],
  [/^(\S.*): not imported: the browser's storage keeps text files only$/, '$1: não importado: o armazenamento do navegador guarda só ficheiros de texto'],
  [/^silinx\.json: capture dropped: not a logic analyzer's settings$/, 'silinx.json: capture retirado: não são definições de um analisador lógico'],
  // the drawings' (web/js/drawings.js, petri-fsm-doc.js, related-docs.js)
  [/^(\S+) removed: what it held is in (\S+)\.$/, '$1 removido: o que tinha está em $2.'],
  [/^(\S+) had its HDL (\S+) as the base and cannot be made again from it \(([\s\S]+)\): \2 is kept as it is, a plain HDL module, and \1 is removed from the project \(the file stays in the project folder\)\.$/,
    (m, f, hdl, why) => `${f} tinha o seu HDL ${hdl} como base e não pode ser refeito a partir dele (${t(why)}): ${hdl} fica como está, um módulo HDL simples, e ${f} é removido do projeto (o ficheiro fica na pasta do projeto).`],
  [/^Cannot open (\S+): ([\s\S]*)$/, (m, p, e) => `Não foi possível abrir ${p}: ${t(e)}`],
  [/^The (state machine|ASM chart|state diagram) of "(.+?)": ([\s\S]*)$/,
    (m, w, p, e) => `${{ 'state machine': 'A máquina de estados', 'ASM chart': 'O fluxograma ASM', 'state diagram': 'O diagrama de estados' }[w]} de "${p}": ${t(e)}`],
  // the implementation's checks (web/js/implement.js)
  [/^fix the errors in (\S+) before implementing \(see the Errors tab\)\.$/, 'corrija os erros em $1 antes de implementar (veja o separador Erros).'],
  [/^the project device (\S+) does not match the board (.+) \((\S+)\)\. Fix it in Project > Design Properties\.$/,
    'o dispositivo do projeto $1 não corresponde à placa $2 ($3). Corrija-o em Projeto > Propriedades do Desenho.'],
  [/^(\S+) uses (\d+) pin\(s\) that are not on the (.+?): (.+)$/, '$1 usa $2 pino(s) que não existem na $3: $4'],
  [/^Process "(.+)" stopped: (Check Syntax found errors \(see the Errors tab\)|the constraints have errors)\.$/,
    (m, p, w) => `Processo "${processPt(p)}" parado: ${w === 'the constraints have errors' ? 'as restrições têm erros' : 'Verificar Sintaxe encontrou erros (veja o separador Erros)'}.`],
  [/^Process "(.+)" stopped: (\S+) is no longer on the bench\.$/, (m, p, id) => `Processo "${processPt(p)}" parado: ${id} já não está na bancada.`],   // (web/js/device-follow.js, #11511)
  [new RegExp(`^${MODELS} simulation model: (\\S+) \\(simulate it in the Simulation view\\)\\.$`),
    (m, n, p) => `Modelo de simulação ${model(n)}: ${p} (simule-o na vista Simulação).`],
  // (a bench's device's views, web/js/device-views.js, #11281)
  [/^View Technology Schematic: ([\s\S]+)$/, (m, e) => `Ver Esquemático Tecnológico: ${t(e)}`],
  [/^(Generate [^:]+): (cannot read \S+: [\s\S]*)$/, (m, p, e) => `${t(p)}: ${t(e)}`],
  [/^cannot read (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível ler ${p}: ${t(e)}`],
  [/^no pin file: ([\s\S]*)$/, (m, e) => `nenhum ficheiro de pinos: ${t(e)}`],
  [/^Back-annotated (\d+) pin location\(s\) into (\S+)\.$/, 'Anotada(s) $1 localização(ões) de pinos em $2.'],
  [/^cannot stop the process: ([\s\S]*)$/, (m, e) => `não foi possível parar o processo: ${t(e)}`],
  // the views' (web/js/viewers.js)
  [/^the (post-synthesis|post-translate|post-map|post-place & route) model is older than the sources \(run "(.+)" again to update it\)\.$/,
    (m, n, s) => `o modelo ${model(n)} é mais antigo do que as fontes (corra "${t(s)}" de novo para o atualizar).`],
  [/^Timing: (\S+) \((\d+) instances with their delays\)\.$/, 'Temporização: $1 ($2 instâncias com os seus atrasos).'],
  [/^the model is simulated without its timing \((\S+): ([\s\S]*)\)\.$/, (m, f, e) => `o modelo é simulado sem a sua temporização (${f}: ${t(e)}).`],
  [/^technology schematic shown flat \(([\s\S]*)\)$/, (m, e) => `esquemático tecnológico mostrado plano (${t(e)})`],
  [/^Technology Schematic: ([\s\S]*)$/, (m, e) => `Esquemático Tecnológico: ${t(e)}`],
  [/^(RTL|Technology) schematic of (\S+): ([\s\S]*)$/, (m, k, n, e) => `Esquemático ${k === 'RTL' ? 'RTL' : 'tecnológico'} de ${n}: ${t(e)}`],
  [/^simulation: ([\s\S]*)$/, (m, e) => `simulação: ${t(e)}`],
  [/^… (\d+) more error\(s\) in the Errors tab\.$/, '… mais $1 erro(s) no separador Erros.'],
  // (the project's Watch and oscilloscope, restored, #6812)
  [/^the oscilloscope's CH(\d) was on '(.+)', not a one-bit signal of the design now: CH\d left empty\.$/, 'o CH$1 do osciloscópio estava em \'$2\', que já não é um sinal de um bit do projeto: o CH$1 fica vazio.'],
  [/^the Watch's signals (.+): no longer in the design, left out\.$/, 'os sinais $1 do Observar: já não estão no projeto, deixados de fora.'],
  // the exercises' (web/js/exercise-view.js, exercise-package.js, grade-results-view.js)
  [/^(.+): the exercise has problems\.$/, (m, w) => `${t(w)}: o exercício tem problemas.`],
  [/^the top (\S+) does not compile(?:: "(.*?)" Line (\d+): ([\s\S]+))?$/, (m, top, f, n, e) => `o topo ${top} não compila${f ? `: "${f}" Linha ${n}: ${diagText(t(e))}` : ''}`],
  [/^no exercise made: ([\s\S]+)\.$/, (m, e) => `nenhum exercício feito: ${t(e)}.`],
  [/^(\S+): a new exercise of (\S+), its ports from the top and a first visible test\.$/, '$1: um novo exercício de $2, os seus portos os do topo e um primeiro teste visível.'],
  // (a program's exercise, #7894)
  [/^(\S+): a new exercise of (\S+)'s program \((\S+)\), a first visible test to fill in\.$/, '$1: um novo exercício do programa de $2 ($3), um primeiro teste visível por preencher.'],
  [/^(.+): the exercise grades a (program|bench): it has no ports, no vectors and no reference design\.$/, (m, w, k) => `${t(w)}: o exercício avalia ${k === 'bench' ? 'uma bancada' : 'um programa'}: não tem portos, nem vetores, nem desenho de referência.`],
  // (a bench's, #7894)
  [/^(\S+): a new exercise of the project's bench \((.+)\), a first visible test to fill in\.$/, '$1: um novo exercício da bancada do projeto ($2), um primeiro teste visível por preencher.'],
  [/^(\S+): the bench of the project, (.+)\.$/, '$1: a bancada do projeto, $2.'],
  [/^no bench taken: ([\s\S]+)\.$/, (m, e) => `nenhuma bancada tirada: ${t(e)}.`],
  [/^the project has no bench of several devices$/, 'o projeto não tem uma bancada de vários dispositivos'],
  [/^(\w+): a device on no board is not graded \(an exercise of its top module, with its "ports", needs no board\)$/, '$1: um dispositivo sem placa não é avaliado (um exercício do seu módulo de topo, com os seus "ports", não precisa de placa)'],
  [/^an exercise builds the program it grades, and Silinx has no compiler for the (.+)$/, 'um exercício compila o programa que avalia, e o Silinx não tem compilador para a $1'],
  [/^(\S+) has a (\S+) in the (.+)'s socket: an exercise grades the board's (\S+) alone$/, '$1 tem um $2 no socket da $3: um exercício avalia só o $4 da placa'],
  [/^an exercise grades the program of one processor board, and the project's bench has (.+)$/, 'um exercício avalia o programa de uma só placa com processador, e a bancada do projeto tem $1'],
  [/^(controls|type|expect) line (\d+): '([\s\S]*)' is not (.+?)(?:, nor (.+))?$/, (m, l, n, x, a, b) => `${l}, linha ${n}: '${x}' não é ${a}${b ? `, nem ${b}` : ''}`],
  [/^(\S+) cannot be read: ([\s\S]*)$/, (m, p, e) => `${p} não pode ser lido: ${t(e)}`],
  [/^(\S+) is not JSON \(([\s\S]*)\): open it as a text file\.$/, '$1 não é JSON ($2): abra-o como ficheiro de texto.'],
  [/^the ports are not taken from the top: ([\s\S]+)\.$/, (m, e) => `os portos não são tirados do topo: ${t(e)}.`],
  [/^no reference made: ([\s\S]*)$/, (m, e) => `nenhuma referência feita: ${t(e)}`],
  [/^(\S+): test (\S+), the expected levels of its (\d+) pin check\(s\) from the project's (program|bench)\.$/, (m, f, id, n, k) => `${f}: teste ${id}, os níveis esperados das suas ${n} verificação(ões) de pinos tirados ${k === 'bench' ? 'da bancada' : 'do programa'} do projeto.`],
  [/^test (\S+): the project's (program|bench): (.+)$/, (m, t, k, what) => `teste ${t}: ${k === 'bench' ? 'a bancada' : 'o programa'} do projeto: ${what.replace(/^at (.+?): the terminal (\S+) has not received (anything like )?(.+) \((it has received nothing|it has received) ?(.*)\)$/s,
    (_, at, term, like, x, got, y) => `aos ${at}: o terminal ${term} não recebeu ${like ? 'nada como ' : ''}${x} (${got === 'it has received' ? `recebeu ${y}` : 'não recebeu nada'})`).replace(/^at (.+?): the serial port has not sent (anything like )?(.+) \((it has sent nothing|it has sent) ?(.*)\)$/s,
    (_, at, like, x, sent, y) => `aos ${at}: a porta série não enviou ${like ? 'nada como ' : ''}${x} (${sent === 'it has sent' ? `enviou ${y}` : 'não enviou nada'})`)}`],
  [/^(\S+): test (\S+), the expected outputs of its (\d+) row\(s\) from the reference\.$/, '$1: teste $2, as saídas esperadas das suas $3 linha(s) tiradas da referência.'],
  [/^test (\S+): ([\s\S]*)$/, (m, x, e) => `teste ${x}: ${t(e)}`],
  [/^(.+): the results of (\d+) student\(s\), one row per student\.$/, '$1: os resultados de $2 estudante(s), uma linha por estudante.'],
  [/^(.+): (\d+) pair\(s\) of similar submissions, a hint to look at, not a verdict\.$/, '$1: $2 par(es) de submissões parecidas, uma pista para ver, não um veredicto.'],
  // the labs' (web/js/lab-view.js)
  [/^Hint: ([\s\S]+)$/, (m, h) => `Sugestão: ${t(h)}`],   // (the hint in the lab's language already)
  [/^Every step of the lab "(.+)" is done\.$/, 'Todos os passos do laboratório "$1" estão feitos.'],
  [/^Lab "(.+)" restarted: no step done\.$/, 'Laboratório "$1" recomeçado: nenhum passo feito.'],
  [/^Lab "(.+)" read again from (\S+): its steps as saved, the steps done kept\.$/, 'Laboratório "$1" lido de novo de $2: os seus passos como guardados, os passos feitos mantidos.'],
  // (the Test Bench Wizard's, web/js/tbwizard.js: its module's errors, three at most)
  [/^'(.+?)' cannot be elaborated: ([\s\S]*)$/, (m, mod, errs) => `'${mod}' não elabora: ${eachError(errs)}`],
  // the logic analyzer's (web/js/capture-ui.js); a bench's device's, its name first (#11281)
  [/^([A-Za-z]\w*): ((?:Logic analyzer|Logic Analyzer Settings|Analyze Design Using the Logic Analyzer|View the Last Capture): [\s\S]+)$/, (m, id, w) => `${id}: ${t(w)}`],
  [/^Logic analyzer: (.+); (\d+) samples on (?:the board's clock (\S+) \((\S+), (\S+) ns\)|(\S+))\. Implement the design and program the board to capture them\.$/,
    (m, p, d, c, pin, ns, sig) => `Analisador lógico: ${p}; ${d} amostras ${c ? `no relógio da placa ${c} (${pin}, ${ns} ns)` : `em ${sig}`}. Implemente o projeto e programe a placa para as capturar.`],
  [/^Analyze Design Using the Logic Analyzer: the capture no longer fits the design: ([\s\S]*)$/, (m, e) => `Analisar o Projeto com o Analisador Lógico: a captura já não cabe no projeto: ${t(e)}`],
  [/^View the Last Capture: the capture's replay does not compile: ([\s\S]*)$/, (m, e) => `Ver a Última Captura: a repetição da captura não compila: ${diagText(t(e))}`],
  [/^Logic analyzer: (\d+) samples of (.+), the trigger at sample (\d+) \((.+)\)\.$/, 'Analisador lógico: $1 amostras de $2, o disparo na amostra $3 ($4).'],
  // the start-up's (web/js/app.js)
  [/^Development edition \(built from main, not a release\): its projects are kept apart from the stable edition's, (\S+) \(a workspace folder on the disk can be opened by both\)\.$/,
    'Edição de desenvolvimento (feita a partir do main, não uma versão): os seus projetos ficam à parte dos da edição estável, $1 (uma pasta de trabalho no disco pode ser aberta pelas duas).'],
  [/^Programmers found: (none \(install openFPGALoader, xc3sprog, Digilent Adept or ISE iMPACT\)|.+)$/,
    (m, l) => `Programadores encontrados: ${l.startsWith('none (') ? 'nenhum (instale o openFPGALoader, o xc3sprog, o Digilent Adept ou o iMPACT do ISE)' : l}`],
  [/^The workspace folder '(.+)' needs the browser's permission again: Start page > Reopen \1\.$/, "A pasta de trabalho '$1' precisa de novo da permissão do navegador: Página inicial > Reabrir $1."],
  [/^Waiting for the browser's permission to the workspace folder '(.+)'…$/, "À espera da permissão do navegador para a pasta de trabalho '$1'…"],
  [/^Projects are kept in the folder '(.+)' on the disk \(the browser's permission came late\)\.$/, "Os projetos são guardados na pasta '$1' no disco (a permissão do navegador chegou tarde)."],
  // (this tab's project not reopened, #9997: web/js/app.js, storage-late.js, storage-waiting.js)
  [/^The projects cannot be listed: ([\s\S]*)$/, (m, e) => `Os projetos não podem ser listados: ${t(e)}`],
  [/^The project '(.+)' was not reopened: the folder '(.+)' cannot be read: ([\s\S]*)$/, (m, p, f, e) => `O projeto '${p}' não foi reaberto: a pasta '${f}' não pode ser lida: ${t(e)}`],
  [/^The project '(.+)' was not reopened: the folder '(.+)' does not have it any more\.$/, "O projeto '$1' não foi reaberto: a pasta '$2' já não o tem."],
  [/^The browser no longer remembers the workspace folder in use before: File > Open Workspace Folder… opens it again\.$/, 'O navegador já não se lembra da pasta de trabalho usada antes: Ficheiro > Abrir Pasta de Trabalho… volta a abri-la.'],
  [/^The project '(.+)' was open, kept in the workspace folder '(.+)'\. It is not lost\.$/, "O projeto '$1' estava aberto, guardado na pasta de trabalho '$2'. Não se perdeu."],
  [/^The browser asks for its permission to that folder again: Reopen asks for it, then opens the project where it was\.$/, 'O navegador pede de novo a permissão para essa pasta: Reabrir pede-a e depois abre o projeto onde estava.'],
  [/^If the browser offers to allow the folder on every visit, choose that: a refresh does not ask again\.$/, 'Se o navegador oferecer permitir a pasta em todas as visitas, escolha essa opção: um recarregamento não volta a pedir.'],
  [/^Waiting for the browser's answer about its permission to that folder: the project opens where it was once it is given\.$/, 'À espera da resposta do navegador sobre a permissão para essa pasta: o projeto abre onde estava assim que for dada.'],
  [/^The browser has not answered about that folder for (\d+) s: quit it completely \(Cmd\+Q on a Mac, ⋮ ▸ Exit on Windows and Linux; closing its window is not enough\) and open it again\.$/, 'O navegador não respondeu sobre essa pasta durante $1 s: feche-o por completo (Cmd+Q no Mac, ⋮ ▸ Sair no Windows e no Linux; fechar a janela não chega) e volte a abri-lo.'],
  // the project's (web/js/design.js, project.js, project-watch.js, processes.js, wizards.js)
  // (Eject, #7193)
  [/^(.+) ejected as (.+): a source of its own, no longer made from (.+), its names (\w+)_… so that both build\.$/, '$1 ejetado como $2: uma fonte própria, já não feita a partir de $3, os seus nomes $4_… para que ambos se construam.'],   // (a CPU drawing's code, #7725)
  [/^(.+) ejected as (.+): the module (\w+), a source of its own, no longer made from (.+) \(Rename… names it\)\.$/, '$1 ejetado como $2: o módulo $3, uma fonte própria, já não feita a partir de $4 (Mudar o Nome… dá-lhe nome).'],
  // (a module its top does not instantiate, #7197)
  [/^(.+): not built: the top module '(.+)' does not instantiate (it|them)$/, (m, a, t, w) => `${a}: não construído${w === 'them' ? 's' : ''}: o módulo de topo '${t}' não ${w === 'them' ? 'os' : 'o'} instancia`],
  // (Settings ▸ Device Languages…, #7192)
  [/^Device languages: FPGA (.+), MicroPython boards (.+), C boards (.+)\.$/, 'Linguagens dos dispositivos: FPGA $1, placas MicroPython $2, placas C $3.'],
  [/^Top-level module '(.+)' unset: the project has no top module \(Set as Top Module makes one\)\.$/, "Módulo de topo '$1' retirado: o projeto não tem módulo de topo (Definir como Módulo de Topo define um)."],
  // (the application's Change Folder…, #8876: its line and the server's refusals, server/workspace-folder.js)
  [/^Projects are now kept in the folder '(.+)' on the disk\.$/, "Os projetos ficam agora na pasta '$1' no disco."],
  [/^the folder '(.+)' does not exist$/, "a pasta '$1' não existe"],
  [/^'(.+)' is not a folder$/, "'$1' não é uma pasta"],
  [/^'(.+)' is not an absolute path$/, "'$1' não é um caminho absoluto"],
  [/^the folder '(.+)' is not yours$/, "a pasta '$1' não é sua"],
  [/^the folder '(.+)' cannot be (written|read)$/, (m, f, w) => `a pasta '${f}' não pode ser ${w === 'read' ? 'lida' : 'escrita'}`],
  [/^'(.+)' is a system folder$/, "'$1' é uma pasta do sistema"],
  [/^'(.+)' is the home folder itself: choose a folder inside it$/, "'$1' é a própria pasta pessoal: escolha uma pasta dentro dela"],
  [/^'(.+)' is Silinx's configuration folder$/, "'$1' é a pasta de configuração do Silinx"],
  [/^'(.+)' is a project's folder: choose the folder that holds the projects$/, "'$1' é a pasta de um projeto: escolha a pasta que contém os projetos"],
  [/^the workspace folder is set by SILINX_WORKSPACE \((.+)\): it is changed where Silinx is started$/, 'a pasta de trabalho é definida por SILINX_WORKSPACE ($1): muda-se onde o Silinx é iniciado'],
  [/^the workspace folder is changed on the computer Silinx runs on only$/, 'a pasta de trabalho só se muda no computador onde o Silinx corre'],
  [/^project '(.+)' was not copied: the folder '(.+)' already has a project of that name\.$/, "o projeto '$1' não foi copiado: a pasta '$2' já tem um projeto com esse nome."],
  // (a command on a device another program changed meanwhile, #9394: web/js/bench-now.js)
  [/^(.+) was changed in (\S+) by another program meanwhile: nothing done$/, '$1 foi entretanto alterado em $2 por outro programa: nada foi feito'],
  // (the project's files changed on the disk, #2843, #9255: web/js/project-watch.js)
  [/^Changed (outside Silinx|in another tab|by .+?): (.+)\.$/, (m, w, l) => `Alterado ${changedWhere(w)}: ${l.replace(/ \(created\)(?=, |$)/g, ' (criado)').replace(/ \(deleted\)(?=, |$)/g, ' (apagado)')}.`],
  [/^(.+): what was changed (by .+) was joined with the text being typed, not saved yet\.$/, (m, p, w) => `${p}: o que foi alterado ${changedWhere(w)} foi junto ao texto que está a ser escrito, ainda não guardado.`],
  [/^(.+) reloaded: changed (outside Silinx|in another tab|by .+)\.$/, (m, p, w) => `${p} recarregado: alterado ${changedWhere(w)}.`],
  [/^(.+) was deleted (outside Silinx|in another tab|by .+): closed\.$/, (m, p, w) => `${p} foi apagado ${changedWhere(w)}: fechado.`],
  [/^(\S+): the editor's version kept, (written again|written over the disk's)\.$/, (m, p, w) => `${p}: a versão do editor mantida, ${w === 'written again' ? 'escrita de novo' : 'escrita por cima da do disco'}.`],
  [/^(\S.*): what the editors of the shared project wrote meanwhile, in the same places, is not in the version loaded from the disk\.$/, '$1: o que os editores do projeto partilhado escreveram entretanto, nos mesmos sítios, não está na versão carregada do disco.'],
  [/^(.+) could not be saved: stopped, so as not to use the older (files?) on disk$/, (m, l, f) => `${l} não ${f === 'files' ? 'puderam' : 'pôde'} ser guardado${f === 'files' ? 's' : ''}: parado, para não usar ${f === 'files' ? 'os ficheiros mais antigos' : 'o ficheiro mais antigo'} no disco`],
  [/^the lab's progress is not saved \((\S+): ([\s\S]*)\)$/, (m, f, e) => `o progresso do laboratório não é guardado (${f}: ${t(e)})`],
  // the drawings' (web/js/drawings.js, drawings-tt.js, drawings-regs.js, symbol-doc.js, c-model.js)
  [/^'(.+)' converted to the (ASM chart|state diagram) (\S+); it stays in sync with (\S+)\.$/,
    (m, n, w, f, h) => `'${n}' convertido no ${w === 'ASM chart' ? 'fluxograma ASM' : 'diagrama de estados'} ${f}; fica sincronizado com ${h}.`],
  [/^(State diagram|ASM chart) '(.+)' -> (ASM chart|state diagram) (\S+) \(module '(.+)'; not linked to the (diagram|chart)\)\.$/,
    (m, a, p, b, f, n) => `${a === 'State diagram' ? 'Diagrama de estados' : 'Fluxograma ASM'} '${p}' -> ${b === 'ASM chart' ? 'fluxograma ASM' : 'diagrama de estados'} ${f} (módulo '${n}'; não ligado ao ${a === 'State diagram' ? 'diagrama' : 'fluxograma'}).`],
  [/^State diagram '(.+)' -> Boolean algebra (.+) \(next-state and output logic of the (\S+) encoding; unused codes are don't cares\)\.$/,
    "Diagrama de estados '$1' -> álgebra de Boole $2 (lógica do estado seguinte e das saídas da codificação $3; os códigos não usados são indiferentes)."],
  [/^'(.+)' converted to the schematic (\S+) \((\d+) symbols? drawn, (\d+) HDL blocks? keeping the HDL that is not drawn\): it is now the module's base, (\S+) generated from it\.$/,
    "'$1' convertido no esquemático $2 ($3 símbolo(s) desenhado(s), $4 bloco(s) HDL com o HDL que não é desenhado): é agora a base do módulo, $5 gerado a partir dele."],
  [/^(\S+): truth table of '(.+)' \((\d+) rows, exhaustive simulation\)\.$/, "$1: tabela de verdade de '$2' ($3 linhas, simulação exaustiva)."],
  [/^Wrote (\S+), the header of (\S+)\.$/, 'Escrito $1, o cabeçalho de $2.'],
  [/^Wrote (\S+), the (MicroPython|CircuitPython) module of (\S+)\.$/, 'Escrito $1, o módulo $2 de $3.'],   // (#10769)
  [/^(\S+): the symbol of module '(.+)' made \(its default one\): its pins' order and sides edited in the Symbol Editor$/,
    "$1: o símbolo do módulo '$2' feito (o seu por omissão): a ordem e os lados dos seus pinos editados no Editor de Símbolos"],
  [/^(\S+): no module '(.+)' in the project's sources: its pins as the symbol has them$/, "$1: nenhum módulo '$2' nas fontes do projeto: os seus pinos como o símbolo os tem"],
  [/^the C model of '(.+)': ([\s\S]*)$/, (m, n, e) => `o modelo C de '${n}': ${t(e)}`],
  [/^cannot elaborate '(.+)'$/, "não foi possível elaborar '$1'"],
  [/^Schematic of '(.+)' generated with errors \(see Errors tab\)\.$/, "Esquemático de '$1' gerado com erros (veja o separador Erros)."],
  // the KiCad parts' (web/js/circuit-kicad-browse.js, circuit-kicad-export.js)
  [/^KiCad's libraries: ([\s\S]*)$/, (m, e) => `Bibliotecas do KiCad: ${t(e)}`],
  // (its end looked for first: with none it fails at once, not after each ' … (' read to the line's end, quadratic)
  [/^(?=.*\): (?:kept from before|fetched), \d+ symbol librar(?:y|ies), \d+ footprint\(s\)$)(.+) (\S+) \((.+)\): (kept from before|fetched), (\d+) symbol librar(?:y|ies), (\d+) footprint\(s\)$/,
    (m, n, v, l, w, k, f) => `${n} ${v} (${l === 'no licence' ? 'sem licença' : l}): ${w === 'fetched' ? 'obtida' : 'guardada de antes'}, ${k} biblioteca(s) de símbolos, ${f} footprint(s)`],
  [/^silinx-ics\.kicad_sym written: (\d+) IC\(s\) of the library as KiCad symbols \((.*)\)$/, 'silinx-ics.kicad_sym escrito: $1 CI(s) da biblioteca como símbolos KiCad ($2)'],
  // the exercises' (web/js/exercise-package.js, exercise-view.js)
  [/^(\S+)\.exercise\.json: the student's copy of (\S+), its (\d+) visible test\(s\), no hidden test and no reference\.$/,
    '$1.exercise.json: a cópia do estudante de $2, os seus $3 teste(s) visível(eis), nenhum teste escondido e nenhuma referência.'],
  [/^(\S+): the Classroom template of (\S+) \((\d+) files: the starter project (.+), the visible tests, README\.md, the workflow\)\.$/,
    (m, f, p, n, w) => `${f}: o modelo do Classroom de ${p} (${n} ficheiros: o projeto inicial ${w.replace(/^in /, 'em ').replace(/^for the bench of /, 'para a bancada de ').replace(/^for the /, 'para o ')}, os testes visíveis, o README.md, o workflow).`],
  [/^(\S+): the reference, the project's design: (.+)$/, '$1: a referência, o projeto atual: $2'],
  // a System's constraints (bench-constraints-ui.js)
  [/^(\S+): ([\s\S]+) \(a bench's pins are in its FPGAs' constraints files now\)\.$/, (m, f, l) => `${f}: ${t(l)} (os pinos de uma bancada estão agora nos ficheiros de restrições das suas FPGAs).`],
  [/^(\S+\.json): (\S+): its pins are its constraints file (\S+)'s; the older ones left on its part taken off \((.+)\)\.$/,
    (m, f, d, c, l) => `${f}: ${d}: os seus pinos são os do seu ficheiro de restrições ${c}; os antigos que ficaram no seu componente foram retirados (${l.replace(/, the file's /g, ', no ficheiro ').replace(/, none in the file/g, ', nenhum no ficheiro')}).`],
  // the System's runs (web/js/bench-emu-view.js, bench-sim-view.js, bench-serial-ui.js: their say(), the console's through
  // bench-open.js's and bench-emu-open.js's onMessage; the runs' names, paused and ready: i18n-bench.js's)
  // (in a Worker where JSPI is: its build not loaded, #7784)
  [/^ESP32 (\S+): MicroPython (on this thread \(JSPI\)|in a Worker \(Atomics\))(?:: Silinx's MicroPython build for JSPI not loaded \(([\s\S]*)\))?$/,
    (m, id, w, e) => `ESP32 ${id}: MicroPython ${w.startsWith('on') ? 'nesta thread (JSPI)' : 'num Worker (Atomics)'}${e != null ? `: a compilação do MicroPython do Silinx para JSPI não foi carregada (${t(e)})` : ''}`],
  [/^Web Serial is not in this browser: a real board's serial port needs Chrome or Edge \(not Safari, nor the iPad\)(\.?)$/, 'O Web Serial não existe neste navegador: a porta série de uma placa real precisa do Chrome ou do Edge (não do Safari, nem do iPad)$1'],
  [/^the real board's serial port was lost \(([\s\S]*)\): the terminal shows the emulation again\.$/, (m, e) => `a porta série da placa real perdeu-se (${t(e)}): o terminal mostra de novo a emulação.`],
  // (a bench's real boards, #9248: core/bench-real.js, web/js/bench-real-ports.js, web/js/circuit-node-props.js)
  [/^(\S+) is the real board on (.+) \((\d+) baud, (\S+)\): the bench runs in real time\.$/, (m, id, at, b, f) => `${id} é a placa real em ${t(at)} (${b} baud, ${f}): a bancada corre em tempo real.`],
  [/^(\S+): set to run its firmware in QEMU, which only the MCP server's simulate does: its MicroPython is simulated here$/, '$1: definido para correr o seu firmware no QEMU, o que só o simulate do servidor MCP faz: aqui é simulado o seu MicroPython'],
  [/^(.+): a real board or in QEMU, not both$/, '$1: uma placa real ou no QEMU, não os dois'],
  [/^(\S+) runs (.+) in QEMU (\S+), its UART0 on the cable (\S+) \((\d+) baud, (\S+)\): the bench runs in real time\.$/, (m, id, file, v, c, b, f) => `${id} corre ${file} no QEMU ${v}, a sua UART0 no cabo ${c} (${b} baud, ${f}): a bancada corre em tempo real.`],
  [/^(\S+): this computer's Espressif QEMU is the release (\d+): what a firmware receives while it boots can crash it \(a fault of that QEMU, corrected in the release (\d+): (\S+)\)$/, '$1: o QEMU da Espressif deste computador é a versão $2: o que um firmware recebe enquanto arranca pode fazê-lo falhar (um defeito desse QEMU, corrigido na versão $3: $4)'],
  [/^the bench was at most (\d+) ms behind real time(?:, (\d+) ms of it not caught up)?\.$/, (m, n, l) => `a bancada esteve no máximo ${n} ms atrasada em relação ao tempo real${l ? `, ${l} ms deles não recuperados` : ''}.`],
  [/^(?:(\S+): )?the bench is slower than real time: ([\d.]+) s behind the device outside it so far$/, (m, id, s) => `${id ? `${id}: ` : ''}a bancada é mais lenta do que o tempo real: ${s.replace('.', ',')} s atrasada em relação ao dispositivo fora dela até agora`],
  [/^(\S+): (\S+) driven to ([01]) while (\S+)'s (\S+) drives it to ([01]) over the cable (\S+): a short circuit$/, '$1: $2 posto a $3 enquanto $5 de $4 o põe a $6 pelo cabo $7: um curto-circuito'],
  [/^(\S+): a (real board|QEMU), only its serial port is on the bench: its (.+) in the circuit (?:is|are) left out$/, (m, id, w, p) => `${id}: ${REAL[w]}, só a sua porta série está na bancada: ${p} no circuito fica de fora`],
  [/^(\S+): a (real board|QEMU) is on the bench by a UART cable alone: its cables? (.+) cannot reach it$/, (m, id, w, c) => `${id}: ${REAL[w]} está na bancada só por um cabo UART: ${c} não chega ${w === 'QEMU' ? 'a ele' : 'a ela'}`],
  [/^(\S+): a (real board|QEMU) needs one UART cable, its serial port's: it has (\S+)$/, (m, id, w, n) => `${id}: ${REAL[w]} precisa de um cabo UART, o da sua porta série: tem ${n === 'none' ? 'nenhum' : n}`],
  [/^(\S+): it sets a board's controls, in a run with (real boards|devices outside it) \((.+)\): not together yet$/, (m, p, w, ids) => `${p}: define os controlos de uma placa, numa execução com ${w === 'real boards' ? 'placas reais' : 'dispositivos fora dela'} (${ids}): ainda não em conjunto`],
  [/^(\S+): the browser asks for its serial port only right after a click: run it again$/, '$1: o navegador só pede a sua porta série logo após um clique: execute de novo'],
  [/^(\S+): its serial port is another device's: run it again and choose its own$/, '$1: a sua porta série é a de outro dispositivo: execute de novo e escolha a dele'],
  [/^(\S+): no longer connected: ([\s\S]*)$/, (m, id, e) => `${id}: já não está ligado: ${t(e)}`],
  [/^(\S+): its real board in Simulate Bench, on a serial port chosen when it runs$/, '$1: a sua placa real em Simular a Bancada, numa porta série escolhida ao executar'],
  [/^(\S+): simulated in Simulate Bench$/, '$1: simulado em Simular a Bancada'],
  [/^a serial port$/, 'uma porta série'],
  [/^(.+) did not open: ([\s\S]*)$/, (m, p, e) => `${p} não abriu: ${t(e)}`],
  [/^the serial port did not close: ([\s\S]*)$/, (m, e) => `a porta série não fechou: ${t(e)}`],
  [/^the real board's serial port closed: the terminal shows the emulation again\.$/, 'a porta série da placa real fechou: o terminal mostra de novo a emulação.'],
  // the Symbol Editor's (web/js/symbol-editor.js) and a shared drawing's (collab-drawing.js)
  [/^(\S+): pins (added for the module's new ports|removed, the module has no such ports any more): (.+)$/,
    (m, n, w, l) => `${n}: ${w.startsWith('added') ? 'pinos acrescentados para os novos portos do módulo' : 'pinos removidos, o módulo já não tem esses portos'}: ${l}`],
  [/^(\S+): the symbol reset to the default one$/, '$1: o símbolo reposto no por omissão'],
  [/^(\S+): a (transition|connection) \((\S+)\) removed with what it connected, deleted by another participant\.$/,
    (m, p, w, id) => `${p}: ${w === 'transition' ? 'uma transição' : 'uma ligação'} (${id}) removida com o que ligava, apagado por outro participante.`],
  // Try it's notes (web/js/bench-emu-side.js, bench-emu-fpga.js; the Board Emulator's before #8051)
  [/^the design is compiled \(its netlist, by Yosys\) and runs at up to the board's clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design's messages\.( Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board\.)?$/,
    (m, d) => `o projeto é compilado (a sua netlist, pelo Yosys) e corre até ao ritmo do relógio da placa; os registos sem valor inicial começam a 0, como na FPGA; o motor por eventos mostra os valores X e as mensagens do projeto.${d ? ` ${DIGITS}` : ''}`],
  [/^the design is simulated from its HDL \(behavioural RTL\) at a reduced clock rate; registers without an initial value start at 0, as on the FPGA(?:\.|(; each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board\.))$/,
    (m, d) => `o projeto é simulado a partir do seu HDL (RTL comportamental) a um ritmo de relógio reduzido; os registos sem valor inicial começam a 0, como na FPGA${d ? `; ${DIGITS[0].toLowerCase()}${DIGITS.slice(1)}` : '.'}`],
  [/^the event-driven engine by default on this device \((.+)\): choose Engine ▸ Compiled to run the design at the board's real speed\.$/,
    (m, r) => `o motor por eventos por omissão neste dispositivo (${t(r)}): escolha Motor ▸ Compilado para correr o projeto à velocidade real da placa.`],
  [/^compiled engine: ([\s\S]+)$/, (m, w) => `motor compilado: ${t(w)}`],
  // (why the compiled engine is not the default: a slow device, core/emulate-engine.js slowDevice)
  [/^(?:\d+ processor cores?|[\d.]+ GB of memory)(?:, (?:\d+ processor cores?|[\d.]+ GB of memory))*$/,
    (m) => m.replace(/(\d+) processor cores?/g, (x, n) => `${n} núcleo${n === '1' ? '' : 's'} de processador`).replace(/([\d.]+) GB of memory/g, '$1 GB de memória')],
  [/^([A-Za-z]\w*): its timing generics divided by (\S+) \((.+)\), so that its counters advance at Try it's speed; the design is not changed\.$/,
    '$1: os seus genéricos de temporização divididos por $2 ($3), para que os seus contadores avancem à velocidade do Experimentar; o projeto não muda.'],
  [/^the VGA monitor: ([\s\S]+)$/, (m, w) => `o monitor VGA: ${t(w)}`],
  [/^the serial terminal: TX: (.+) · RX: (.+)\.$/, (m, tx, rx) => `o terminal série: TX: ${serialPin(tx)} · RX: ${serialPin(rx)}.`],
  [/^the serial terminal needs the compiled engine \(the event-driven one is too slow for a frame\)\.$/, 'o terminal série precisa do motor compilado (o por eventos é demasiado lento para uma trama).'],
  // (a bench's FPGA board's, its node's id first: the System Emulator's, #8051)
  // (an FPGA board's power switch on the event-driven engine, the System Emulator's, #8051 phase 3c)
  [/^([A-Za-z]\w*): its design not started again: the event-driven engine cannot \(the toolbar's Reset does\)\.$/, (m, id) => `${id}: o seu design não recomeçou: o motor por eventos não o consegue (o Reset da barra de ferramentas consegue).`],
  [/^([A-Za-z]\w*): the (VGA monitor: [\s\S]+|serial terminal: TX: .+ · RX: .+\.|serial terminal needs the compiled engine \(the event-driven one is too slow for a frame\)\.)$/, (m, id, x) => `${id}: ${t(`the ${x}`)}`],
  // the catch-alls, after the specific ones above: a serial terminal's, the toolchain's reason
  [/^Serial terminal (\S+): ([\s\S]+)$/, (m, id, e) => `Terminal série ${id}: ${t(e)}`],   // (the System's runs' names: i18n-bench.js's)
  [/^Toolchain: ([\s\S]+)\.$/, (m, r) => `Toolchain: ${t(r)}.`],
];
