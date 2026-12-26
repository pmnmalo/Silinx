// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Portuguese of Check for a Chip (#11127): core/chip-checks.js's messages. Merged into web/js/i18n.js after start-up (its
// lateDictionaries).
import { t } from './i18n.js';

export const CHIP_PT = {
  'Check for a Chip': 'Verificar para um Chip',
  'the design has no reset input that sets it.': 'o circuito não tem uma entrada de reset que o inicialize.',
  'the reset was not checked to the end, so the design is neither accepted nor refused': 'o reset não foi verificado até ao fim, por isso o circuito não é aceite nem recusado',
  'it takes too long': 'demora demasiado', 'the simulation ended': 'a simulação terminou',
};
const and = names => names.replace(/ and (\d+) more$/, ' e mais $1');
export const CHIP_PT_PATTERNS = [
  [/^Register <(.*)> has a known value at the start of the simulation, and an unknown one on a chip: (.*)$/, (m, r, why) => `O registo <${r}> tem um valor conhecido no início da simulação e um valor desconhecido num chip: ${t(why)}`],
  [/^the reset (\S+) does not set it\.$/, 'o reset $1 não o inicializa.'],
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
  [/^the resets (.*) do not set it\.$/, 'os resets $1 não o inicializam.'],
  [/^The design has (\d+) resets: (.*)\. Hold (both|them all) at power-up; Tiny Tapeout has one reset pin\.$/, (m, n, each, all) => `O circuito tem ${n} resets: ${each.split('; ').map(x => x.replace(/^(.*), active (high|low), sets (.*)$/, (y, r, l, names) => `${r}, ativo a ${l === 'high' ? '1' : '0'}, inicializa ${and(names)}`)).join('; ')}. Mantenha ${all === 'both' ? 'ambos' : 'todos'} ativos ao ligar; o Tiny Tapeout tem um só pino de reset.`],
  [/^"(.*)" Line (\d+): a (\d+) x (\d+) multiplier, about (.*) on (\w+)\.$/, '"$1" Linha $2: um multiplicador de $3 x $4, cerca de $5 em $6.'],
];
