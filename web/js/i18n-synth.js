// Portuguese of the synthesis's refusals (#9654): why the Silinx toolchain cannot synthesize a design, the fail(…) texts of
// packages/silinx-hdl/src/synth-*.js, and the lines that carry one ("synthesis failed: …"; web/js/console.js draws them in the
// interface's language). Names, numbers and the languages' keywords stay as they are; a refusal's " (line 4)" is translated
// apart (web/js/i18n-made.js), as is Yosys's own error, left as it wrote it. test/i18n-synth.test.js reads the texts from the
// code: a new one with no Portuguese fails. Loaded after start-up, merged into the dictionary of i18n.js (lateDictionaries).
import { t, diagText } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

const BENCH = 'pertence a uma bancada de teste';

export const SYNTH_PT = {
  'The Silinx toolchain does not support this yet.': 'A Toolchain Silinx ainda não suporta isto.',
  // the processes and their clock (synth-module.js)
  'an event list mixing edges and levels': 'uma lista de eventos que mistura flancos e níveis',
  'a process with waits cannot be synthesized': 'um processo com esperas não pode ser sintetizado',
  'a clocked process must be one if statement on the clock (and asynchronous resets before it)':
    'um processo com relógio tem de ser uma única instrução if sobre o relógio (com os resets assíncronos antes dele)',
  "a condition before the clock edge that is not an asynchronous reset (signal = '0' / '1')":
    "uma condição antes do flanco de relógio que não é um reset assíncrono (sinal = '0' / '1')",
  'no clock edge found in this process': 'nenhum flanco de relógio encontrado neste processo',
  'statements after the clock edge branch (elsif / else after rising_edge)': 'instruções depois do ramo do flanco de relógio (elsif / else depois de rising_edge)',
  'a clock edge not at the top of the process': 'um flanco de relógio que não está no início do processo',
  'a clock edge outside the clock condition of a process': 'um flanco de relógio fora da condição de relógio de um processo',
  // the initial blocks
  'a delayed assignment in an initial block cannot be synthesized': 'uma atribuição com atraso num bloco initial não pode ser sintetizada',
  '$readmemh / $readmemb (the file is not read by synthesis) cannot be synthesized': '$readmemh / $readmemb (o ficheiro não é lido pela síntese) não pode ser sintetizado',
  '$random cannot be synthesized': '$random não pode ser sintetizado',
  // the operators and the values (synth-operators.js, synth-values.js, synth-tables.js)
  "a loop's parameter over the nine values of std_logic cannot be synthesized: a circuit has '0' and '1' alone (write: in std_logic range '0' to '1')":
    "o parâmetro de um ciclo pelos nove valores de std_logic não pode ser sintetizado: um circuito só tem '0' e '1' (escreva: in std_logic range '0' to '1')",
  'real arithmetic cannot be synthesized': 'a aritmética de números reais não pode ser sintetizada',
  'std_match / matching comparison not supported by synthesis': 'std_match / comparação com valores indiferentes não suportada pela síntese',
  '** with a non-constant base other than 2': '** com uma base que não é constante nem 2',
  'a string value cannot be synthesized': 'um valor string não pode ser sintetizado',
  'a real value cannot be synthesized': 'um valor real não pode ser sintetizado',
  'a conversion to or from REAL cannot be synthesized': 'uma conversão de ou para REAL não pode ser sintetizada',
  'a replication count that is not constant': 'um número de repetições que não é constante',
  'indexing an array expression': 'um índice aplicado a uma expressão que é um array',
  'array slices (a part of an array of vectors) are not supported by the open synthesis': 'as fatias de um array (uma parte de um array de vetores) não são suportadas pela síntese aberta',
  'a concatenation of arrays used as a whole value': 'uma concatenação de arrays usada como um todo, não atribuída a um array',
  'a vector converted to an array used as a whole value': 'um vetor convertido num array usado como um todo, não atribuído a um array',
  'an array of the opposite direction used as a whole value': 'um array da direção oposta usado como um todo, não elemento a elemento',
  'a constant array used as a whole value': 'um array constante usado como um todo, não elemento a elemento',
  'a constant array of strings or reals': 'um array constante de strings ou de números reais',
  'a record field selected by a non-constant index': 'um campo de um record escolhido por um índice que não é constante',
  'a SystemVerilog string cannot be synthesized: it belongs to a test bench': `uma string de SystemVerilog não pode ser sintetizada: ${BENCH}`,
  'a SystemVerilog dynamic array or queue cannot be synthesized: it belongs to a test bench': `um array dinâmico ou uma fila de SystemVerilog não pode ser sintetizado: ${BENCH}`,
  // the statements (synth-stmts.js)
  'assignment to an element of an array expression': 'atribuição a um elemento de uma expressão que é um array',
  'a slice whose length is known at run time only among the targets of an aggregate cannot be synthesized': 'uma fatia cujo comprimento só é conhecido em execução entre os destinos de um agregado não pode ser sintetizada',
  'assignment to an array slice of non-constant bounds is not supported by the open synthesis': 'a atribuição a uma fatia de um array com limites que não são constantes não é suportada pela síntese aberta',
  'assignment of an array to a part of an array': 'atribuição de um array a uma parte de um array',
  'an array expression assigned to an array (only a constant, another array or a slice of one)': 'uma expressão atribuída a um array (só uma constante, outro array ou uma fatia de um)',
  'an intra-assignment delay cannot be synthesized': 'um atraso dentro de uma atribuição não pode ser sintetizado',
  'a loop whose bounds are not constant': 'um ciclo cujos limites não são constantes',
  'return outside a function': 'return fora de uma função',
};

// where a pad's setting is given: the UCF's NET, an INST, the port or an instance of the source
const givenBy = (by) => by.replace(/^the UCF's NET$/, 'o NET do UCF').replace(/^the port, in the source$/, 'o porto, no código').replace(/, in the source$/, ', no código');

export const SYNTH_PT_PATTERNS = [
  [/^Verilog's (pullup|pulldown) cannot be synthesized: a pin's pull is set in the constraints file, or by the device's own primitive$/, 'o $1 do Verilog não pode ser sintetizado: o pull de um pino define-se no ficheiro de restrições, ou com a primitiva do dispositivo'],
  // the line that carries one, its tag kept by the console
  [/^the net '(.+)' of the netlist is driven twice, in a design with no tri-state: the netlist is not the design's$/, "a net '$1' da netlist tem dois drivers, num projeto sem tri-state: a netlist não é a do projeto"],
  [/^(\d+) nets of the netlist are driven twice, (.+), in a design with no tri-state: the netlist is not the design's$/, '$1 nets da netlist têm dois drivers, $2, num projeto sem tri-state: a netlist não é a do projeto'],
  [/^signal (.+): its tri-state drivers are made one, in logic: the OR of those that are on, 1 when none is$/, 'sinal $1: os seus drivers tri-state passam a um só, em lógica: o OU dos que estão ligados, 1 quando nenhum está'],
  [/^signal (.+): a tri-state net that logic reads is made of logic: it reads 1 when nothing drives it$/, 'sinal $1: uma net tri-state lida por lógica é feita em lógica: lê-se 1 quando nada a comanda'],
  [/^signal (.+): the synthesis does not follow its tri-state(?:, given by '(.+)')?: a pin of it may be driven when it should be off$/, (m, n, by) => `sinal ${n}: a síntese não segue o seu tri-state${by ? `, dado por '${by}'` : ''}: um pino seu pode ficar comandado quando devia estar desligado`],
  [/^Port <(.+)> has illegal connections\. This port is connected to an input buffer \((.+), (\w+)\) and other components: read the output of the buffer$/, 'O porto <$1> tem ligações ilegais. Está ligado a um buffer de entrada ($2, $3) e a outros componentes: leia a saída do buffer'],
  [/^Port <(.+)>: the (\w+) (.+) is beside an? (\w+), (.+), which has an input buffer of its own: read the (\w+) of \5$/, 'Porto <$1>: o $2 $3 está ao lado de um $4, $5, que tem o seu próprio buffer de entrada: leia o $6 de $5'],
  [/^Port <(.+)> is read directly beside (.+) \((\w+)\), whose own input has a register or a latch \(PIN_TYPE\): read the pin through \2 alone$/, 'O porto <$1> é lido diretamente ao lado de $2 ($3), cuja entrada tem um registo ou um latch (PIN_TYPE): leia o pino só através de $2'],
  [/^Ports (<.+>) are one net, that of (.+) \((\w+)\): connect \2 to the port that is its pin, by name$/, 'Os portos $1 são uma só ligação, a de $2 ($3): ligue $2, pelo nome, ao porto que é o seu pino'],
  [/^Port <(.+)>: its two buffers are one pad, placed on two pins: (\S+) \((.+)\) and (\S+) \((.+)\)$/, 'Porto <$1>: os seus dois buffers são um só pad, posto em dois pinos: $2 ($3) e $4 ($5)'],
  [/^Port <(.+)>: its two buffers are one pad, with two I\/O standards: (\S+) \((.+)\) is kept, (\S+) \((.+)\) is not, unless the UCF gives one$/, 'Porto <$1>: os seus dois buffers são um só pad, com duas normas de E/S: fica $2 ($3), não $4 ($5), a não ser que o UCF dê uma'],
  [/^Port <(.+)>: its two buffers are one pad, with two I\/O standards: (\S+) \((.+)\) is kept, (\S+) \((.+)\) is not, unless the (XDC|constraints) gives? one$/, (m, p, a, x, b, y, f) => `Porto <${p}>: os seus dois buffers são um só pad, com duas normas de E/S: fica ${a} (${x}), não ${b} (${y}), a não ser que ${f === 'XDC' ? 'o XDC dê' : 'as restrições deem'} uma`],
  // (a pad's settings, given twice or to no buffer, #10901: open-flow-core.js's Translate)
  [/^Port <(.+)>: (.+) \((.+)\) is taken, not (.+) \((.+)\)$/, (m, port, a, by, b, was) => `Porto <${port}>: fica ${a} (${givenBy(by)}), não ${b} (${givenBy(was)})`],
  [/^Port <(.+)>: its LOC in the source gives (\d+) pin\(s\) for (\d+) bit\(s\): the first of them the leftmost bit's$/, 'Porto <$1>: o seu LOC no código dá $2 pino(s) para $3 bit(s): o primeiro é o do bit mais à esquerda'],
  [/^(\d+) INST statement\(s\) of the UCF name no I\/O buffer of the design \(ConstraintSystem:59\)$/, '$1 instrução(ões) INST do UCF não têm nenhum buffer de E/S do projeto com esse nome (ConstraintSystem:59)'],
  [/^Give the setting to the port instead, NET "<port>", or correct the name of the instance\.$/, 'Dê o valor ao porto, NET "<porto>", ou corrija o nome da instância.'],
  [/^port (.+) of (.+): its (.+) is not used: only the ports of the top are pads$/, 'porto $1 de $2: o seu $3 não é usado: só os portos do topo são pads'],
  // (a pull that the design instantiates, #10757: pull-cells.js)
  [/^Port <(.+)>: it has both a (\w+) \((.+)\) and a (\w+) \((.+)\)$/, 'Porto <$1>: tem ao mesmo tempo um $2 ($3) e um $4 ($5)'],
  [/^(.+): a PULLDOWN on a net inside the device, which has no pull: the net is 1 when nothing drives it, not 0$/, '$1: um PULLDOWN numa net dentro do dispositivo, que não tem pull: a net é 1 quando nada a comanda, não 0'],
  [/^synthesis failed: ([\s\S]+)$/, (m, e) => `a síntese falhou: ${t(e)}`],
  // the processes and the instances (synth-module.js, synth-verilog.js)
  [/^SystemVerilog's program '(.*)' cannot be synthesized: it belongs to a test bench$/, `o program '$1' de SystemVerilog não pode ser sintetizado: ${BENCH}`],
  [/^an always block that waits for the named event '(.*)' cannot be synthesized: it belongs to a test bench$/, `um bloco always que espera pelo evento '$1' não pode ser sintetizado: ${BENCH}`],
  [/^an initial block that reads (.*), which another process drives$/, 'um bloco initial que lê $1, comandado por outro processo'],
  [/^an initializer that reads the input (.*) \(evaluated once, at time 0\) cannot be synthesized$/, 'um valor inicial que lê a entrada $1 (avaliado uma só vez, no instante 0) não pode ser sintetizado'],
  [/^an initial block that reads the input (.*) cannot be synthesized$/, 'um bloco initial que lê a entrada $1 não pode ser sintetizado'],
  [/^initial block: ([\s\S]+)$/, (m, e) => `bloco initial: ${diagText(e)}`],
  [/^(.*): generic (.*) has no synthesizable value$/, '$1: o genérico $2 não tem um valor que se possa sintetizar'],
  [/^(.*): generic (.*) is undefined$/, '$1: o genérico $2 está indefinido'],
  [/^(.*): the primitives of a post-implementation netlist \((.*)\) cannot be synthesized$/, '$1: as primitivas de uma netlist pós-implementação ($2) não podem ser sintetizadas'],
  [/^SystemVerilog's virtual interface '(.*)' cannot be synthesized: it belongs to a test bench$/, `a interface virtual '$1' de SystemVerilog não pode ser sintetizada: ${BENCH}`],
  [/^SystemVerilog's class '(.*)' cannot be synthesized: it belongs to a test bench$/, `a classe '$1' de SystemVerilog não pode ser sintetizada: ${BENCH}`],
  // the operators, the values and the functions (synth-operators.js, synth-values.js, synth-tables.js)
  [/^operator (.*) not supported by synthesis$/, 'operador $1 não suportado pela síntese'],
  [/^expression '(.*)' not supported by synthesis$/, "expressão '$1' não suportada pela síntese"],
  [/^the array (.*), (\d+) bits, is made of flip-flops because of its start values, not of MLABs, which start at 0: start it at 0, or with no value \(elements of std_logic_vector\)(, or read it into a register on the clock edge)?$/,
    (_, n, b, clk) => `o array ${n}, ${b} bits, é feito de flip-flops por causa dos seus valores iniciais, e não de MLABs, que começam a 0: comece-o a 0, ou sem valor (elementos std_logic_vector)${clk ? ', ou leia-o para um registo no flanco do relógio' : ''}`],
  [/^a variable's array \((.*)\), (\d+) bits, is made of flip-flops because of its start values, not of MLABs, which start at 0: start it at 0, or with no value \(elements of std_logic_vector\)(, or read it into a register on the clock edge)?$/,
    (_, n, b, clk) => `o array de uma variável (${n}), ${b} bits, é feito de flip-flops por causa dos seus valores iniciais, e não de MLABs, que começam a 0: comece-o a 0, ou sem valor (elementos std_logic_vector)${clk ? ', ou leia-o para um registo no flanco do relógio' : ''}`],
  [/^a concatenation of (.*) elements assigned to an array of (.*)$/, 'uma concatenação de $1 elementos atribuída a um array de $2'],
  [/^array (.*) used as a whole value$/, 'array $1 usado como um todo, não elemento a elemento'],
  [/^function (.*): the variables of the enclosing process \('(.*)'\) cannot be used in a function by synthesis$/, "função $1: as variáveis do processo que a contém ('$2') não podem ser usadas numa função pela síntese"],
  [/^function (.*): output arguments of a function called in an expression cannot be synthesized$/, 'função $1: os argumentos de saída de uma função chamada numa expressão não podem ser sintetizados'],
  // (what a crash of Yosys on functions that call themselves says, one after another: synth-tables.js, #10695)
  [/^('.+ calls itself more times than .+ at most); ('.+ calls itself more times than .+ at most)$/, (m, a, b) => `${t(a)}; ${t(b)}`],
  [/^'((?:(?! calls itself ).)+)'( \((?:(?! calls itself ).)*:\d+\))? calls itself more times than the synthesis can tell: write it with a loop, or give its integer argument a range of (\d+) values at most$/,
    (m, f, at, n) => `'${f}'${at || ''} chama-se a si própria mais vezes do que a síntese consegue determinar: escreva-a com um ciclo, ou dê ao seu argumento inteiro uma gama de ${n} valores no máximo`],
  [/^(function|procedure) (.*) cannot be synthesized \(no body\)$/, (m, w, f) => `${w === 'function' ? 'a função' : 'o procedimento'} ${f} não pode ser ${w === 'function' ? 'sintetizada' : 'sintetizado'} (sem corpo)`],
  [/^SystemVerilog's imported C function (.*) \(import "DPI-C"\) cannot be synthesized: it belongs to a test bench$/, `a função C importada $1 (import "DPI-C") de SystemVerilog não pode ser sintetizada: ${BENCH}`],
  [/^SystemVerilog's clocking block (.*) cannot be synthesized: it belongs to a test bench$/, `o clocking block $1 de SystemVerilog não pode ser sintetizado: ${BENCH}`],
  [/^SystemVerilog's array method (.*)\(\) cannot be synthesized: it belongs to a test bench$/, `o método de arrays $1() de SystemVerilog não pode ser sintetizado: ${BENCH}`],
  [/^SystemVerilog's (.*) inside an expression cannot be synthesized: write (.*); as a statement of its own$/, 'o $1 de SystemVerilog dentro de uma expressão não pode ser sintetizado: escreva $2; como uma instrução própria'],
  [/^'(.*)': a hierarchical reference to a variable of another block cannot be synthesized$/, "'$1': uma referência hierárquica a uma variável de outro bloco não pode ser sintetizada"],
  // (a slice against its vector's direction: as Check Syntax and the simulation say it, #11339)
  [/^slice .* of '.*' against its direction \(.*\)$/, (m) => diagText(m)],
  // the statements (synth-stmts.js)
  [/^'(.*)' cannot be synthesized$/, "'$1' não pode ser sintetizado"],
  [/^'(.*)' cannot be synthesized here \(only one clock edge or sensitivity list per process\)$/, "'$1' não pode ser sintetizado aqui (só um flanco de relógio ou uma lista de sensibilidade por processo)"],
  [/^assignment target '(.*)' not supported by synthesis$/, "destino de atribuição '$1' não suportado pela síntese"],
  [/^a concatenation assigned with an index that an earlier part of it assigns cannot be synthesized: assign the parts one by one$/, 'uma concatenação atribuída com um índice que uma parte anterior dela atribui não pode ser sintetizada: atribua as partes uma a uma'],
  [/^the for loop's variable '(.*)' is changed in its body by a value or a condition that is not constant$/, "a variável '$1' do ciclo for é alterada no seu corpo por um valor ou uma condição que não é constante"],
  [/^a for loop of more than (.*) turns$/, 'um ciclo for de mais de $1 voltas'],
  [/^statement '(.*)' not supported by synthesis$/, "instrução '$1' não suportada pela síntese"],
  [/^(.*) outside a loop$/, '$1 fora de um ciclo'],
  [/^procedure (.*): its out parameter '(.*)' is not assigned on every path: it is then its type's first value, not the one it had before the call$/, "procedimento $1: o seu parâmetro out '$2' não é atribuído em todos os caminhos: fica então com o primeiro valor do seu tipo, não com o que tinha antes da chamada"],
  [/^procedure (.*): its out parameter '(.*)' is not assigned on every path: it is then its value of the last call in the simulation, not the one it had before the call$/, "procedimento $1: o seu parâmetro out '$2' não é atribuído em todos os caminhos: fica então, na simulação, com o valor da última chamada, não com o que tinha antes da chamada"],
  [/^task (.*): its variable '(.*)' keeps its value from one call to the next, and more than one always block calls it: in the circuit each block has its own$/, "tarefa $1: a sua variável '$2' mantém o valor de uma chamada para a seguinte, e mais do que um bloco always a chama: no circuito cada bloco tem a sua"],
  [/^function (.*): its variable '(.*)' keeps its value from one call to the next, and more than one always block or continuous assignment calls it: in the circuit each has its own$/, "função $1: a sua variável '$2' mantém o valor de uma chamada para a seguinte, e mais do que um bloco always ou atribuição contínua a chama: no circuito cada um tem a sua"],
  [/^function (.*): its result keeps its value from one call to the next, and more than one always block or continuous assignment calls it: in the circuit each has its own$/, 'função $1: o seu resultado mantém o valor de uma chamada para a seguinte, e mais do que um bloco always ou atribuição contínua a chama: no circuito cada um tem o seu'],
  [/^function (.*): it keeps a value from one call to the next, but the circuit made of this call does not, so the board can differ from the simulation: call it in a statement before, its result in a variable, and use the variable here$/, 'função $1: mantém um valor de uma chamada para a seguinte, mas o circuito feito para esta chamada não, por isso a placa pode diferir da simulação: chame-a numa instrução antes, com o resultado numa variável, e use aqui a variável'],
  [/^function (.*): it keeps a value from one call to the next, but the circuit made of this call does not, so the board can differ from the simulation: give it a value on every path$/, 'função $1: mantém um valor de uma chamada para a seguinte, mas o circuito feito para esta chamada não, por isso a placa pode diferir da simulação: dê-lhe um valor em todos os caminhos'],
  // (Silinx HLS's report, #2454: core/c-report-text.js, core/c-room.js)
  [/^Local arrays of vectors: read and written an element an access; whole vectors would take fewer cycles, but about (\d+) (block RAMs?|LUTs?|registers?), over half the device's (\d+)$/,
    (m, n, what, all) => `Arrays locais de vetores: lidos e escritos um elemento por acesso; com vetores inteiros seriam menos ciclos, mas cerca de ${n} ${what.replace(/^register/, 'registo')}, mais de metade ${what.startsWith('register') ? 'dos' : 'das'} ${all} do dispositivo`],
];
