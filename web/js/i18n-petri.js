// Portuguese strings of the Petri net editor (web/js/petri-editor.js; merged into the dictionary of i18n.js).
import { exprReason } from './i18n-expr.js';
export const PETRI_PT = {
  // New Source, menus, processes, hierarchy
  'Petri Net': 'Rede de Petri', 'Petri Net Editor…': 'Editor de Redes de Petri…', 'View/Edit Petri Net': 'Ver/Editar Rede de Petri',
  'Open Petri Net': 'Abrir Rede de Petri',
  // its state machine (#2696)
  'View State Machine (FSM)': 'Ver Máquina de Estados (FSM)', 'The state machine of the Petri net: its state space (read-only)': 'A máquina de estados da rede de Petri: o seu espaço de estados (só de leitura)',
  'Read-only, the state space of the Petri net': 'Só de leitura, o espaço de estados da rede de Petri',
  // toolbar
  'Place': 'Lugar', 'Transition': 'Transição', 'Arc': 'Arco', 'Inhibitor': 'Inibidor',
  'Analysis and PNML': 'Análise e PNML', 'Fit': 'Ajustar', 'PNML ⇩': 'PNML ⇩', 'PNML ⇧': 'PNML ⇧',
  'Select and move (drag the background to pan, wheel to zoom)': 'Selecionar e mover (arraste o fundo para deslocar, roda para zoom)',
  'Click the drawing to add a place': 'Clique no desenho para acrescentar um lugar',
  'Click the drawing to add a transition': 'Clique no desenho para acrescentar uma transição',
  'Click a place then a transition (or a transition then a place)': 'Clique num lugar e depois numa transição (ou numa transição e depois num lugar)',
  'Click a place then a transition: the transition fires only while the place holds fewer tokens than the weight': 'Clique num lugar e depois numa transição: a transição só dispara enquanto o lugar tiver menos marcas do que o peso',
  'Delete the selection (Del)': 'Apagar a seleção (Del)',
  'Play the net: fire transitions, clock steps, run': 'Jogar a rede: disparar transições, passos de relógio, correr',
  'Check the net for errors and warnings (its token game too: transitions that never fire, deadlocks)': 'Verificar erros e avisos na rede (também o seu jogo de marcas: transições que nunca disparam, bloqueios)',
  'Export the net as PNML (for PIPE, WoPeD, TINA…)': 'Exportar a rede em PNML (para o PIPE, WoPeD, TINA…)',
  'Import a PNML net (replaces this one: Undo brings it back)': 'Importar uma rede PNML (substitui esta: Anular repõe-na)',
  // side panel
  'Net': 'Rede',
  'Name': 'Nome', 'Initial tokens': 'Marcas iniciais', 'Capacity': 'Capacidade',
  '1: a safe place (one flip-flop); more: a counter': '1: um lugar seguro (um flip-flop); mais: um contador',
  'Outputs while marked': 'Saídas enquanto marcado', 'e.g. busy=1, st=2': 'p.ex. busy=1, st=2',
  'Guard': 'Guarda', 'a condition on the inputs, e.g. go & !stop (empty: always)': 'uma condição nas entradas, p.ex. go & !stop (vazia: sempre)',
  'Pulses when it fires': 'Impulsos quando dispara', '1 during the clock cycle after it fired': '1 durante o ciclo de relógio a seguir ao disparo',
  '▲ Higher': '▲ Mais alta', '▼ Lower': '▼ Mais baixa', 'Fire before the others': 'Dispara antes das outras', 'Fire after the others': 'Dispara depois das outras',
  'Weight': 'Peso', 'the tokens it takes': 'as marcas que tira', 'the tokens it puts': 'as marcas que põe',
  'the transition fires while the place holds fewer tokens than this': 'a transição dispara enquanto o lugar tiver menos marcas do que isto',
  'Inhibitor arc': 'Arco inibidor', 'Module name': 'Nome do módulo', 'Inputs': 'Entradas', 'Outputs': 'Saídas',
  'Clock': 'Relógio', 'Reset (synchronous, to the initial marking)': 'Reset (síncrono, para a marcação inicial)', 'Reset (asynchronous, to the initial marking)': 'Reset (assíncrono, para a marcação inicial)',
  'Description': 'Descrição',
  // simulation
  'Simulation': 'Simulação', '⏭ Clock step': '⏭ Passo de relógio', '🎲 Random': '🎲 Aleatório', '▶▶ Run': '▶▶ Correr', '■ Stop': '■ Parar',
  'A clock edge: every enabled transition whose guard is true fires (priority order), as the hardware does': 'Um flanco de relógio: dispara cada transição habilitada com a guarda verdadeira (por prioridade), como faz o hardware',
  'Fire one enabled transition at random (the token game)': 'Disparar uma transição habilitada ao acaso (o jogo das marcas)',
  'Clock steps every half second': 'Passos de relógio a cada meio segundo', 'Back to the initial marking': 'Voltar à marcação inicial',
  'Inputs:': 'Entradas:', 'Outputs:': 'Saídas:', 'Marking:': 'Marcação:', 'No inputs': 'Sem entradas', 'No outputs': 'Sem saídas',
  'Deadlock: no transition can fire, whatever the inputs': 'Bloqueio: nenhuma transição pode disparar, sejam quais forem as entradas',
  'Click an enabled transition (green: its guard is true) to fire it.': 'Clique numa transição habilitada (verde: a guarda é verdadeira) para a disparar.',
  'Deadlock: no transition can fire': 'Bloqueio: nenhuma transição pode disparar', 'No transition is enabled with these inputs': 'Nenhuma transição está habilitada com estas entradas',
  'An inhibitor arc goes from a place to a transition': 'Um arco inibidor vai de um lugar para uma transição', 'An arc joins a place and a transition': 'Um arco liga um lugar e uma transição',
  'These two are joined already: change the weight of that arc': 'Estes dois já estão ligados: mude o peso desse arco',
  'Close the panel': 'Fechar o painel',
  // the Petri Net Wizard (#208, web/js/petri-wizard.js)
  'Petri Net Wizard': 'Assistente de Rede de Petri',
  'Petri net (module) name:': 'Nome da rede de Petri (módulo):',
  'The wizard creates a Petri net with its inputs and outputs declared, ready for you to draw its places, transitions and arcs; its HDL is generated from it.':
    'O assistente cria uma rede de Petri com as entradas e saídas declaradas, pronta para desenhar os lugares, as transições e os arcos; o HDL é gerado a partir dela.',
  'One row per input or output port. Width 1 is a single bit; a width N makes a bus of N bits, numbered N-1 downto 0.':
    'Uma linha por porto de entrada ou de saída. Largura 1 é um só bit; uma largura N faz um barramento de N bits, numerados de N-1 a 0.',
  'One row per input or output port. Width 1 is a single bit (std_logic / wire); a width N makes a bus of N bits, numbered N-1 downto 0.':
    'Uma linha por porto de entrada ou de saída. Largura 1 é um só bit (std_logic / wire); uma largura N faz um barramento de N bits, numerados de N-1 a 0.',
  'Reset (synchronous, to the initial marking):': 'Reset (síncrono, para a marcação inicial):',
  // analysis (#188)
  '∑ Analysis': '∑ Análise', 'Analysis': 'Análise', 'Reachable markings, bounds, deadlocks, liveness, invariants': 'Marcações alcançáveis, limites, bloqueios, vivacidade, invariantes',
  'Bounded': 'Limitada', 'safe (at most 1 token in each place)': 'segura (no máximo 1 marca em cada lugar)', 'Deadlocks': 'Bloqueios',
  'Live': 'Viva', 'unknown (partial graph)': 'desconhecido (grafo parcial)', 'yes: every transition can always fire again': 'sim: cada transição pode sempre voltar a disparar',
  'no': 'não', 'Reversible': 'Reversível', 'yes: the initial marking can always be reached again': 'sim: a marcação inicial pode sempre ser alcançada de novo',
  'Conservative': 'Conservativa', 'yes: every place is in a P-invariant': 'sim: cada lugar está num invariante P',
  'Places': 'Lugares', 'Transitions': 'Transições', 'Most tokens': 'Máximo de marcas', 'Bits needed': 'Bits necessários', '1 flip-flop': '1 flip-flop',
  'never fires': 'nunca dispara', 'live': 'viva', 'can fire, but not always again': 'pode disparar, mas nem sempre de novo',
  // (a graph explored in part, a net with no transitions, #10795)
  'none in the markings explored (partial graph)': 'nenhum nas marcações exploradas (grafo parcial)', 'no: the net has no transitions': 'não: a rede não tem transições',
  'did not fire in the markings explored': 'não disparou nas marcações exploradas', 'can fire; always again: unknown': 'pode disparar; sempre de novo: desconhecido',
  '1 flip-flop or more': '1 flip-flop ou mais', 'unknown (too many invariants to compute)': 'desconhecido (demasiados invariantes para calcular)',
  'Show': 'Mostrar', 'Simulate from this marking': 'Simular a partir desta marcação',
  'P-invariants (weighted token sums that never change)': 'Invariantes P (somas pesadas de marcas que nunca mudam)',
  'T-invariants (firing counts that bring a marking back)': 'Invariantes T (contagens de disparos que repõem uma marcação)',
  'too many to compute': 'demasiados para calcular', 'Reachability graph': 'Grafo de alcançabilidade',
  'Reachability graph (the first 200 markings)': 'Grafo de alcançabilidade (as primeiras 200 marcações)',
  'after nothing (the initial marking)': 'logo de início (a marcação inicial)', 'analysis: a deadlock': 'análise: um bloqueio',
  // its Check's (#5185)
  'an arc joins a place to a transition or a transition to a place': 'um arco liga um lugar a uma transição ou uma transição a um lugar',
  'an inhibitor arc goes from a place to a transition': 'um arco inibidor vai de um lugar para uma transição',
};
const GAME_ONLY = ' (no jogo das marcas, não pelo passo de relógio)';
export const PETRI_PT_PATTERNS = [
  [/^\((\d+) states?(, the first (\d+): the state space is larger)?\)$/, (m, n, more, max) => `(${n} ${n === '1' ? 'estado' : 'estados'}${more ? `, os primeiros ${max}: o espaço de estados é maior` : ''})`],
  [/^The token game( and the clock step)?, whatever the inputs \(the guards are not taken into account\): (\d+)(\+?) reachable markings?( \(stopped at (\d+): the results are partial\))?\.$/,
    (m, step, n, plus, part, max) => `O jogo das marcas${step ? ' e o passo de relógio' : ''}, sejam quais forem as entradas (as guardas não são tidas em conta): ${n}${plus} ${n === '1' ? 'marcação alcançável' : 'marcações alcançáveis'}${part ? ` (parou em ${max}: os resultados são parciais)` : ''}.`],
  [/^(\d+)-bounded$/, '$1-limitada'], [/^(\d+) bits$/, '$1 bits'], [/^(\d+) or more$/, '$1 ou mais'], [/^(\d+) bits or more$/, '$1 bits ou mais'],
  [/^unknown \(partial graph\): at most (\d+) tokens? in a place in the markings explored$/, (m, n) => `desconhecido (grafo parcial): no máximo ${n} ${n === '1' ? 'marca' : 'marcas'} num lugar nas marcações exploradas`],
  [/^(\d+) \(reached\)$/, '$1 (atingida)'],
  [/^(at least )?(\d+) reachable markings? where no transition can fire$/, (m, least, n) => `${least ? 'pelo menos ' : ''}${n} ${n === '1' ? 'marcação alcançável' : 'marcações alcançáveis'} onde nenhuma transição pode disparar`],
  [/^after ([A-Za-z]\w*(?:(?:, |\+)[A-Za-z]\w*)*)( \(in the token game, not by the clock step\))?$/, (m, a, game) => `depois de ${a}${game ? GAME_ONLY : ''}`],   // (t1+t2: at one clock step, #10818)
  [/^(\d+) places · (\d+) transitions · (\d+) arcs$/, '$1 lugares · $2 transições · $3 arcos'],
  [/^(\d+) tokens?$/, (m, n) => `${n} marca${n === '1' ? '' : 's'}`],   // (the status line's, #2763)
  [/^Place ([A-Za-z]\w*)$/, 'Lugar $1'], [/^Transition ([A-Za-z]\w*)$/, 'Transição $1'], [/^Arc ([A-Za-z]\w*|\?) → ([A-Za-z]\w*|\?)$/, 'Arco $1 → $2'],
  [/^Priority (\d+) of (\d+) \(in a conflict, the first takes the tokens\)$/, 'Prioridade $1 de $2 (num conflito, a primeira tira as marcas)'],
  [/^fire ([A-Za-z]\w*)$/, 'disparo $1'], [/^clock: nothing fires$/, 'relógio: nada dispara'], [/^clock: ([A-Za-z]\w*(?:, [A-Za-z]\w*)*)$/, 'relógio: $1'],
  [/^([A-Za-z]\w*): not enabled \(its guard is false\)$/, '$1: não habilitada (a guarda é falsa)'], [/^([A-Za-z]\w*): not enabled$/, '$1: não habilitada'],
  // (the editor's messages in the console, #5164)
  [/^PNML: (.+): not a PNML file \(\.pnml or \.xml\)$/, 'PNML: $1: não é um ficheiro PNML (.pnml ou .xml)'],
  // its Check's errors and warnings (core/petri.js validatePetri, core/petri-analysis.js checkPetri, #5185)
  [/^'(.*)' is not a valid module name$/, "'$1' não é um nome de módulo válido"],
  [/^'(.*)' is not a valid VHDL module name \(a letter, then letters, digits and single _, not at the end\)$/, "'$1' não é um nome de módulo VHDL válido (uma letra, depois letras, algarismos e _ simples, não no fim)"],   // (a truth table's, #10819)
  [/^(the clock|the reset|input|output|place|transition) '(.*)' is not a valid (VHDL|VERILOG) name$/, (m, w, n, l) => `${WHAT[w][0].toUpperCase()}${WHAT[w].slice(1)} '${n}' não é um nome ${l} válido`],
  // (a name used twice: i18n-wizards.js's, the same message)
  [/^place (\S+): (\d+) initial tokens, more than its capacity (\d+)$/, 'lugar $1: $2 marcas iniciais, mais do que a sua capacidade $3'],
  [/^transition (\S+): guard '(.*?)': ([\s\S]+)$/, (m, n, g, r) => `transição ${n}: guarda '${g}': ${exprReason(r)}`],   // (the parser's error translated, #5196)
  // (its guard's names, an else, arcs doubled, a value too wide, #10793)
  [/^transition (\S+): '(.*)' is not a guard: leave it empty to fire whatever the inputs$/, "transição $1: '$2' não é uma guarda: deixe-a vazia para disparar sejam quais forem as entradas"],
  [/^transition (\S+): '(\w+)' is an output; guards can only test inputs$/, "transição $1: '$2' é uma saída; as guardas só podem testar entradas"],
  [/^transition (\S+): '(\w+)' in the guard '(.*)' is not an input$/, "transição $1: '$2' na guarda '$3' não é uma entrada"],
  [/^transition (\S+) (takes tokens from|puts tokens into) place (\S+) by (\d+) arcs: draw one arc, of weight (\d+)$/,
    (m, x, w, p, n, k) => `transição ${x} ${w === 'takes tokens from' ? 'tira marcas do' : 'põe marcas no'} lugar ${p} por ${n} arcos: desenhe um só arco, de peso ${k}`],
  [/^(\w+): the value (.*) of (\S+) does not fit in (\d+) bit\(s\)$/, '$1: o valor $2 de $3 não cabe em $4 bit(s)'],
  [/^transition (\S+) is not connected$/, 'transição $1 não está ligada'], [/^place (\S+) is not connected$/, 'lugar $1 não está ligado'],
  [/^transition (\S+) takes no token: it fires on every clock edge while its guard is true$/, 'transição $1 não tira marcas: dispara em cada flanco do relógio enquanto a sua guarda for verdadeira'],
  [/^transition (\S+) never fires: it (takes|puts) (\d+) tokens (?:from|into) place (\S+), whose capacity is (\d+)$/,
    (m, x, w, n, p, c) => `transição ${x} nunca dispara: ${w === 'takes' ? `tira ${n} marcas do` : `põe ${n} marcas no`} lugar ${p}, cuja capacidade é ${c}`],
  [/^transition (\S+) never fires: no reachable marking enables it$/, 'transição $1 nunca dispara: nenhuma marcação alcançável a habilita'],
  [/^(\S+): '(.*)' is not an output of the net$/, "$1: '$2' não é uma saída da rede"],
  [/^(\S+): (\S+) = (.*) is not a constant$/, '$1: $2 = $3 não é uma constante'],
  [/^the net can reach a deadlock, no transition able to fire: (?:after (.+?)|at once)( \(in the token game, not by the clock step\))?$/, (m, a, game) => `a rede pode chegar a um bloqueio, sem nenhuma transição capaz de disparar: ${a ? `depois de ${a}` : 'logo de início'}${game ? GAME_ONLY : ''}`],
];
const WHAT = { 'the clock': 'o relógio', 'the reset': 'o reset', input: 'a entrada', output: 'a saída', place: 'o lugar', transition: 'a transição' };
