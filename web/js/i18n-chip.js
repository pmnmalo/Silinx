// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Portuguese of Check for a Chip (#11127): core/chip-checks.js's messages. Merged into web/js/i18n.js after start-up (its
// lateDictionaries).
import { t } from './i18n.js';

export const CHIP_PT = {
  'Check for a Chip': 'Verificar para um Chip',
  // (Export Project (.zip)…'s LibreLane project, #11128: web/js/chip-export.js)
  'Top module:': 'Módulo de topo:', 'Clock period (ns):': 'Período do relógio (ns):', 'Process:': 'Processo:',
  // (its Tiny Tapeout project, #11129: web/js/chip-tiny-tapeout.js)
  'Tiny Tapeout (chip)': 'Tiny Tapeout (chip)', 'Tiny Tapeout Project': 'Projeto Tiny Tapeout', 'Title:': 'Título:', 'Author:': 'Autor:', 'Tiles:': 'Blocos (tiles):', 'Licence:': 'Licença:',
  'None, I choose later': 'Nenhuma, escolho depois', 'rst_n, inverted': 'rst_n, invertido', 'rst_n (level not shown)': 'rst_n (nível não mostrado)', 'rst_n, inverted (level not shown)': 'rst_n, invertido (nível não mostrado)',
  'A project for Tiny Tapeout, which makes chips of many small designs: one module of the design in its wrapper, with its pins. Check for a Chip runs first; then you give the title, the author and the pins. Silinx submits nothing.':
    'Um projeto para o Tiny Tapeout, que faz chips de muitos circuitos pequenos: um módulo do circuito no invólucro dele, com os seus pinos. Verificar para um Chip corre primeiro; depois dá o título, o autor e os pinos. O Silinx não submete nada.',
  'A design submitted to Tiny Tapeout is published, and the licence given to Tiny Tapeout cannot be withdrawn.': 'Um circuito submetido ao Tiny Tapeout é publicado, e a licença dada ao Tiny Tapeout não pode ser retirada.',
  'The project has no LICENSE file: add one before you submit it. Tiny Tapeout asks for terms compatible with Apache-2.0.': 'O projeto não tem um ficheiro LICENSE: junte um antes de o submeter. O Tiny Tapeout pede termos compatíveis com a Apache-2.0.',
  'No port of the design is on rst_n: nothing resets it when the chip starts.': 'Nenhum porto do circuito está em rst_n: nada lhe faz o reset quando o chip arranca.',
  "Give the project's title.": 'Dê o título do projeto.', "Give the project's author.": 'Dê o autor do projeto.', "Give the project's description.": 'Dê a descrição do projeto.',
  'The top module is named tt_um_ and letters, digits or _.': 'O módulo de topo chama-se tt_um_ e letras, algarismos ou _.',
  'The project has no HDL module to make a chip of.': 'O projeto não tem nenhum módulo HDL a partir do qual fazer um chip.',
  'A project for LibreLane, which makes the layout of a chip: one module of the design as a flat Verilog file, its settings and its timing constraints. Check for a Chip runs first; a design with an error makes no file.':
    'Um projeto para o LibreLane, que faz o layout de um chip: um módulo do circuito num único ficheiro Verilog, as suas definições e as suas restrições de tempo. Verificar para um Chip corre primeiro; um circuito com um erro não dá nenhum ficheiro.',
  // (a project exported although its reset was not checked to the end, #11192)
  'Reset Not Checked': 'Reset não verificado', 'Export, Not Checked': 'Exportar, não verificado',
  'Export the project all the same? It is marked "reset not checked". A register that the reset does not set starts a chip at any value, and the tools that make the chip do not say so.':
    'Exportar o projeto mesmo assim? Fica marcado "reset not checked" (reset não verificado). Um registo que o reset não inicializa começa num chip com um valor qualquer, e as ferramentas que fazem o chip não o dizem.',
  'The project is marked "reset not checked": whether its reset sets every register is not known, and the tools that make the chip do not say it. Look for a register that the reset does not set before you make a chip of it.':
    'O projeto está marcado "reset not checked" (reset não verificado): não se sabe se o seu reset inicializa todos os registos, e as ferramentas que fazem o chip não o dizem. Procure um registo que o reset não inicialize antes de fazer um chip dele.',
  'the design has no reset input that sets it in 40 clock cycles.': 'o circuito não tem uma entrada de reset que o inicialize em 40 ciclos de relógio.',
  'the reset was not checked to the end, so the design is neither accepted nor refused': 'o reset não foi verificado até ao fim, por isso o circuito não é aceite nem recusado',
  'it takes too long': 'demora demasiado', 'the simulation ended': 'a simulação terminou',
};
const and = names => names.replace(/ and (\d+) more$/, ' e mais $1');
export const CHIP_PT_PATTERNS = [
  [/^The clock period is a number of ns from (\d+) to (\d+), of 3 decimal places at most$/, 'O período do relógio é um número de ns de $1 a $2, com 3 casas decimais no máximo'],
  [/^LibreLane ends with an error \(setup violations\) when the design does not meet the (\S+) ns period: give CLOCK_PERIOD a longer one in config\.json\.$/,
    'O LibreLane termina com um erro (setup violations) quando o circuito não cumpre o período de $1 ns: dê a CLOCK_PERIOD um maior no config.json.'],
  [/^Exported (\S+): (LibreLane|Tiny Tapeout) project of (\S+) \((\d+) KB\)(, reset not checked)?\.$/, (m, f, kind, top, kb, not) => `Exportado ${f}: projeto ${kind} de ${top} (${kb} KB)${not ? ', reset não verificado' : ''}.`],
  [/^Check for a Chip did not check the reset of (.*) to the end: (.*)\.$/, (m, top, why) => `Verificar para um Chip não verificou o reset de ${top} até ao fim: ${t(why)}.`],
  [/^The (module|clock)'s name, <(.*)>, goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit\.$/,
    (m, w, n) => `O nome do ${w === 'module' ? 'módulo' : 'relógio'}, <${n}>, vai para os ficheiros e os comandos de um projeto para um chip: dê-lhe um só com letras, algarismos e _, que não comece por um algarismo.`],
  [/^"(.*)" Line (\d+): the file names a licence of its own \((.*)\): the project has no LICENSE file\. Tiny Tapeout asks for terms compatible with Apache-2\.0; whether they are is for you to find out\.$/,
    '"$1" Linha $2: o ficheiro indica uma licença própria ($3): o projeto não tem um ficheiro LICENSE. O Tiny Tapeout pede termos compatíveis com a Apache-2.0; cabe-lhe saber se o são.'],
  [/^Port <(.*)> looks like a reset active (high|low): at that level it sets registers that it does not set at the other\. Look in the source\.$/,
    (m, p, l) => `O porto <${p}> parece um reset ativo a ${l === 'high' ? '1' : '0'}: nesse nível inicializa registos que no outro não inicializa. Veja no código.`],
  [/^Port <(.*)> is taken as a reset active (high|low), (which the design does not show|but in the design it looks like the other level|but more registers are set with it active (?:high|low))\. If it is active (?:high|low), put it on (?:rst_n|rst_n, inverted); if it is no reset, on another pin\. Connected wrongly, the design stays in reset for ever\.$/,
    (m, p, l, why) => `O porto <${p}> é tomado como um reset ativo a ${l === 'high' ? '1' : '0'}, ${why.startsWith('which') ? 'o que o circuito não mostra' : why.includes('looks') ? 'mas no circuito parece o outro nível' : `mas inicializa mais registos ativo a ${l === 'high' ? '0' : '1'}`}. Se for ativo a ${l === 'high' ? '0' : '1'}, ponha-o em ${l === 'high' ? 'rst_n' : 'rst_n, invertido'}; se não for um reset, noutro pino. Mal ligado, o circuito fica em reset para sempre.`],
  [/^Choose the pin of (.*): in the design it looks like a reset active (high|low), and (its name suggests|more registers are set with it) active (?:high|low)\. Look in the source: active low, it goes on rst_n; active high, on rst_n, inverted\. Connected wrongly, the design stays in reset for ever\.$/,
    (m, p, l, why) => `Escolha o pino de ${p}: no circuito parece um reset ativo a ${l === 'high' ? '1' : '0'}, e ${why.startsWith('its') ? 'o nome sugere' : 'inicializa mais registos'} ativo a ${l === 'high' ? '0' : '1'}. Veja no código: ativo a 0, fica em rst_n; ativo a 1, em rst_n, invertido. Mal ligado, o circuito fica em reset para sempre.`],
  [/^The reset is taken to be (\S+), active (high|low), (?:which the design does not show|but in the design it looks active (high|low)): look for it in the source\.$/, (m, r, l, o) => `Toma-se ${r} como o reset, ativo a ${l === 'high' ? '1' : '0'}, ${o ? `mas no circuito parece ativo a ${o === 'high' ? '1' : '0'}` : 'o que o circuito não mostra'}: procure-o no código.`],
  [/^Tiny Tapeout keeps the names that begin with (\S+) for itself\.$/, 'O Tiny Tapeout reserva para si os nomes que começam por $1.'],
  [/^The design's own module is named (\S+): give the project's top module another name\.$/, 'O módulo do próprio circuito chama-se $1: dê outro nome ao módulo de topo do projeto.'],
  [/^(\S+) and (\S+) are both on (\S+)\.$/, '$1 e $2 estão ambos em $3.'],
  [/^The design has (\d+) input bits and (\d+) output bits besides its clock and its reset: Tiny Tapeout has 8 input pins, 8 output pins and 8 of either\.$/,
    'O circuito tem $1 bits de entrada e $2 bits de saída além do relógio e do reset: o Tiny Tapeout tem 8 pinos de entrada, 8 de saída e 8 de qualquer dos dois.'],
  [/^Port <(.*)> is of both directions: a Tiny Tapeout pin takes an input, an output and its enable apart\.$/, 'O porto <$1> é dos dois sentidos: um pino do Tiny Tapeout recebe à parte uma entrada, uma saída e a ativação desta.'],
  [/^Output <(.*)> is three-state: a Tiny Tapeout output pin is always driven\.$/, 'A saída <$1> é de três estados: um pino de saída do Tiny Tapeout está sempre ativo.'],
  [/^Port <(.*)> is not of bits: no pin takes it\.$/, 'O porto <$1> não é de bits: nenhum pino o recebe.'],
  [/^The design has (\d+) clocks: (.*)\. Its project for a chip is made for one\.$/, 'O circuito tem $1 relógios: $2. O seu projeto para um chip é feito para um só.'],
  [/^The design's clock is a bit of <(.*)>: its project for a chip takes a clock input of one bit\.$/, 'O relógio do circuito é um bit de <$1>: o seu projeto para um chip precisa de uma entrada de relógio de um bit.'],
  [/^Register <(.*)> has a known value at the start of the simulation, and an unknown one on a chip: (.*)$/, (m, r, why) => `O registo <${r}> tem um valor conhecido no início da simulação e um valor desconhecido num chip: ${t(why)}`],
  [/^Output <(.*)> has a known value in the simulation, and an unknown one on a chip: it depends on (a register|(\d+) registers) with no known value \((.*)\), and (.*)$/,
    (m, o, one, n, names, why) => `A saída <${o}> tem um valor conhecido na simulação e um valor desconhecido num chip: depende de ${n ? `${n} registos` : 'um registo'} sem valor conhecido (${and(names)}), e ${t(why)}`],
  [/^the reset (\S+) does not set it in 40 clock cycles\.$/, 'o reset $1 não o inicializa em 40 ciclos de relógio.'],
  [/^Register <(.*)> makes the reset of (a register|(\d+) registers) \((.*)\) by counting from its initial value, which a chip does not have: reset them from an input\.$/,
    (m, r, one, n, names) => `O registo <${r}> faz o reset de ${n ? `${n} registos` : 'um registo'} (${and(names)}) contando a partir do seu valor inicial, que um chip não tem: faça-lhes o reset a partir de uma entrada.`],
  [/^Memory <(.*)> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset\.$/,
    'A memória <$1> é escrita e tem conteúdo inicial, que um chip perde: torne-a uma constante, ou faça o circuito escrevê-lo depois do reset.'],
  [/^Memory <(.*)> \((\d+) x (\d+)\) becomes (\d+) flip-flops on a chip, about (.*) on (\w+)\.$/, 'A memória <$1> ($2 x $3) passa a $4 flip-flops num chip, cerca de $5 em $6.'],
  [/^The design's written memories hold (\d+) bits, all flip-flops on a chip: at most (\d+)\.$/, 'As memórias escritas do circuito têm $1 bits, todos flip-flops num chip: no máximo $2.'],
  [/^Instance <(.*)>: <(.*)> is a part of an FPGA; a chip has none\. Describe what it does in the design's own HDL\.$/, 'Instância <$1>: <$2> é um componente de uma FPGA; um chip não o tem. Descreva o que faz no HDL do próprio circuito.'],
  [/^Instance <(.*)>: the module <(.*)> has no description to make a chip of\.$/, 'Instância <$1>: o módulo <$2> não tem uma descrição a partir da qual fazer um chip.'],
  [/^Register <(.*)> is loaded asynchronously with a value that is not constant: no cell of the chip does it\. Load it on the clock edge\.$/,
    'O registo <$1> é carregado assincronamente com um valor que não é constante: nenhuma célula do chip o faz. Carregue-o no flanco do relógio.'],
  [/^Signal <(.*)> is a latch: LibreLane stops at one unless the project says it is meant\.$/, 'O sinal <$1> é uma latch: o LibreLane para numa, a não ser que o projeto diga que é intencional.'],
  [/^Signal <(.*)> is three-state: it takes three-state cells, and Tiny Tapeout's bidirectional pins need an output enable \(uio_oe\) in place of it\.$/,
    'O sinal <$1> é de três estados: usa células de três estados, e os pinos bidirecionais do Tiny Tapeout precisam, em vez dele, de um sinal de ativação da saída (uio_oe).'],
  [/^Signal <(.*)> is a clock made by logic: the chip's timing is checked for the clocks that come from a pin\.$/, 'O sinal <$1> é um relógio feito por lógica: os tempos do chip são verificados para os relógios que vêm de um pino.'],
  [/^Output <(.*)> has no driver\.$/, 'A saída <$1> não tem nenhuma fonte.'],
  [/^Output <(.*)> has no driver for (\d+) of its (\d+) bits\.$/, 'A saída <$1> não tem fonte em $2 dos seus $3 bits.'],
  [/^Whether the reset sets every register was not checked: (.*)\.$/, (m, why) => `Não se verificou se o reset inicializa todos os registos: ${t(why)}.`],
  [/^The reset is (\S+), active (high|low)\.$/, (m, r, l) => `O reset é ${r}, ativo a ${l === 'high' ? '1' : '0'}.`],
  [/^No reset was looked for: no register was seen to need its initial value; one with none is unknown in the simulation too\.$/, 'Não se procurou um reset: não se viu nenhum registo que precise do seu valor inicial; um que não o tenha é desconhecido também na simulação.'],
  [/^the resets (.*) do not set it in 40 clock cycles\.$/, 'os resets $1 não o inicializam em 40 ciclos de relógio.'],
  [/^The design has (\d+) resets: (.*)\. Hold (both|them all) at power-up; Tiny Tapeout has one reset pin\.$/, (m, n, each, all) => `O circuito tem ${n} resets: ${each.split('; ').map(x => x.replace(/^(.*), active (high|low), sets (.*)$/, (y, r, l, names) => `${r}, ativo a ${l === 'high' ? '1' : '0'}, inicializa ${and(names)}`)).join('; ')}. Mantenha ${all === 'both' ? 'ambos' : 'todos'} ativos ao ligar; o Tiny Tapeout tem um só pino de reset.`],
  [/^"(.*)" Line (\d+): a (\d+) x (\d+) multiplier, about (.*) on (\w+)\.$/, '"$1" Linha $2: um multiplicador de $3 x $4, cerca de $5 em $6.'],
];
