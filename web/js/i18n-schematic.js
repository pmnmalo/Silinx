// Portuguese texts of the schematic editor (web/js/sch-editor.js) and of its read-only views, the RTL
// and Technology Schematics (#130): the symbol palette and its tooltips (the descriptions of
// core/schdoc.js SYMBOLS), the properties panel, the status bar; merged into web/js/i18n.js.
import { t } from './i18n.js';

export const SCH_PT = {
  // a state diagram's schematic, its badge's tip (#4910)
  'Its gate-level implementation: the state flip-flops and the logic in gates': 'A sua implementação em portas lógicas: os flip-flops do estado e a lógica em portas',
  // Rename… of the right-click menu (#1546)
  'Rename Instance': 'Mudar o Nome da Instância', 'Rename I/O Marker': 'Mudar o Nome do Marcador de E/S', 'Rename Net Name': 'Mudar o Nome da Rede',
  'Type a name.': 'Escreva um nome.', 'Duplicate': 'Duplicar',
  // an instance's Width, its copies (#3950)
  'copies of the module: its pins on buses N times as wide': 'cópias do módulo: os seus pinos em barramentos N vezes mais largos',
  // an arrayed instance's Shared pins (#3966)
  'Shared pins': 'Pinos partilhados', 'ticked: one pin for every copy, its net as wide as the pin': 'marcado: um só pino para todas as cópias, a sua rede da largura do pino',
  // a module's symbol out of date (#1183)
  'Update Symbol': 'Atualizar Símbolo',
  // palette
  'Sheet width': 'Largura da folha', 'Sheet height': 'Altura da folha',
  'Symbols': 'Símbolos', 'Categories': 'Categorias', '<--All Symbols-->': '<--Todos os Símbolos-->',
  'No other modules in the project': 'Nenhum outro módulo no projeto',
  // a symbol's or a part's tip (web/js/symbol-tip.js, #4524): what a gate does (core/symbol-standard.js gateFunction)
  'AND: 1 when all of its inputs are 1': 'AND: 1 quando todas as suas entradas são 1',
  'NAND: AND with an inverted output, 0 when all of its inputs are 1': 'NAND: AND com a saída invertida, 0 quando todas as suas entradas são 1',
  'OR: 1 when any of its inputs is 1': 'OR: 1 quando alguma das suas entradas é 1',
  'NOR: OR with an inverted output, 1 when all of its inputs are 0': 'NOR: OR com a saída invertida, 1 quando todas as suas entradas são 0',
  'XOR: 1 when an odd number of its inputs are 1': 'XOR: 1 quando um número ímpar das suas entradas é 1',
  'XNOR: XOR with an inverted output, 1 when an even number of its inputs are 1': 'XNOR: XOR com a saída invertida, 1 quando um número par das suas entradas é 1',
  'Inverter (NOT): its input inverted': 'Inversor (NOT): a sua entrada invertida', 'Buffer: its input unchanged': 'Buffer: a sua entrada inalterada',
  // the descriptions of the symbols (palette tooltips); gates in SCH_PT_PATTERNS
  'Inverter': 'Inversor',
  '2:1 multiplexer (O = S0 ? D1 : D0)': 'Multiplexador 2:1 (O = S0 ? D1 : D0)',
  'Adder S = A + B (+ CI), optional carry out': 'Somador S = A + B (+ CI), transporte de saída opcional',
  'Comparator O = A <op> B': 'Comparador O = A <op> B',
  'Comparator O = A <op> B, or several comparisons at once (EQ, NE, LT, LE, GT, GE)': 'Comparador O = A <op> B, ou várias comparações ao mesmo tempo (EQ, NE, LT, LE, GT, GE)',
  // a COMP's comparisons, a tick box each (#1555)
  'Comparisons': 'Comparações', 'At least one comparison stays ticked': 'Pelo menos uma comparação fica marcada',
  'Remove connected outputs': 'Remover saídas ligadas', 'Remove the outputs and their wires': 'Remover as saídas e os seus fios',
  'Constant value (decimal, 0x.. hex or 0b.. binary)': 'Valor constante (decimal, 0x.. hexadecimal ou 0b.. binário)',
  'Logic 1 (all bits)': '1 lógico (todos os bits)', 'Logic 0 (all bits)': '0 lógico (todos os bits)',
  'N-bit register': 'Registo de N bits', 'N-bit binary counter': 'Contador binário de N bits',
  'Select bits I(msb downto lsb) of a bus': 'Seleciona os bits I(msb downto lsb) de um barramento',
  'Concatenate inputs (I0 is the most significant part)': 'Concatena as entradas (I0 é a parte mais significativa)',
  'Instance of a project module/entity': 'Instância de um módulo/entidade do projeto',
  'Box with explicit pins carrying HDL statements emitted verbatim': 'Caixa com pinos explícitos e instruções HDL copiadas tal e qual',
  // parameters of the symbols (as in the Symbol Info datasheets, core/symdocs.js) and their options
  'for a Width of 2 or more': 'para uma Largura de 2 ou mais',   // (Pins per bit at Width 1, #2076)
  'Pins per bit (I0_0.., O0..)': 'Um pino por bit (I0_0.., O0..)',   // (a gate a bit, #2079)
  'Pins per bit (D0_0.., O0..)': 'Um pino por bit (D0_0.., O0..)', 'Pins per bit (D0.., O0_0..)': 'Um pino por bit (D0.., O0_0..)',   // (a MUX / DEMUX a bit, #2081)
  'Pins per bit (A0.., B0.., S0..)': 'Um pino por bit (A0.., B0.., S0..)', 'Pins per bit (A0.., B0..)': 'Um pino por bit (A0.., B0..)', 'Pins per bit (Q0..)': 'Um pino por bit (Q0..)', 'Pins per bit (A0.., B0.., D0..)': 'Um pino por bit (A0.., B0.., D0..)', 'Borrow in (BI)': 'Empréstimo de entrada (BI)', 'Borrow out (BO)': 'Empréstimo de saída (BO)',
  'Subtractor D = A - B (- BI), optional borrow out': 'Subtrator D = A - B (- BI), empréstimo de saída opcional',
  'Carry in': 'Transporte de entrada (carry in)', 'Carry out': 'Transporte de saída (carry out)', 'Operation': 'Operação', 'Signed': 'Com sinal',
  'Clock enable': 'Habilitação do relógio', 'Reset/INIT value': 'Valor de reset/INIT', 'MSB index': 'Índice do MSB', 'LSB index': 'Índice do LSB',
  'Input widths (MSB first)': 'Larguras das entradas (MSB primeiro)',
  'none': 'nenhum', 'async': 'assíncrono', 'sync': 'síncrono', 'up': 'crescente', 'down': 'decrescente',
  // properties panel
  'Properties': 'Propriedades', 'Parameters': 'Parâmetros', 'empty = module default': 'vazio = valor por omissão do módulo',
  'Names': 'Nomes', 'Clock enable (CE)': 'Habilitação do relógio (CE)', 'Asynchronous clear (CLR)': 'Limpeza assíncrona (CLR)', 'Asynchronous preset (PRE)': 'Preset assíncrono (PRE)', 'Synchronous reset (R)': 'Reset síncrono (R)', 'Synchronous set (S)': 'Set síncrono (S)', 'not with the other inputs chosen (no such Xilinx flip-flop)': 'não com as outras entradas escolhidas (não há esse flip-flop Xilinx)', 'Show the name of every instance and every net (the automatic ones too)': 'Mostrar o nome de todas as instâncias e de todas as redes (também os automáticos)',
  // a net name another net has (#689)
  'Hop-overs': 'Saltos', 'Draw a small arc where two wires cross without connecting': 'Desenhar um pequeno arco onde dois fios se cruzam sem se ligarem',
  // (#4101: Wire crossings, a choice)
  'Wire crossings': 'Cruzamentos de fios', 'Plain crossings': 'Cruzamentos simples', 'How two wires that cross without connecting are drawn': 'Como se desenham dois fios que se cruzam sem se ligarem',
  'Draw two wires that cross without connecting straight across each other (a connection has its dot)': 'Desenhar dois fios que se cruzam sem se ligarem a direito, um sobre o outro (uma ligação tem o seu ponto)',
  'Wires and layout': 'Fios e disposição',
  'Select whole branch': 'Selecionar todo o ramo',
  'A click on a wire selects the whole network of wires of its signal; not ticked, only the straight segment clicked': 'Um clique num fio seleciona toda a rede de fios do seu sinal; sem visto, apenas o segmento reto clicado',
  // Rearrange Wires / Rearrange Schematic (#1481's Beautify, #1506, #1730)
  'Rearrange Wires': 'Reorganizar fios', 'Rearrange Schematic': 'Reorganizar esquemático',
  'Rearrange Wires: draw the wires again with few bends and crossings, the symbols, I/O markers and net names where they are; with a selection, only its wires. The connections stay the same':
    'Reorganizar fios: desenhar de novo os fios com poucas dobras e cruzamentos, os símbolos, marcadores de E/S e nomes de rede onde estão; com uma seleção, só os seus fios. As ligações ficam iguais',
  'Rearrange Schematic: lay the whole schematic out again, easier to read (the inputs on the left, the outputs on the right, the symbols moved in the order of the signals, the wires with few bends and crossings). The connections stay the same':
    'Reorganizar esquemático: dispor de novo todo o esquemático, mais fácil de ler (as entradas à esquerda, as saídas à direita, os símbolos deslocados pela ordem dos sinais, os fios com poucas dobras e cruzamentos). As ligações ficam iguais',
  'Rearrange Schematic: the schematic laid out again': 'Reorganizar esquemático: esquemático disposto de novo',
  'Rearrange Schematic: the schematic is already laid out this way': 'Reorganizar esquemático: o esquemático já está disposto assim',
  'Rearrange Wires: no wire in the selection': 'Reorganizar fios: nenhum fio na seleção',
  'Rearrange Wires: the wires are already as clear as they can be': 'Reorganizar fios: os fios já estão tão claros quanto possível',
  'Rearrange Schematic: the symbols kept where they were; the wires are already as clear as they can be': 'Reorganizar esquemático: os símbolos ficaram onde estavam; os fios já estão tão claros quanto possível',
  // the wires' style (#4081, core/wire-style.js): the ⋮ menu's Wires
  'Wires': 'Fios', 'Direct': 'Direto', 'Orthogonal': 'Ortogonal', 'Curved': 'Curvo',
  'How the wires are drawn: straight from end to end, the technical drawing\'s horizontal and vertical lines, or smooth curves of any shape (the connections and the nets the same)':
    'Como os fios são desenhados: a direito de ponta a ponta, as linhas horizontais e verticais do desenho técnico, ou curvas suaves de qualquer forma (as ligações e as redes as mesmas)',
  'How the wires are drawn: straight from end to end, the technical drawing\'s horizontal and vertical lines, or smooth curves of any shape (the connections, the nets and the HDL the same)':
    'Como os fios são desenhados: a direito de ponta a ponta, as linhas horizontais e verticais do desenho técnico, ou curvas suaves de qualquer forma (as ligações, as redes e o HDL os mesmos)',
  'Direct wires: click a wire, then drag the wire or its handles to bend it (double-click a handle to remove it). Drag a symbol to move it, its wires following.':
    'Fios diretos: clique num fio e arraste o fio ou as suas pegas para o dobrar (duplo clique numa pega remove-a). Arraste um símbolo para o mover, os seus fios acompanham-no.',
  'Add Wire (direct): click to start, click to add points the wire passes through, click on a pin/wire or double-click to finish; or draw a stroke from a pin/wire to another.':
    'Adicionar Fio (direto): clique para começar, clique para juntar pontos por onde o fio passa, clique num pino/fio ou faça duplo clique para terminar; ou desenhe um traço de um pino/fio a outro.',
  // curved wires (#1144): their hints
  'not with the other inputs chosen': 'não com as outras entradas escolhidas',
  'Curved wires: click a wire, then drag the wire or its handles to reshape it (double-click a handle to remove it). Drag a symbol to move it, its wires following.':
    'Fios curvos: clique num fio e arraste o fio ou as suas pegas para lhe mudar a forma (duplo clique numa pega remove-a). Arraste um símbolo para o mover, os seus fios acompanham-no.',
  'Add Wire (curved): click to start, click to add points the curve passes through, click on a pin/wire or double-click to finish; or draw a stroke of any shape from a pin/wire to another.':
    'Adicionar Fio (curvo): clique para começar, clique para juntar pontos por onde a curva passa, clique num pino/fio ou faça duplo clique para terminar; ou desenhe um traço de qualquer forma de um pino/fio até outro.',
  'Reset curve': 'Repor curva', 'Drop this wire\'s own curve: drawn again from its rectilinear path': 'Descartar a curva própria deste fio: desenhado de novo a partir do seu percurso retilíneo',
  'Net name already used': 'Nome de rede já usado', 'Connect by name': 'Ligar pelo nome',
  'Connect this net to it by name? They become one net, without a wire drawn between them.': 'Ligar esta rede a ela pelo nome? Passam a ser uma só rede, sem um fio desenhado entre elas.',
  // an I/O marker given the name of a net (#2170)
  'Join this I/O marker to it? The marker takes the width of the net.': 'Juntar este marcador de E/S a ela? O marcador fica com a largura da rede.',
  // (the editor's messages, #8600)
  'Connections changed by this move (a pin now touches another net, or a wire could not be routed). Undo with Ctrl+Z if not intended.':
    'Ligações alteradas por este movimento (um pino toca agora noutra rede, ou um fio não pôde ser traçado). Anule com Ctrl+Z se não era a intenção.',
  'Click on a wire to attach the net name': 'Clique num fio para lhe juntar o nome da rede',
  'There is already an I/O marker here': 'Já há um marcador de E/S aqui',
  'Join': 'Juntar', 'Choose another name': 'Escolher outro nome',
  'Rotate': 'Rodar', 'Mirror': 'Espelhar', 'Wire': 'Fio', 'I/O Marker': 'Marcador de E/S', 'Net Name': 'Nome de Rede',
  'Bidirectional': 'Bidirecional',
  // several objects selected: a property whose value differs between them (#1471)
  '(mixed)': '(vários)',
  // the drawings with no function that annotate the sheet (#2593)
  'Add Graphics: text, lines, rectangles, circles, arcs to annotate the sheet': 'Adicionar Gráficos: texto, linhas, retângulos, círculos e arcos para anotar a folha',
  'Add Text (T)': 'Adicionar Texto (T)', 'Add Line': 'Adicionar Linha', 'Add Rectangle': 'Adicionar Retângulo', 'Add Circle': 'Adicionar Círculo', 'Add Arc': 'Adicionar Arco',
  'Text': 'Texto', 'Line': 'Linha', 'Rectangle': 'Retângulo', 'Circle': 'Círculo', 'Arc': 'Arco',
  'Text size': 'Tamanho do texto', 'Position': 'Posição', 'Start': 'Início', 'End': 'Fim', 'Size': 'Tamanho', 'Centre': 'Centro', 'Radius': 'Raio', 'Through': 'Passa por',
  'A drawing to annotate the sheet: it does not change the circuit.': 'Um desenho para anotar a folha: não altera o circuito.',
  'Add Text: click where the text goes, then type it (its lines and size in the Properties panel). It does not change the circuit.':
    'Adicionar Texto: clique onde fica o texto e escreva-o (as suas linhas e o tamanho no painel Propriedades). Não altera o circuito.',
  'Add Line: drag from one end to the other. It does not change the circuit.': 'Adicionar Linha: arraste de uma ponta à outra. Não altera o circuito.',
  'Add Rectangle: drag from one corner to the other. It does not change the circuit.': 'Adicionar Retângulo: arraste de um canto ao outro. Não altera o circuito.',
  'Add Circle: drag from its centre outwards. It does not change the circuit.': 'Adicionar Círculo: arraste do centro para fora. Não altera o circuito.',
  'Add Arc: drag from its start to its end, then click where it passes. It does not change the circuit.': 'Adicionar Arco: arraste do início ao fim e depois clique por onde ele passa. Não altera o circuito.',
  // the Add I/O Marker tool: on a wire, a pin or empty space (#680)
  'Add I/O Marker: click a wire end, a pin or empty space to add a port marker (a wire to its tip connects it later); drag a rectangle to add one to every open pin and wire end in it.':
    'Adicionar Marcador de E/S: clique na ponta de um fio, num pino ou num espaço vazio para adicionar um marcador de porto (um fio até à sua ponta liga-o depois); arraste um retângulo para adicionar um a cada pino e ponta de fio livres dentro dele.',
  'Input port name': 'Nome do porto de entrada', 'Output port name': 'Nome do porto de saída', 'Bidirectional port name': 'Nome do porto bidirecional',
  'optional, overrides the type derived from the width': 'opcional, substitui o tipo derivado da largura',
  'one per line: name[width] (add "clock" for a clock pin)': 'um por linha: nome[largura] (acrescente "clock" para um pino de relógio)',
  'name[width], add "reg" if assigned in always/initial': 'nome[largura], acrescente "reg" se atribuído em always/initial',
  'name[width]': 'nome[largura]',
  // the device primitives (#791, core/primitives.js): their descriptions and parameters (their attributes: the
  // UNISIM names, the same in Portuguese)
  'Block RAM 16 Kbit + parity, single port (RAMB16_S1 … RAMB16_S36)': 'RAM de bloco de 16 Kbit + paridade, um porto (RAMB16_S1 … RAMB16_S36)',
  'Block RAM 16 Kbit + parity, dual port (RAMB16_S1_S1 … RAMB16_S36_S36)': 'RAM de bloco de 16 Kbit + paridade, duplo porto (RAMB16_S1_S1 … RAMB16_S36_S36)',
  '18 × 18 signed multiplier with optional input and output registers': 'Multiplicador de 18 × 18 com sinal, com registos opcionais nas entradas e na saída',
  'Digital clock manager: clocks of the input\'s frequency, its double, a division and a synthesized frequency': 'Gestor digital de relógio: relógios com a frequência da entrada, o seu dobro, uma divisão e uma frequência sintetizada',
  'Global clock buffer: a clock onto the global clock network': 'Buffer global de relógio: um relógio na rede global de relógio',
  'Global clock buffer that chooses between two clocks': 'Buffer global de relógio que escolhe entre dois relógios',
  'Input buffer of a global clock pin': 'Buffer de entrada de um pino de relógio global',
  'Block RAM 9 Kbit (half of an 18 Kbit block), true or simple dual port': 'RAM de bloco de 9 Kbit (metade de um bloco de 18 Kbit), duplo porto verdadeiro ou simples',
  'Block RAM 18 Kbit, true dual port': 'RAM de bloco de 18 Kbit, duplo porto verdadeiro',
  'DSP slice: pre-adder, 18 × 18 multiplier and 48-bit post-adder / accumulator': 'Slice DSP: pré-somador, multiplicador de 18 × 18 e pós-somador / acumulador de 48 bits',
  'Phase-locked loop: up to six clocks of the VCO\'s frequency divided': 'Anel de captura de fase (PLL): até seis relógios com a frequência do VCO dividida',
  'I/O clock buffer: a clock pin\'s clock to the I/O and to a PLL / DCM, optionally divided': 'Buffer de relógio de E/S: o relógio de um pino de relógio para as E/S e para uma PLL / um DCM, dividido ou não',
  'Port width': 'Largura do porto', 'Port A width': 'Largura do porto A', 'Port B width': 'Largura do porto B',
  'Contents (hex words from address 0)': 'Conteúdo (palavras hexadecimais a partir do endereço 0)',
  'No device primitives for this device\'s family': 'Nenhuma primitiva para a família deste dispositivo',
};

const markerAt = at => (/^the wire end at /.test(at) ? at.replace(/^the wire end at (.+)$/, 'na ponta de fio em $1') : `em ${at}`);
export const SCH_PT_PATTERNS = [
  // how a symbol is drawn in a standard (core/symbol-standard.js symbolLook, #4524)
  [/^IEC 60617-12: a box with (.+?)(, a bubble on its output)?$/, (m, q, b) => `IEC 60617-12: uma caixa com ${q}${b ? ', uma bolha na saída' : ''}`],
  [/^IEEE Std 91-1984: (the AND's D shape|the OR's shield|the OR's shield with a second back|the triangle)(, a bubble on its output)?$/, (m, k, b) => `IEEE Std 91-1984: ${{
    "the AND's D shape": 'a forma em D do AND', "the OR's shield": 'o escudo do OR', "the OR's shield with a second back": 'o escudo do OR com um segundo dorso',
    'the triangle': 'o triângulo' }[k]}${b ? ', uma bolha na saída' : ''}`],
  // I/O markers added with a rectangle (#4000, core/schmarker-many.js)
  [/^(\d+) I\/O markers? added: (.+)$/, (m, n, names) => `${n} ${+n === 1 ? 'marcador de E/S adicionado' : 'marcadores de E/S adicionados'}: ${names}`],
  // (a schematic's Check, its HDL not made: the generator's reason, #8944)
  [/^HDL generation failed: ([\s\S]*)$/, (m, e) => `A geração do HDL falhou: ${t(e)}`],
  [/^No I\/O marker added: no open pin or wire end there$/, 'Nenhum marcador de E/S adicionado: nenhum pino ou ponta de fio livre aí'],
  [/^no I\/O marker on (.+?): (its net already has an I\/O marker|its net already gets a marker) \((.+)\)$/, (m, at, why, n) =>
    `nenhum marcador de E/S ${markerAt(at)}: ${why === 'its net already gets a marker' ? 'a sua rede já recebe um marcador' : 'a sua rede já tem um marcador de E/S'} (${n})`],
  [/^no I\/O marker on (.+?): its direction is unknown \(no symbol's pin on its net\)$/, (m, at) => `nenhum marcador de E/S ${markerAt(at)}: a sua direção é desconhecida (nenhum pino de símbolo na sua rede)`],
  // a COMP's connected output unticked (#1555)
  [/^Unticking (\w+) removes the output \1 of (.+) and the wires connected to it\.$/, 'Desmarcar $1 remove a saída $1 de $2 e os fios ligados a ela.'],
  // a name refused by Rename… (core/schname.js, #1546)
  [/^'(.*)' is not an array of instances: its range is of 2 to (\d+) copies\.$/, "'$1' não é um conjunto de instâncias: o seu intervalo é de 2 a $2 cópias."],
  [/^'(.*)' is not a valid name: use a letter, then letters, digits and single _ \(not at the end\)\.$/, "'$1' não é um nome válido: use uma letra, seguida de letras, dígitos e _ simples (não no fim)."],
  [/^'(.*)' is already the name of (another instance|an instance|another I\/O marker|an I\/O marker): choose another name\.$/, (m, n, w) =>
    `'${n}' já é o nome de ${{ 'another instance': 'outra instância', 'an instance': 'uma instância', 'another I/O marker': 'outro marcador de E/S', 'an I/O marker': 'um marcador de E/S' }[w]}: escolha outro nome.`],
  // an instance's name in Check Schematic (#10791)
  [/^instance name '(.*)' is not a valid (VHDL|VERILOG) identifier$/, "o nome de instância '$1' não é um identificador $2 válido"],
  [/^duplicate instance name '(.*)': a copy of (.+) has it$/, "nome de instância duplicado '$1': uma cópia de $2 já o tem"],
  [/^duplicate instance name '(.*)'$/, "nome de instância duplicado '$1'"],
  // an I/O marker given another marker's name (#4998): one port, drawn once
  [/^(the I\/O marker (.+) is not renamed: )?'(.*)' is already the name of another I\/O marker: an I\/O marker is a port of the module, drawn once; to use (.+) in other places, give those wires the net name \4\. Choose another name\.$/, (m, w, old, n, k) =>
    `${w ? `o marcador de E/S ${old} não é renomeado: ` : ''}'${n}' já é o nome de outro marcador de E/S: um marcador de E/S é um porto do módulo, desenhado uma vez; para usar ${k} noutros sítios, dê a esses fios o nome de rede ${k}. Escolha outro nome.`],
  [/^duplicate I\/O marker '(.+)': an I\/O marker is a port of the module, drawn once; to use \1 in other places, give those wires the net name \1 and delete this marker$/,
    "marcador de E/S duplicado '$1': um marcador de E/S é um porto do módulo, desenhado uma vez; para usar $1 noutros sítios, dê a esses fios o nome de rede $1 e apague este marcador"],
  // a net connected by name renamed as a whole (#734)
  [/^Renamed to '(.+)' with the net: (.+)$/, (m, n, parts) => `Mudado para '${n}' com a rede: ${parts.split(' and ').map(p => {
    let k;
    if ((k = /^(\d+) other net names?$/.exec(p))) return +k[1] > 1 ? `${k[1]} outros nomes de rede` : 'outro nome de rede';
    if ((k = /^the I\/O marker '(.+)' \(a port of the module\)$/.exec(p))) return `o marcador de E/S '${k[1]}' (um porto do módulo)`;
    return p;
  }).join(' e ')}`],
  [/^Another net is already named '(.*)'\.$/, "Já há outra rede chamada '$1'."],
  [/^A net is already named '(.*)'\.$/, "Já há uma rede chamada '$1'."],
  // the Add Net Name and Add I/O Marker tools' refusals, in the console (#8599)
  [/^Invalid net name '(.*)'$/, "Nome de rede inválido '$1'"],
  [/^An I\/O marker named '(.*)' already exists$/, "Já existe um marcador de E/S chamado '$1'"],
  // a bus tap's MSB below its LSB refused (#1815)
  [/^A bus tap takes the bits MSB downto LSB: its MSB \((\d+)\) cannot be below its LSB \((\d+)\)$/, 'Um bus tap tira os bits MSB downto LSB: o seu MSB ($1) não pode ser menor que o seu LSB ($2)'],
  [/^A bus tap takes the bits MSB downto LSB: its LSB \((\d+)\) cannot be above its MSB \((\d+)\)$/, 'Um bus tap tira os bits MSB downto LSB: o seu LSB ($1) não pode ser maior que o seu MSB ($2)'],
  [/^Rearrange Wires: (\d+) wires? drawn again$/, (m, n) => `Reorganizar fios: ${n} fio${n === '1' ? '' : 's'} desenhado${n === '1' ? '' : 's'} de novo`],
  [/^Rearrange Schematic: the symbols kept where they were; (\d+) wires? drawn again$/, (m, n) => `Reorganizar esquemático: os símbolos ficaram onde estavam; ${n} fio${n === '1' ? '' : 's'} desenhado${n === '1' ? '' : 's'} de novo`],
  // a junction dot moved (#3806)
  [/^no junction dot at \((-?\d+), (-?\d+)\)$/, 'não há ponto de junção em ($1, $2)'],
  [/^\((.+), (.+)\) is not on the grid \(every (\d+)\)$/, '($1, $2) não está na grelha (de $3 em $3)'],
  // a wire, a move or a paste between two named nets refused, as in ISE (#754, #806)
  [/^(The wire|The move|Pasting|Duplicating) would short net '(.+)' and net '(.+)': two named nets cannot be joined\. Rename one of them first \(the same name connects them\)\.$/,
    (m, what, a, b) => `${{ 'The wire': 'O fio', 'The move': 'A deslocação', Pasting: 'Colar', Duplicating: 'Duplicar' }[what]} poria em curto a rede '${a}' e a rede '${b}': duas redes com nome não podem ser unidas. Mude primeiro o nome de uma delas (o mesmo nome liga-as).`],
  // the multiplexers and demultiplexers, with and without the enable E (#301)
  [/^(\d+):1 multiplexer \(select ([S\d ]+)\)$/, 'Multiplexador $1:1 (seleção $2)'],
  [/^(\d+):1 multiplexer with enable \(Xilinx (\w+)\): O = (.+) when E = 1, 0 when E = 0$/, 'Multiplexador $1:1 com habilitação (Xilinx $2): O = $3 quando E = 1, 0 quando E = 0'],
  [/^1:(\d+) demultiplexer( with enable)? \(select ([S\d ]+)\): O<S> = D( when E = 1)?, the other outputs 0( \(all 0 when E = 0\))? \(bitwise when Width > 1\)$/,
    (m, n, en, sel, w, all) => `Desmultiplexador 1:${n}${en ? ' com habilitação' : ''} (seleção ${sel}): O<S> = D${w ? ' quando E = 1' : ''}, as outras saídas a 0${all ? ' (todas a 0 quando E = 0)' : ''} (bit a bit quando Largura > 1)`],
  [/^(\d)-input (AND|OR|NAND|NOR|XOR|XNOR) gate \(bitwise when Width > 1\)$/, 'Porta $2 de $1 entradas (bit a bit quando Largura > 1)'],
  [/^(\d+) ports( · .*)?$/, (m, n, rest) => `${n} porto${n === '1' ? '' : 's'}${rest || ''}`],
  [/^(\d+) objects selected$/, '$1 objetos selecionados'],
  // a device primitive's hexadecimal attribute (#791)
  [/^(\d+) bits, hexadecimal$/, '$1 bits, hexadecimal'],
  [/^Module (\S+)$/, 'Módulo $1'],
  [/^Pins \((\d+)\)$/, 'Pinos ($1)'],
  [/^Wire · net (.+)$/, 'Fio · rede $1'],
  [/^Net '(.*)', (\d+) (bits?)$/s, "Rede '$1', $2 $3"],
  [/^(VHDL|VERILOG) statements \(emitted verbatim\)$/, 'Instruções $1 (copiadas tal e qual)'],
  [/^(\d+) symbols?, (\d+) nets$/, (m, n, k) => `${n} símbolo${n === '1' ? '' : 's'}, ${k} redes`],
  // a module's symbol out of date (#1183): what changed, Update All, what Update Symbol did
  [/^The symbol is out of date: module '(.+)' changed its ports \((.+)\)\.$/, (m, mod, what) => `O símbolo está desatualizado: o módulo '${mod}' mudou os seus portos (${what
    .replace(/\badded\b/g, 'acrescentados').replace(/\bremoved\b/g, 'removidos').replace(/\bdirection changed\b/g, 'direção mudada')}).`],
  [/^Update All \((\d+)\)$/, 'Atualizar Todos ($1)'],
  // an instance's Width (#3950)
  [/^Width (.+): a whole number from 1 to (\d+)$/, 'Largura $1: um número inteiro de 1 a $2'],
  [/^Symbol updated; not connected any more: (.+)$/, 'Símbolo atualizado; já não ligados: $1'],
  [/^Symbol updated \((.+)\), its connections kept$/, 'Símbolo atualizado ($1), as suas ligações mantidas'],
  // the bar of the RTL / Technology Schematic (web/js/app.js): the source of the module, the status bar
  [/^Open ([\w.-]+\.(?:vhdl?|v|sv))$/, 'Abrir $1'],
  [/^Drawing (RTL|Technology) schematic of (.+)…$/, (m, k, mod) => `A desenhar o esquemático ${k === 'RTL' ? 'RTL' : 'tecnológico'} de ${mod}…`],
];
