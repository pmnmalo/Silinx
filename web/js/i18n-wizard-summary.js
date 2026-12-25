// Portuguese texts of the wizards' summaries (#9399), merged into web/js/i18n.js after start-up: each line of a <pre> marked
// data-i18n-lines translated by itself. New Project's lines keep their columns.
import { t } from './i18n.js';

const NONE = (v) => (v === 'none' ? 'nenhuma' : v);
const VERB = (v) => (v === 'create' ? 'criar' : 'escrever de novo');
// (the reset's: "synchronous", "asynchronous"; "high", "low")
const SYNC = (v) => (v === 'asynchronous' ? 'assíncrono' : 'síncrono');
const LEVEL = (v) => (v === 'high' ? 'ativo a 1' : 'ativo a 0');

export const WIZARD_SUMMARY_PT = {
  'Project Navigator will create a new project with the following specifications.': 'O Project Navigator vai criar um projeto novo com as especificações seguintes.',
  'Flow:': 'Fluxo:',
  'Start with:   Multi-device': 'Começar com:     Multidispositivo', 'Start with:   Single device': 'Começar com:     Dispositivo único', 'Start with:   Circuit': 'Começar com:     Circuito',
  'Top-Level Source: its bench (FPGA and microcontroller boards)': 'Fonte de Topo:   a sua bancada (placas de FPGA e de microcontrolador)',
  'Simulator:        Simulate Bench': 'Simulador:       Simular a Bancada',
  'Board:        None Specified': 'Placa:          Nenhuma',
  // the state diagram's, the chart's, the Petri net's, the schematic's
  'Then set the outputs of the states (and of the transitions, Mealy) in the editor.': 'Depois defina as saídas dos estados (e das transições, Mealy) no editor.',
  'Then add the decision boxes and the outputs in the editor.': 'Depois acrescente as caixas de decisão e as saídas no editor.',
  'Then draw its places, transitions and arcs; the outputs are set by the places (while marked) and the transitions (when they fire).':
    'Depois desenhe os lugares, as transições e os arcos; as saídas são definidas pelos lugares (enquanto marcados) e pelas transições (quando disparam).',
  'Then change it in the editor as you wish; the outputs are set by the places (while marked) and the transitions (when they fire).':
    'Depois altere-a no editor como quiser; as saídas são definidas pelos lugares (enquanto marcados) e pelas transições (quando disparam).',
  'Then place the symbols in the middle of the sheet and wire them to the markers.': 'Depois coloque os símbolos no meio da folha e ligue-os aos marcadores.',
  'Then change it in the schematic editor as you wish.': 'Depois altere-o no editor de esquemáticos como quiser.',
  // the module's, the memory's
  'Logic: combinational (one process)': 'Lógica: combinatória (um processo)', 'Logic: combinational (one assignment per output)': 'Lógica: combinatória (uma atribuição por saída)',
  'Written as: inferable HDL': 'Escrita como: HDL que a síntese infere', 'Initial contents: zeros': 'Conteúdo inicial: zeros',
  // the test bench's
  'No clock': 'Sem relógio',
  'Vectors: none — a skeleton: write the stimulus (set the inputs, wait, check the outputs) where the comments show.':
    'Vetores: nenhum — um esqueleto: escreva os estímulos (definir as entradas, esperar, verificar as saídas) onde os comentários mostram.',
  'Expected values: none (the outputs are only reported)': 'Valores esperados: nenhum (as saídas são só relatadas)',
  'Run it with Simulate Behavioral Model: the console shows each mismatch and TEST PASSED / TEST FAILED.':
    'Execute-a com Simular o Modelo Comportamental: a consola mostra cada diferença e TEST PASSED / TEST FAILED.',
};

export const WIZARD_SUMMARY_PT_PATTERNS = [
  [/^Project Name: (.+)$/, 'Nome do Projeto: $1'],
  [/^Template: {5}(.+)$/, 'Modelo:          $1'],
  [/^Board: {8}(.+)$/, 'Placa:          $1'],
  [/^Family: {7}(.+)$/, 'Família:        $1'],
  [/^Device: {7}(.+)$/, 'Dispositivo:    $1'],
  [/^Package: {6}(.+)$/, 'Encapsulamento: $1'],
  [/^Speed: {8}(.+)$/, 'Velocidade:     $1'],
  [/^Processor: {4}(.+)$/, 'Processador:    $1'],
  [/^Starter: {6}(\S+) \(its Build makes (.+)\)$/, 'Inicial:        $1 (o seu Construir faz $2)'],
  [/^Starter: {6}(\S+) \(Silinx does not build it: (XC\d+) does, in MPLAB X, and its \.hex is given as the Firmware\)$/, 'Inicial:        $1 (o Silinx não o constrói: constrói-o o $2, no MPLAB X, e o seu .hex é dado como o Firmware)'],
  [/^Starter: {6}(.+)$/, 'Inicial:        $1'],
  [/^Python: {7}(.+)$/, 'Python:         $1'],
  [/^The wizard will create the state diagram (.+) and open it in the FSM editor\.$/, 'O assistente vai criar o diagrama de estados $1 e abri-lo no editor de FSM.'],
  [/^The wizard will create the ASM chart (.+) and open it in the ASM editor\.$/, 'O assistente vai criar o fluxograma ASM $1 e abri-lo no editor de ASM.'],
  [/^The wizard will create the Petri net (.+) and open it in the Petri net editor\.$/, 'O assistente vai criar a rede de Petri $1 e abri-la no editor de redes de Petri.'],
  [/^The wizard will create the schematic (.+) and open it in the schematic editor\.$/, 'O assistente vai criar o esquemático $1 e abri-lo no editor de esquemáticos.'],
  [/^The wizard will create the digital electronic circuit (.+) and open it in the circuit editor\.$/, 'O assistente vai criar o circuito eletrónico digital $1 e abri-lo no editor de circuitos.'],
  [/^The wizard will create the Boolean algebra source (.+) and open it in its editor\.$/, 'O assistente vai criar a fonte de álgebra booleana $1 e abri-la no seu editor.'],
  [/^The wizard will create the test bench (.+) \((VHDL|Verilog)\) and select it in the Simulation view\.$/, 'O assistente vai criar a bancada de teste $1 ($2) e selecioná-la na vista de Simulação.'],
  [/^The wizard will create (.+) \((VHDL|Verilog)\) and open it\.$/, 'O assistente vai criar $1 ($2) e abri-lo.'],
  [/^The wizard will (create|write again) (.+) \((VHDL|Verilog)\): the module (\w+), an XADC reading (\d+) channel\(s\)\.$/, (m, v, p, l, n, c) => `O assistente vai ${VERB(v)} ${p} (${l}): o módulo ${n}, um XADC que lê ${c} canal(is).`],
  [/^The wizard will (create|write again) (.+) \((VHDL|Verilog)\): the module (\w+), a (\w+) and (\d+) global buffer\(s\)\.$/, (m, v, p, l, n, prim, c) => `O assistente vai ${VERB(v)} ${p} (${l}): o módulo ${n}, um ${prim} e ${c} buffer(s) global(is).`],
  [/^The wizard will (create|write again) (.+) \((VHDL|Verilog)\): the module (\w+), an? (\w+)\.$/, (m, v, p, l, n, prim) => `O assistente vai ${VERB(v)} ${p} (${l}): o módulo ${n}, um ${prim}.`],
  [/^The wizard will (create|write again) (.+) \((VHDL|Verilog)\): the module (\w+)\.$/, (m, v, p, l, n) => `O assistente vai ${VERB(v)} ${p} (${l}): o módulo ${n}.`],
  [/^Module: (\w+)(.*), (Mealy|Moore) machine$/, (m, n, note, k) => `Módulo: ${n}${note}, máquina de ${k}`],
  [/^Module: (\w+) \(architecture (\w+)\)$/, 'Módulo: $1 (arquitetura $2)'],
  [/^Module: (\w+) \(its HDL: (VHDL|Verilog)\)$/, 'Módulo: $1 (o seu HDL: $2)'],
  [/^Module: (\w+)( \([^()]+\))?$/, (m, n, note = '') => `Módulo: ${n}${note}`],
  [/^Template: (.+) \((\d+) places, (\d+) transitions\)$/, (m, x, p, n) => `Modelo: ${t(x)} (${p} lugares, ${n} transições)`],
  [/^Template: (.+) \((\d+) symbol\(s\), (\d+) wire\(s\)\)$/, (m, x, s, w) => `Modelo: ${t(x)} (${s} símbolo(s), ${w} fio(s))`],
  [/^Template: (\S.*)$/, (m, x) => `Modelo: ${t(x)}`],
  [/^Setup: (.+)$/, (m, x) => `Configuração: ${t(x)}`],
  [/^Inputs: (.+)$/, (m, v) => `Entradas: ${NONE(v)}`],
  [/^Outputs: (.+)$/, (m, v) => `Saídas: ${NONE(v)}`],
  [/^Transitions: (.+)$/, (m, v) => `Transições: ${NONE(v)}`],
  [/^Generics: (.+)$/, (m, v) => `Genéricos: ${v === 'none' ? 'nenhum' : v}`],
  [/^Input markers \(left edge\): (.+)$/, (m, v) => `Marcadores de entrada (margem esquerda): ${v === 'none' ? 'nenhum' : v}`],
  [/^Output markers \(right edge\): (.+)$/, (m, v) => `Marcadores de saída (margem direita): ${v === 'none' ? 'nenhum' : v}`],
  [/^Bidirectional markers \(right edge, below the outputs\): (.+)$/, 'Marcadores bidirecionais (margem direita, abaixo das saídas): $1'],
  [/^Bidirectional \(inout, tri-state\): (.+); each one gets an output enable (.+)$/, 'Bidirecionais (inout, três estados): $1; cada um recebe uma habilitação de saída $2'],
  [/^States: (.+) \(initial: (\w+)\)$/, 'Estados: $1 (inicial: $2)'],
  [/^States: (.+)$/, 'Estados: $1'],
  [/^Clock: (\S+); reset: (\S+) \((synchronous|asynchronous), active high\)$/, (m, c, r, s) => `Relógio: ${c}; reset: ${r} (${SYNC(s)}, ativo a 1)`],
  [/^Logic: sequential, clock (\S+); (?:no reset|(synchronous|asynchronous) reset (\S+) active (high|low))(?:; enable (\S+))?$/,
    (m, c, s, r, l, e) => `Lógica: sequencial, relógio ${c}; ${s ? `reset ${SYNC(s)} ${r} ${LEVEL(l)}` : 'sem reset'}${e ? `; habilitação ${e}` : ''}`],
  // (after its RAM: or ROM:, which i18n.js's own pattern keeps)
  [/^(\d+) words of (\d+) bits, (one port|two ports)(?:, (.+))?$/, (m, d, w, p, mode) => `${d} palavras de ${w} bits, ${p === 'one port' ? 'um porto' : 'dois portos'}${mode ? `, ${t(mode)}` : ''}`],
  [/^Written as: (\d+ \S+)$/, 'Escrita como: $1'],
  [/^Initial contents: (.+)$/, 'Conteúdo inicial: $1'],
  [/^Input: (\w+), ([\d.]+ \w+)(, from a pin \(IBUFG\))?(, divided by 2)?$/, (m, i, f, pin, div) => `Entrada: ${i}, ${f}${pin ? ', de um pino (IBUFG)' : ''}${div ? ', dividida por 2' : ''}`],
  // (the Clocking Wizard's outputs, #9540; its plan's notes: i18n-clocking.js)
  [/^Output (\w+): ([\d.]+ MHz) \((.+?): (.+)\)(?:, asked ([\d.]+ MHz))?$/,
    (m, o, f, pin, note, asked) => `Saída ${o}: ${f} (${pin}: ${note.replace('(CLKIN divided by 2)', '(CLKIN dividido por 2)')})${asked ? `, pedida ${asked}` : ''}`],
  [/^Reset: none$/, 'Reset: nenhum'],
  [/^Reset: (\w+), active '([01])' for (\d+) (clock cycle\(s\)|x 10 ns)$/, (m, r, l, n, u) => `Reset: ${r}, ativo a '${l}' durante ${n} ${u === 'x 10 ns' ? u : 'ciclo(s) de relógio'}`],
  [/^Unit under test: (.+)$/, 'Unidade em teste: $1'],
  [/^Clock: (\w+), ([\d.]+) ns( \(sequential test, one vector per clock cycle\))?$/, (m, c, p, q) => `Relógio: ${c}, ${p} ns${q ? ' (teste sequencial, um vetor por ciclo de relógio)' : ''}`],
  [/^Combinational test, settling time ([\d.]+) ns$/, 'Teste combinatório, tempo de estabilização $1 ns'],
  [/^Vectors: (\d+) \((.+)\)$/, (m, n, k) => `Vetores: ${n} (${t(k)})`],
  [/^Expected values: (\d+) vector\(s\) checked$/, 'Valores esperados: $1 vetor(es) verificado(s)'],
  [/^Expected values: the reference model (.+)'s \((\w+)(?:, compared (\d+) cycle\(s\) later)?\)$/, (m, f, fn, n) => `Valores esperados: os do modelo de referência ${f} (${fn}${n ? `, comparados ${n} ciclo(s) depois` : ''})`],
  [/^Seed (\S+): its vectors kept as a directed test \(no seed, no cover points\)$/, 'Semente $1: os seus vetores guardados como um teste dirigido (sem semente, sem pontos de cobertura)'],
  [/^Seed (\S+): the same seed gives the same vectors; the first mismatch is reported with its cycle and the seed$/, 'Semente $1: a mesma semente dá os mesmos vetores; a primeira diferença é relatada com o seu ciclo e a semente'],
  [/^Sequence (\S+): vectors (\d+) to (\d+)(, .+)?$/, 'Sequência $1: vetores $2 a $3$4'],
  [/^Cover points: (.+)$/, (m, v) => `Pontos de cobertura: ${v === 'none' ? 'nenhum' : v}`],
  [/^Bidirectional ports: (.+) \(driven by the bench in (\d+) vector\(s\), released in (\d+)\)$/, 'Portos bidirecionais: $1 (comandados pela bancada em $2 vetor(es), libertados em $3)'],
  [/^Parts: (\d+) \((.+)\)$/, (m, n, c) => `Peças: ${n} (${t(c)})`],
];
