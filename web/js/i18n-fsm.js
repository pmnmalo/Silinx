// Portuguese strings of the FSM state diagram editor (merged into the dictionary of i18n.js).
import { exprReason } from './i18n-expr.js';
import { t } from './i18n.js';

// why an ASM chart has no state diagram (core/fsm-asm.js asmToFsm): its errors (#10815), each in Portuguese; another reason as it is
const chartReason = (text) => text
  .replace(/^the chart has (\d+) errors?: (.*)$/, (m, n, list) => `o fluxograma tem ${n} ${n === '1' ? 'erro' : 'erros'}: ${list.split('; ').map(t).join('; ')}`)
  .replace(/^a state diagram's inputs and outputs have at most (\d+) bits \((.*)\)$/, 'as entradas e saídas de um diagrama de estados têm no máximo $1 bits ($2)');
export const FSM_PT = {
  // New Source, menus, processes, hierarchy
  'FSM State Diagram Editor…': 'Editor de Diagramas de Estados FSM…',
  'View/Edit State Diagram (FSM)': 'Ver/Editar Diagrama de Estados (FSM)', 'Convert to State Diagram (FSM)…': 'Converter para Diagrama de Estados (FSM)…',
  'Open State Diagram': 'Abrir Diagrama de Estados', 'Convert to ASM chart': 'Converter para fluxograma ASM',
  'Convert to State Diagram': 'Converter para Diagrama de Estados', 'Create Boolean Algebra': 'Criar Álgebra Booleana',
  
  // toolbar
  'State encoding': 'Codificação de estados', 'Binary': 'Binária', 'Gray': 'Gray', 'One-hot': 'One-hot', 'Enumerated': 'Enumerada',
  // (the encoding of the user's, #4908: the machine's Properties, a state's code)
  'User-defined': 'Definida pelo utilizador',
  'The state\'s code: binary digits, as wide as the other states\'': 'O código do estado: dígitos binários, com a largura dos dos outros estados',
  'The state\'s code: one typed makes the encoding User-defined': 'O código do estado: escrever um torna a codificação Definida pelo utilizador',
  'Style of the generated HDL': 'Estilo do HDL gerado', '3 processes': '3 processos', '2 processes': '2 processos', 'HDL language': 'Linguagem HDL',
  'Zoom level': 'Nível de zoom',
  'Delete the selected state or transition (Del)': 'Apagar o estado ou a transição selecionada (Del)',
  'Tables': 'Tabelas', 'State table, transition table and encoded transition table': 'Tabela de estados, tabela de transições e tabela de transições codificada',
  'Layout and conversion': 'Disposição e conversão', 'Step through the diagram: set the inputs, apply clock edges, see the state and the outputs': 'Percorrer o diagrama passo a passo: definir as entradas, aplicar flancos de relógio, ver o estado e as saídas',
  'State': 'Estado', 'Click the drawing to add a state (or double-click it)': 'Clique no desenho para acrescentar um estado (ou faça duplo clique nele)',
  'Arrange': 'Organizar', 'Automatic layout of the states': 'Disposição automática dos estados',
  'Fit': 'Ajustar',
  'Make an ASM chart (.asm.json) of this state machine': 'Fazer um fluxograma ASM (.asm.json) desta máquina de estados',
  'Encoding:': 'Codificação:', 'Coding Style': 'Estilo de Código', 'Encoding': 'Codificação',
  'Close the panel': 'Fechar o painel', 'Machine': 'Máquina', 'Problems': 'Problemas',
  // the bottom panel resized and moved, the ASM chart's and the Petri net's too (dock-panel.js, #3797, on the left #3802)
  'Move the panel to the left of the drawing': 'Mover o painel para a esquerda do desenho', 'Move the panel below the drawing': 'Mover o painel para baixo do desenho',
  'Drag to resize the panel (↑ ↓ with the keyboard)': 'Arraste para redimensionar o painel (↑ ↓ com o teclado)',
  'Drag to resize the panel (← → with the keyboard)': 'Arraste para redimensionar o painel (← → com o teclado)',
  'Drag to resize the values column (← → with the keyboard)': 'Arraste para redimensionar a coluna dos valores (← → com o teclado)',
  'Drag to resize the panel (← → with the keyboard, a double-click: its default width)': 'Arraste para redimensionar o painel (← → com o teclado; um duplo clique: a sua largura inicial)',
  'Drag the title bar to move the panel below or to the left of the drawing': 'Arraste a barra de título para mover o painel para baixo ou para a esquerda do desenho',
  // selection
  'State (Moore outputs inside)': 'Estado (saídas de Moore lá dentro)', 'Initial (reset) state': 'Estado inicial (de reset)',
  'Else (every other case)': 'Senão (todos os outros casos)',
  'The state\'s otherwise (StateCAD\'s @ELSE): taken in every case its other transitions are not; its condition is else': 'O "caso contrário" do estado (o @ELSE do StateCAD): a transição tomada em todos os casos em que as outras não o são; a sua condição é else',
  'Name': 'Nome', 'Outputs (Moore)': 'Saídas (Moore)',
  'The value of each output while in this state (empty: its default value; X or "1X0": don\'t care).': 'O valor de cada saída neste estado (vazio: o seu valor por omissão; X ou "1X0": indiferente).',
  'The machine has no outputs': 'A máquina não tem saídas',
  'Transition': 'Transição', 'From': 'De', 'To': 'Para', 'Condition': 'Condição',
  "Boolean expression over the inputs: x, !x, x && y, x || !y, a == 2'b01, b[0] (also and, or, not, =). Empty: always.":
    "Expressão booleana das entradas: x, !x, x && y, x || !y, a == 2'b01, b[0] (também and, or, not, =). Vazia: sempre.",
  'Outputs (Mealy)': 'Saídas (Mealy)',
  'The value of each output while this transition is taken (empty: the state\'s value; X or "1X0": don\'t care; a value makes the machine a Mealy machine).': 'O valor de cada saída enquanto esta transição é tomada (vazio: o valor do estado; X ou "1X0": indiferente; um valor faz da máquina uma máquina de Mealy).',
  'e.g. x && !y   (empty = always)': 'p.ex. x && !y   (vazia = sempre)',
  '▲ Earlier': '▲ Antes', 'Try this condition before the previous one': 'Testar esta condição antes da anterior', '▼ Later': '▼ Depois',
  'Try this condition after the next one': 'Testar esta condição depois da seguinte', 'Straighten': 'Endireitar', 'Default shape of the arrow': 'Forma original da seta',
  // machine
  'Module name': 'Nome do módulo', 'Width': 'Largura', 'Default': 'Omissão', 'Remove': 'Remover', 'Inputs': 'Entradas', 'Outputs': 'Saídas',
  '+ Input': '+ Entrada', 'Add an input': 'Acrescentar uma entrada', '+ Output': '+ Saída', 'Add an output': 'Acrescentar uma saída',
  'Clock': 'Relógio', 'Reset signal': 'Sinal de reset', 'Reset level': 'Nível do reset', 'active high': 'ativo a alto', 'active low': 'ativo a baixo',
  'Synchronous reset': 'Reset síncrono', 'Description': 'Descrição', 'What the machine does': 'O que a máquina faz', 'What the machine does (written in the HDL header)': 'O que a máquina faz (escrito no cabeçalho do HDL)',
  // tables, code
  'Copy': 'Copiar','Export CSV': 'Exportar CSV',
  'Download this table as a CSV file (opens in a spreadsheet)': 'Descarregar esta tabela num ficheiro CSV (abre numa folha de cálculo)',
  'Transition table': 'Tabela de transições', 'State table': 'Tabela de estados', 'Encoded transition table': 'Tabela de transições codificada',
  'Present state': 'Estado presente', 'Code': 'Código', 'Input condition': 'Condição das entradas', 'Next state': 'Estado seguinte', 'Next code': 'Código seguinte',
  'otherwise (stays)': 'caso contrário (fica)', 'unused code': 'código não usado',
  // the transition table edited in place (#4974)
  'empty = always': 'vazia = sempre', 'e.g. z=1': 'p.ex. z=1', 'e.g. 101': 'p.ex. 101', '+ State': '+ Estado',
  'Add a row after this one: a transition from this state (to itself, always; set its condition and next state)': 'Acrescentar uma linha a seguir a esta: uma transição deste estado (para ele mesmo, sempre; defina a sua condição e o estado seguinte)',
  'Remove this row (its transition)': 'Remover esta linha (a sua transição)',
  'Click to edit the condition (as typed)': 'Clique para editar a condição (como foi escrita)',
  'Add a state (S0, S1…), placed beside the others; rename it in its first row': 'Acrescentar um estado (S0, S1…), posto ao lado dos outros; mude-lhe o nome na sua primeira linha',
  'Create Boolean Algebra sources (.bool.json) of the next-state bits and of the outputs, to simplify them with Karnaugh maps': 'Criar fontes de Álgebra Booleana (.bool.json) dos bits do estado seguinte e das saídas, para as simplificar com mapas de Karnaugh',
  'The encoded table is made for the binary, gray and user-defined encodings (choose one of them)': 'A tabela codificada é feita para as codificações binária, Gray e definida pelo utilizador (escolha uma delas)',
  'Correct the errors of the diagram first': 'Corrija primeiro os erros do diagrama',
  // simulation
  'Simulation': 'Simulação', 'Correct the errors of the diagram to simulate it.': 'Corrija os erros do diagrama para o simular.',
  'Click to toggle the input': 'Clique para trocar a entrada',
  // (Try it's inputs' controls, every editor's: sim-panel.js, #8214)
  'Press and hold to press the button': 'Carregue e mantenha para carregar no botão', 'Click for one clock cycle': 'Clique para um ciclo de relógio',
  'Click: driven 0, driven 1, released (Z) in turn': 'Clique: forçado a 0, forçado a 1, libertado (Z), à vez',
  '■ Stop': '■ Parar', '▶ Run': '▶ Correr', 'Apply a clock edge every second': 'Aplicar um flanco de relógio a cada segundo',
  '⟲ Reset': '⟲ Reiniciar', 'Back to the initial state': 'Voltar ao estado inicial', 'Clock ↑': 'Relógio ↑',
  // the ASM chart's Simulate panel (#2880, asm-sim.js; its other labels the state diagram's)
  'Step through the chart: set the inputs, apply clock edges, see the state, the path taken and the outputs': 'Percorrer o fluxograma passo a passo: definir as entradas, aplicar flancos de relógio, ver o estado, o caminho seguido e as saídas',
  'Apply clock edges at the chosen rate': 'Aplicar flancos de relógio ao ritmo escolhido', 'Clock edges per second of Run': 'Flancos de relógio por segundo de Correr',
  '↶ Back': '↶ Recuar', 'Undo the last clock edge': 'Desfazer o último flanco de relógio',
  'Apply one rising clock edge: the machine follows the path shown in color': 'Aplicar um flanco ascendente de relógio: a máquina segue o caminho mostrado a cores',
  // (an ASM chart's actions, a don't care too: #4895)
  'Syntax: out = 1, out = 4\'b1010, out = X or "1X0" (a don\'t care), cnt = cnt + 1 (registered), or just "out" for out = 1':
    'Sintaxe: out = 1, out = 4\'b1010, out = X ou "1X0" (indiferente), cnt = cnt + 1 (registada), ou apenas "out" para out = 1',
  'Registered output: its present value': 'Saída registada: o seu valor presente', 'Its default value': 'O seu valor por omissão',
  'Assigned by an every-cycle block': 'Atribuída por um bloco de cada ciclo', 'Mealy output (a conditional output box)': 'Saída de Mealy (uma caixa de saída condicional)',
  'Its value now → its value after the next clock edge': 'O seu valor agora → o seu valor depois do próximo flanco de relógio',
  'The chart cannot be simulated: correct its errors first': 'O fluxograma não pode ser simulado: corrija primeiro os seus erros',
  'Apply one rising clock edge: the machine takes the transition shown in color': 'Aplicar um flanco ascendente do relógio: a máquina toma a transição mostrada a cor',
  'Cycle': 'Ciclo',
  // a state's or a transition's look (#3883, fsm-look.js)
  'Look': 'Aspeto', 'Fill colour': 'Cor de preenchimento', 'Border colour': 'Cor do contorno', 'Border width': 'Largura do contorno',
  'Text colour': 'Cor do texto', 'Line colour': 'Cor da linha', 'Line width': 'Largura da linha', 'Line style': 'Estilo da linha',
  'Text style': 'Estilo do texto', 'Font': 'Tipo de letra', 'Default (name bold)': 'Predefinido (nome a negrito)', 'Regular': 'Normal',
  'Bold': 'Negrito', 'Italic': 'Itálico', 'Bold italic': 'Negrito itálico', 'Sans-serif': 'Sem serifa', 'Serif': 'Com serifa',
  'Monospace': 'Monoespaçado', 'Solid': 'Contínua', 'Dashed': 'Tracejada', 'Dotted': 'Pontilhada', 'Default look': 'Aspeto predefinido',
  'Back to the colour of the theme': 'Voltar à cor do tema', 'Draw it with the default look, in the colours of the theme': 'Desenhá-lo com o aspeto predefinido, nas cores do tema',
  // (an edit refused, in the console: its reason then this, #5164)
  '(not applied)': '(não aplicado)',
};

// Plain-language messages of the validation (core/fsm.js) and other texts with names in them
const WHAT = { 'The module name': 'O nome do módulo', 'The clock': 'O relógio', 'The reset': 'O reset', Input: 'A entrada', Output: 'A saída', State: 'O estado' };
// (what has a name already, #10796: core/fsm.js validateFsm)
const TAKEN = { 'the name of the module': 'o nome do módulo', 'the clock': 'o relógio', 'the reset': 'o reset', 'an input': 'uma entrada', 'an output': 'uma saída', 'a name of the generated HDL': 'um nome do HDL gerado' };
const WHAT_RE = '(The module name|The clock|The reset|Input|Output|State)';
const where = (w) => w.replace(/^State /, 'Estado ').replace(/^Transition /, 'Transição ');
const langs = (l) => l.replace(' and ', ' e ');
// (a look's values, #3883: core/fsm-style.js; with the state or the transition first, Check's, or alone, Properties')
const LOOK = { 'the fill colour': 'a cor de preenchimento', 'the border colour': 'a cor do contorno', 'the border width': 'a largura do contorno',
  'the text colour': 'a cor do texto', 'the text size': 'o tamanho do texto', 'the text style': 'o estilo do texto', 'the font': 'o tipo de letra',
  'the line colour': 'a cor da linha', 'the line width': 'a largura da linha', 'the line style': 'o estilo da linha' };
const LOOK_RE = `(?:(State .+|Transition .+ → .+): )?(${Object.keys(LOOK).join('|')}) (.+?)`;
const at = (w) => (w ? `${where(w)}: ` : '');

export const FSM_PT_PATTERNS = [
  [new RegExp(`^${LOOK_RE} is not a colour: #rrggbb \\(e\\.g\\. (#\\w+)\\)$`), (m, w, n, v, e) => `${at(w)}${LOOK[n]} ${v} não é uma cor: #rrggbb (p.ex. ${e})`],
  [new RegExp(`^${LOOK_RE} must be a whole number from (\\S+) to (\\S+)$`), (m, w, n, v, a, b) => `${at(w)}${LOOK[n]} ${v} tem de ser um número inteiro de ${a} a ${b}`],
  [new RegExp(`^${LOOK_RE} must be a number from (\\S+) to (\\S+)$`), (m, w, n, v, a, b) => `${at(w)}${LOOK[n]} ${v} tem de ser um número de ${a} a ${b}`],
  [new RegExp(`^${LOOK_RE} must be one of (.+)$`), (m, w, n, v, l) => `${at(w)}${LOOK[n]} ${v} tem de ser um de ${l}`],
  [/^(?:(State .+|Transition .+ → .+): )?'(.*)' is not a property of a (state|transition)'s look \((.*)\)$/, (m, w, k, o, l) => `${at(w)}'${k}' não é uma propriedade do aspeto de ${o === 'state' ? 'um estado' : 'uma transição'} (${l})`],
  [/^(?:(State .+|Transition .+ → .+): )?its look must be an object \{ (.*) \}$/, (m, w, l) => `${at(w)}o seu aspeto tem de ser um objeto { ${l} }`],
  [new RegExp(`^${WHAT_RE} has no name$`), (m, w) => `${WHAT[w]} não tem nome`],
  [new RegExp(`^${WHAT_RE} '(.*)' is not a valid name: use a letter, then letters, digits and single _ \\(not at the end\\)$`), (m, w, n) => `${WHAT[w]} '${n}' não é um nome válido: use uma letra, seguida de letras, dígitos e _ simples (não no fim)`],
  [new RegExp(`^${WHAT_RE} '(.*)' is a reserved word in (.+)$`), (m, w, n, l) => `${WHAT[w]} '${n}' é uma palavra reservada em ${langs(l)}`],
  // (the transition table's and edit_fsm's refusals, #4974)
  [/^(?:(State .+): )?The name '(.*)' is used twice \(letter case does not count\)$/, (m, w, n) => `${w ? `${where(w)}: ` : ''}O nome '${n}' é usado duas vezes (maiúsculas e minúsculas não contam)`],
  [/^(State .+): a name is needed$/, (m, w) => `${where(w)}: é preciso um nome`],
  [/^(State .+): the codes follow the encoding (\S+); choose User-defined to give them$/, (m, w, e) => `${where(w)}: os códigos seguem a codificação ${e}; escolha Definida pelo utilizador para os dar`],
  [/^The name '(.*)' is used twice: it is also (.+) \(letter case does not count\)$/, (m, n, w) => `O nome '${n}' é usado duas vezes: é também ${TAKEN[w] ?? w.replace(/^the constant of state (.+) in the generated HDL$/, 'a constante do estado $1 no HDL gerado')} (maiúsculas e minúsculas não contam)`],
  [/^(Input|Output) '(.*)': the width must be a whole number from 1 to (\d+)$/, (m, w, n, k) => `${WHAT[w]} '${n}': a largura tem de ser um número inteiro de 1 a ${k}`],
  [/^Output '(.*)': the default value '(.*)' must be a constant \(e\.g\. 0, 1, 4'b1010, 5\)$/, "Saída '$1': o valor por omissão '$2' tem de ser uma constante (p.ex. 0, 1, 4'b1010, 5)"],
  [/^Output '(.*)': the default value (.*) does not fit in (\d+) bit\(s\)$/, "Saída '$1': o valor por omissão $2 não cabe em $3 bit(s)"],
  [/^The diagram has no states: double-click the drawing to add one$/, 'O diagrama não tem estados: faça duplo clique no desenho para acrescentar um'],
  [/^Two states are named '(.*)' \(letter case does not count\)$/, "Há dois estados chamados '$1' (maiúsculas e minúsculas não contam)"],
  [/^State (.+) has (\d+) otherwise transitions \(else, @else, default, others, otherwise, true, 1 or no condition\), to (.+); a state has one at most$/, 'O estado $1 tem $2 transições "caso contrário" (else, @else, default, others, otherwise, true, 1 ou sem condição), para $3; um estado tem uma, no máximo'],
  [/^The initial \(reset\) state is not set$/, 'O estado inicial (de reset) não está definido'],
  [/^(State .+|Transition .+ → .+): '(.*)' is not an output$/, (m, w, o) => `${where(w)}: '${o}' não é uma saída`],
  [/^(State .+|Transition .+ → .+): the value '(.*)' of (\S+) must be a constant \(e\.g\. 0, 1, 4'b1010, 5\)$/, (m, w, v, o) => `${where(w)}: o valor '${v}' de ${o} tem de ser uma constante (p.ex. 0, 1, 4'b1010, 5)`],
  [/^(State .+|Transition .+ → .+): the value (.*) of (\S+) does not fit in (\d+) bit\(s\)$/, (m, w, v, o, k) => `${where(w)}: o valor ${v} de ${o} não cabe em ${k} bit(s)`],
  // (Convert to ASM chart, #10798: core/fsm-asm.js fsmToAsmWarnings)
  [/^(?:(\S+\.asm\.json): )?the user-defined state codes are not kept, an ASM chart having none of its own; the chart encodes the states in binary$/, (m, f) => `${f ? `${f}: ` : ''}os códigos de estado definidos pelo utilizador não são mantidos: um fluxograma ASM não tem códigos próprios; o fluxograma codifica os estados em binário`],
  // (the codes of the user's, core/fsm-codes.js, #4908)
  [/^State (.+) has no code: in the encoding of the user's each state has its own$/, 'O estado $1 não tem código: na codificação definida pelo utilizador cada estado tem o seu'],
  [/^State (.+): its code '(.*)' must be binary digits \(0 and 1\)$/, "Estado $1: o seu código '$2' tem de ser dígitos binários (0 e 1)"],
  [/^State (.+): its code has (\d+) bits; a code has (\d+) at most$/, 'Estado $1: o seu código tem $2 bits; um código tem $3 no máximo'],
  [/^States (.+) \(([01]+)\) and (.+) \(([01]+)\) have the same code once zero-extended to (\d+) bits: ([01]+)$/, 'Os estados $1 ($2) e $3 ($4) têm o mesmo código, completado com zeros à esquerda até $5 bits: $6'],
  [/^States (.+) and (.+) have the same code ([01]+)$/, 'Os estados $1 e $2 têm o mesmo código $3'],
  // (the Outputs fields' own errors, core/fsm.js parseOutputs, #3288)
  [/^'(.*)' is not an output$/, "'$1' não é uma saída"],
  [/^the value (.*) of (\S+) does not fit in (\d+) bit\(s\)$/, 'o valor $1 de $2 não cabe em $3 bit(s)'],
  [/^the value '(.*)' of (\S+) must be a constant \(e\.g\. 0, 1, 4'b1010, 5\)$/, "o valor '$1' de $2 tem de ser uma constante (p.ex. 0, 1, 4'b1010, 5)"],
  [/^'(.*)' is not an output assignment \(write output=value, e\.g\. z=1\)$/, "'$1' não é uma atribuição de saída (escreva saída=valor, p.ex. z=1)"],
  [/^A transition starts or ends at a state that does not exist$/, 'Uma transição começa ou acaba num estado que não existe'],
  [/^Transition (.+) → (.+): the condition '(.*)' is not valid \((.*)\)$/, (m, a, b, c, r) => `Transição ${a} → ${b}: a condição '${c}' não é válida (${exprReason(r)})`],   // (#5196)
  [/^Transition (.+?) → (.+?): (.+ is read as .+: write the parentheses)$/, (m, a, b, r) => `Transição ${a} → ${b}: ${exprReason(r)}`],
  [/^the condition '(.*)' is not valid \((.*)\)$/, (m, c, r) => `a condição '${c}' não é válida (${exprReason(r)})`],
  [/^Transition (.+) → (.+): '(.*)' is an output; conditions can only test inputs$/, "Transição $1 → $2: '$3' é uma saída; as condições só podem testar entradas"],
  [/^Transition (.+) → (.+): '(.*)' in the condition '(.*)' is not an input$/, "Transição $1 → $2: '$3' na condição '$4' não é uma entrada"],
  [/^Transition (.+) → (.+) is never taken: its condition '(.*)' is never true$/, "Transição $1 → $2 nunca é tomada: a sua condição '$3' nunca é verdadeira"],
  [/^Transition (.+) → (.+) is never taken: the transitions listed before it are always taken first$/, 'Transição $1 → $2 nunca é tomada: as transições listadas antes dela são sempre tomadas primeiro'],
  [/^State (.+) cannot be reached from the initial state (.+)$/, 'O estado $1 não pode ser alcançado a partir do estado inicial $2'],
  [/^State (.+) has no exit: once there, the machine stays in it until a reset$/, 'O estado $1 não tem saída: quando lá chega, a máquina fica nele até um reset'],
  [/^State (.+): the transitions to (.+) \('(.*)'\) and to (.+) \('(.*)'\) are both true when (.*); the one listed first \(to (.+)\) is taken$/, "Estado $1: as transições para $2 ('$3') e para $4 ('$5') são ambas verdadeiras quando $6; é tomada a listada primeiro (para $7)"],
  [/^State (.+): no transition is true when (.*?)(?: \(and (\d+) other combination\(s\)\))?; the machine stays in (.+)$/, (m, s, v, k, s2) => `Estado ${s}: nenhuma transição é verdadeira quando ${v}${k ? ` (e mais ${k} combinação(ões))` : ''}; a máquina fica em ${s2}`],
  [/^State (.+): the conditions use (\d+) input bits; they were checked on (\d+) random combinations, not on all of them$/, 'Estado $1: as condições usam $2 bits de entrada; foram verificadas em $3 combinações aleatórias, não em todas'],
  [/^Output '(.*)' is never set: it always keeps its default value (.*)$/, "A saída '$1' nunca é alterada: fica sempre com o valor por omissão $2"],
  [/^Transition (.+) → (.+): (.*)$/, 'Transição $1 → $2: $3'],
  // editor
  [/^(\d+) state\(s\), (\d+) transition\(s\)$/, '$1 estado(s), $2 transição(ões)'],
  // the status line's encoding, the FSM's and the ASM chart's (#2763)
  [/^Encoding: (Binary|Gray|One-hot|Enumerated|Enum \/ auto)$/, (m, e) => `Codificação: ${{ Binary: 'Binária', Enumerated: 'Enumerada', 'Enum / auto': 'Enum / automática' }[e] || e}`],
  [/^The diagram has (\d+) error\(s\): see Problems$/, 'O diagrama tem $1 erro(s): ver Problemas'],
  [/^\((\d+) error\(s\), (\d+) warning\(s\)\)$/, '($1 erro(s), $2 aviso(s))'],
  [/^Code: (\S+) \((\w+)\)$/, 'Código: $1 ($2)'],
  [/^Transitions out of (.+) \(the first true condition is taken\)$/, 'Transições a partir de $1 (é tomada a primeira condição verdadeira)'],
  [/^Priority (\d+) of (\d+) in (.+)$/, 'Prioridade $1 de $2 em $3'],
  [/^Next state, for the inputs (.*)$/, 'Estado seguinte, para as entradas $1'],
  [/^Outputs (.+)$/, 'Saídas $1'],
  [/^(.+): present state \(flip-flop outputs\), (.+): next state \(D flip-flop inputs\)\. Unused codes: X \(don't care\)\.$/, '$1: estado presente (saídas dos flip-flops), $2: estado seguinte (entradas D dos flip-flops). Códigos não usados: X (indiferente).'],
  [/^Too many bits for a table: (\d+) state bit\(s\) \+ (\d+) input bit\(s\) \(at most (\d+)\)$/, 'Demasiados bits para uma tabela: $1 bit(s) de estado + $2 bit(s) de entrada (no máximo $3)'],
  [/^A truth table has at most (\d+) inputs; this machine needs (\d+) \((\d+) state bit\(s\) \+ (\d+) input bit\(s\)\)$/, 'Uma tabela de verdade tem no máximo $1 entradas; esta máquina precisa de $2 ($3 bit(s) de estado + $4 bit(s) de entrada)'],
  [/^next clock edge → (.+) \(reset by (.+)\)$/, 'próximo flanco de relógio → $1 (reset por $2)'],
  [/^next clock edge → (.+)$/, 'próximo flanco de relógio → $1'],
  [/^held in the reset state by (.+)$/, 'mantida no estado de reset por $1'],
  [/^Moore output \(state (.+)\)$/, 'Saída de Moore (estado $1)'],
  [/^(\d+) bits: hex 0x1F, binary 0b101 or decimal; ↑ \/ ↓ add \/ subtract 1$/, '$1 bits: hex 0x1F, binário 0b101 ou decimal; ↑ / ↓ somam / subtraem 1'],
  [/^The reset \(active-(high|low), (synchronous|asynchronous)\): click to toggle it$/, (m, a, s) => `O reset (ativo a ${a === 'high' ? '1' : '0'}, ${s === 'synchronous' ? 'síncrono' : 'assíncrono'}): clique para o trocar`],
  [/^no transition is true: stays in (.+)$/, 'nenhuma transição é verdadeira: fica em $1'],
  [/^— the diagram cannot show it: ([\s\S]*)$/, '— o diagrama não o consegue representar: $1'],
  [/^— the state diagram has errors: ([\s\S]*)$/, '— o diagrama de estados tem erros: $1'],
  // (an ASM chart's decision without its exits, core/asm-graph.js: what refuses its state diagram, #10815)
  [/^Decision '(.*)' has no (1 \(true\)|0 \(false\)) branch$/, (m, c, b) => `A decisão '${c}' não tem ramo ${b[0]} (${b[0] === '1' ? 'verdadeiro' : 'falso'})`],
  [/^Decision '(.*)' has no exits \(needs a 1 and a 0 branch\)$/, "A decisão '$1' não tem saídas (precisa de um ramo 1 e de um ramo 0)"],
  [/^'(.*)' cannot be shown as a state diagram: (.*)$/, (m, a, r) => `'${a}' não pode ser representado como diagrama de estados: ${chartReason(r)}`],
  [/^(\S+) cannot be shown as a state diagram: (.*)$/, (m, a, r) => `${a} não pode ser representado como diagrama de estados: ${chartReason(r)}`],
];
