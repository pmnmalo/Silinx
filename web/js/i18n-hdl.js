// Portuguese of the elaboration's and the simulator's errors and warnings (#9788): the texts of packages/silinx-hdl/src (new
// ElabError(…), diag(…), new SimError(…), the simulator's own messages); SystemVerilog's are in i18n-hdl-sv.js,
// the parsers' in i18n-hdl-syntax.js and the design checks' in i18n-hdl-checks.js (#9995). A dictionary of
// its own, not merged into i18n.js's: only a diagnostic is looked up in it (web/js/diag-text.js, which loads it with the
// language, never in English), so its patterns meet no text of the interface. Names, numbers and the languages' keywords stay
// as they are. test/i18n-hdl.test.js reads the texts from the code: a new one with no Portuguese fails.
import { HDL_SV_PT, HDL_SV_PT_PATTERNS } from './i18n-hdl-sv.js';
import { HDL_SYNTAX_PT, HDL_SYNTAX_PT_PATTERNS } from './i18n-hdl-syntax.js';
import { HDL_CHECKS_PT, HDL_CHECKS_PT_PATTERNS } from './i18n-hdl-checks.js';
import { vhdlTypeText } from './i18n-vhdl-types.js';

const MISSING = { 'the line': 'a linha', 'the file': 'o ficheiro', 'the value': 'o valor', 'the variable': 'a variável' };
const UNNAMED = { __proto__: null, 'the value': 'o valor', 'the result': 'o resultado' };   // (what a slice is of, with no name)
const ACTUAL = { 'the result of an operator on a signal': 'o resultado de um operador sobre um sinal', 'indexed by a signal': 'indexado por um sinal' };
const ofObject = (k) => ({ 'a string': 'de uma string', 'a queue': 'de uma fila', 'a dynamic array': 'de um array dinâmico', 'an associative array': 'de um array associativo', 'an array': 'de um array' }[k] ?? `de ${k}`);
// (what takes a value of other bounds, elab-bounds.js, #11966)
const TAKES = [[/^the constant /, 'a constante '], [/^the parameter ('.*') of /, 'o parâmetro $1 de '], [/^the generic /, 'o genérico '], [/^the port /, 'o porto '], [/^the result of /, 'o resultado de '],
  [/^the conversion to /, 'a conversão para '], [/^an element of /, 'um elemento de '], [/^the target$/, 'o destino']];
const boundedPt = (text) => TAKES.reduce((t, [re, pt]) => t.replace(re, pt), text);
const of = (name) => (name === 'expression' ? 'da expressão' : `de '${name}'`);

const HDL_PT = {
  // calls and conversions (elab-call.js)
  'cannot convert to boolean': 'não é possível converter para boolean',
  '$clog2 is not supported by XST (ISE 14.7); use a constant function instead': 'o $clog2 não é suportado pelo XST (ISE 14.7); use antes uma função constante',
  // expressions (elab-expr.js)
  'slice bounds must be constant (or depend only on loop variables)': 'os limites de uma fatia têm de ser constantes (ou depender só de variáveis de ciclo)',
  'an aggregate mixes positional and named elements': 'um agregado mistura elementos por posição e por nome',
  'aggregate gives an array to one element: give one of its elements, as in v(0), or, in VHDL-2008, give it to a range of as many indexes, 7 downto 4 => v':
    'o agregado dá um array a um só elemento: dê um dos seus elementos, como em v(0), ou, em VHDL-2008, dê-o a uma gama com outros tantos índices, 7 downto 4 => v',
  'aggregate with others needs a constrained target': 'um agregado com others precisa de um destino com limites definidos',
  "'event requires a signal": "'event precisa de um sinal",
  "'value needs a constant string": "'value precisa de uma string constante",
  "'stable requires a signal": "'stable precisa de um sinal",
  "'stable(T) requires a whole signal": "'stable(T) precisa de um sinal inteiro, não de uma parte",
  'cannot determine the type of the aggregate': 'não é possível determinar o tipo do agregado',
  // instances (elab-instance.js)
  'generate loop does not terminate': 'o ciclo generate não termina',
  // statements (elab-stmt.js)
  'fork is only allowed in initial / always blocks and tasks': 'fork só é permitido em blocos initial / always e em tarefas',
  'loop outside of a process': 'ciclo fora de um processo',
  'the subtype of the case expression is not locally static (XST: HDLCompiler:803): qualify it with a constrained subtype (subtype t is std_logic_vector(1 downto 0); … case t\'(a & b) is)':
    'o subtipo da expressão do case não é localmente estático (XST: HDLCompiler:803): qualifique-a com um subtipo com limites (subtype t is std_logic_vector(1 downto 0); … case t\'(a & b) is)',
  'wait until condition does not depend on any signal': 'a condição do wait until não depende de nenhum sinal',
  'edge on a complex expression: treated as any change': 'flanco de uma expressão composta: tratado como qualquer mudança',
  // declarations and types (elaborate.js)
  'anonymous enum types are not supported': 'os tipos enum anónimos não são suportados',
  "'range of a string is not supported (use std_logic_vector)": "'range de uma string não é suportado (use std_logic_vector)",
  'array value expected': 'esperava-se o valor de um array',
  'expression is not constant': 'a expressão não é constante',
  'range is not constant': 'os limites não são constantes',
  'invalid assignment target': 'destino de atribuição inválido',
  // the simulation (interp*.js, simulator.js)
  "the simulation's time limit was reached in a process that does not wait": 'o limite de tempo da simulação foi atingido num processo que não espera',
  'wait/delay statement not allowed inside a function': 'instrução de espera / atraso não permitida dentro de uma função',
  'infinite loop without wait/delay': 'ciclo infinito sem wait / atraso',
  'a string slice with an unknown bound': 'uma fatia de uma string com um limite desconhecido',
  'writeline to INPUT': 'writeline para INPUT',
  'sqrt of a negative real': 'sqrt de um real negativo',
  'log of a real <= 0': 'log de um real <= 0', 'log2 of a real <= 0': 'log2 de um real <= 0', 'log10 of a real <= 0': 'log10 de um real <= 0',
  'waveform recording limit reached; further changes are not recorded': 'limite de registo das formas de onda atingido; as mudanças seguintes não são registadas',
};

const HDL_PT_PATTERNS = [
  // (a weak value of std_logic compared: interp-weak.js, #11184)
  [/^the weak value (.+?)(?: of (.+))? is not (.+) in this (.+?): (.+) reads its level$/, (_, v, n, l, w, f) => `o valor fraco ${v}${n ? ` de ${n}` : ''} não é ${l} ${{ case: 'neste case', comparison: 'nesta comparação' }[w] ?? w}: ${f} lê o seu nível`],
  // the limits (util.js)
  // (Silinx HLS's: a C source's bracket that matches none, core/c-brackets.js, #10641)
  [/^'([([{])' is never closed: '(.)' expected before the end of the file$/, "'$1' nunca é fechado: esperava-se '$2' antes do fim do ficheiro"],
  [/^'<' is never closed: '>' expected$/, "'<' nunca é fechado: esperava-se '>'"],
  [/^'([)\]}])' closes no '(.)'$/, "'$1' não fecha nenhum '$2'"],
  [/^'(.)' expected, to close the '(.)' of line (\d+), not '(.)'$/, "esperava-se '$1', para fechar o '$2' da linha $3, não '$4'"],
  [/^';' expected before the end of the file$/, "esperava-se ';' antes do fim do ficheiro"],
  [/^`include '(.*)': more than (\d+) files included$/, "`include '$1': mais de $2 ficheiros incluídos"],
  [/^`include '(.*)': the files included exceed (\d+) characters$/, "`include '$1': os ficheiros incluídos excedem $2 caracteres"],
  [/^expression nested more than (\d+) levels deep \(parentheses, calls, unary operators\)$/, 'expressão com mais de $1 níveis de encaixe (parênteses, chamadas, operadores unários)'],
  [/^statement nested more than (\d+) levels deep \(blocks, if, case, loops, generates\)$/, 'instrução com mais de $1 níveis de encaixe (blocos, if, case, ciclos, generates)'],
  [/^calls nested more than (\d+) levels deep \(a function calling another, that calls another…\)$/, 'chamadas com mais de $1 níveis de encaixe (uma função que chama outra, que chama outra…)'],
  [/^the (expression|type|number) is (\d+) bits wide, more than the limit of (\d+) bits$/, (m, w, n, k) => `${{ type: 'o tipo', expression: 'a expressão', number: 'o número' }[w]} tem ${n} bits, mais do que o limite de ${k} bits`],
  [/^loop iteration limit exceeded: more than (\d+) iterations and calls in one evaluation \(a constant, or a process until it waits\)$/,
    'limite de iterações excedido: mais de $1 iterações e chamadas numa só avaliação (uma constante, ou um processo até esperar)'],
  [/^'(.+)' of a slice whose length is known at run time only is not supported \(give the slice bounds a constant apart\)$/,
    "'$1' de uma fatia cujo comprimento só se conhece durante a execução não é suportado (dar à fatia limites a uma distância constante)"],
  [/^'(.+)' calls itself a number of times that is not known: the length of what it returns, and its value, may be wrong \(give its integer argument a range of (.+) values at most\)$/,
    "'$1' chama-se a si própria um número de vezes que não é conhecido: o comprimento do que devolve, e o seu valor, podem estar errados (dar ao seu argumento inteiro uma gama de $2 valores no máximo)"],
  [/^array too large \((.*) elements\)$/, 'array demasiado grande ($1 elementos)'],
  // Silinx's own fault, its words as they are (compile.js, simulator.js)
  [/^internal error reading this file: ([\s\S]*)$/, 'erro interno ao ler este ficheiro: $1'],
  [/^internal error elaborating '(.*?)': ([\s\S]*)$/, "erro interno ao elaborar '$1': $2"],
  [/^internal error: ([\s\S]*)$/, 'erro interno: $1'],
  // calls and conversions (elab-call.js)
  [/^(\S+): missing (.+)$/, (m, f, w) => `${f}: falta ${MISSING[w] ?? w}`],
  [/^(\S+): justified is right or left$/, '$1: justified é right ou left'],
  [/^textio procedure '(.*)' is not supported$/, "o procedimento '$1' do textio não é suportado"],
  [/^procedure '(.*)' \(textio\) is not supported$/, "o procedimento '$1' (textio) não é suportado"],
  [/^(\S*) requires a signal$/, '$1 precisa de um sinal'],
  [/^cannot convert an integer with (.*)\(\); use to_unsigned\(x, n\)$/, 'não é possível converter um inteiro com $1(); use to_unsigned(x, n)'],
  [/^'(.*)' takes one or two real arguments$/, "'$1' recebe um ou dois argumentos reais"],
  [/^function '(.*)' is not declared$/, "a função '$1' não está declarada"],
  [/^task\/procedure '(.*)' is not declared$/, "a tarefa / o procedimento '$1' não está declarado"],
  [/^'(.*)' is not declared$/, "'$1' não está declarado"],
  [/^cast to '(.*)' is not supported$/, "a conversão para '$1' não é suportada"],
  [/^(.*): no dimension (.*)$/, '$1: não há a dimensão $2'],
  [/^system function (.*?) (?:is )?not supported$/, 'a função de sistema $1 não é suportada'],
  [/^'(.*)' is a procedure\/task, not a function$/, "'$1' é um procedimento / uma tarefa, não uma função"],
  [/^too many arguments (?:in call to|for) '(.*)'$/, "argumentos a mais na chamada de '$1'"],
  [/^'(.*)' has no parameter '(.*)'$/, "'$1' não tem nenhum parâmetro '$2'"],
  [/^parameter '(.*)' of '(.*)' is given twice$/, "o parâmetro '$1' de '$2' é dado duas vezes"],
  [/^missing argument '(.*)' in call to '(.*)'$/, "falta o argumento '$1' na chamada de '$2'"],
  [/^procedure '(.*)' returns no value$/, "o procedimento '$1' não devolve nenhum valor"],
  [/^a return of function '(.*)' has no value$/, "um return da função '$1' não tem valor"],
  [/^missing argument (.*) in call to '(.*)'$/, "falta o argumento $1 na chamada de '$2'"],
  [/^(.*)'s (.*)\(\) changes it: a statement, not a value$/, (m, k, f) => `o ${f}() ${ofObject(k)} altera-o: é uma instrução, não um valor`],
  [/^(.*)'s (.*)\(\) gives a value: use it in an expression$/, (m, k, f) => `o ${f}() ${ofObject(k)} dá um valor: use-o numa expressão`],
  [/^'with' follows an array's method \(sum, find, sort…\)( or randomize\(\))?, not (.*)\(\)$/, (m, r, f) => `'with' segue-se a um método de um array (sum, find, sort…)${r ? ' ou a randomize()' : ''}, não a ${f}()`],
  [/^'with \{ … \}' follows randomize\(\), not (.*)\(\)$/, "'with { … }' segue-se a randomize(), não a $1()"],
  [/^(.*)\(\) is called on a call's result, which is not a class's object$/, '$1() é chamado sobre o resultado de uma chamada, que não é um objeto de uma classe'],
  [/^(.*)\(\) is called on a value that is not a class's object, an array or a string$/, '$1() é chamado sobre um valor que não é um objeto de uma classe, um array nem uma string'],
  // expressions (elab-expr.js)
  [/^'(.*)' is a method of class '(.*)': call it$/, "'$1' é um método da classe '$2': chame-o"],
  [/^'(.*)' is not a std_logic value$/, "'$1' não é um valor de std_logic"],
  [/^'(.*)' is not a std_logic value \(in the string "(.*)"\)$/, "'$1' não é um valor de std_logic (na string \"$2\")"],
  [/^type '(.*)' used as a value$/, "o tipo '$1' é usado como um valor"],
  [/^implicit net '(.*)' \(declare it with 'wire'\)$/, "ligação implícita '$1' (declare-a com 'wire')"],
  [/^unsupported (expression|statement|type|item) '(.*)'$/, (m, w, x) => `${{ expression: 'expressão', statement: 'instrução', type: 'tipo', item: 'elemento' }[w]} '${x}' não ${w === 'type' || w === 'item' ? 'suportado' : 'suportada'}`],
  [/^structure has no member '(.*)'$/, "a estrutura não tem nenhum membro '$1'"],
  [/^'(.*)' selected from an expression that is not a record$/, "'$1' selecionado de uma expressão que não é um record"],
  [/^record has no field '(.*)'$/, "o record não tem nenhum campo '$1'"],
  [/^'(.*)' is not a value$/, "'$1' não é um valor"],
  [/^'(.*)' is a value of more than one type \((.*)\), and nothing here says of which: write (.*)$/, "'$1' é um valor de mais de um tipo ($2), e nada aqui diz de qual: escreva $3"],
  [/^'(.*)' is a value of the types (.*), and not of (\S+)$/, "'$1' é um valor dos tipos $2, e não de $3"],
  [/^the call of '(.*)' fits more than one declaration of it, as its literal is a value of more than one type: write the literal with its type, type'\(literal\)$/, "a chamada de '$1' serve a mais de uma declaração, pois o seu literal é um valor de mais de um tipo: escreva o literal com o seu tipo, tipo'(literal)"],
  [/^'(.*)' is not a value of type '(.*)'$/, "'$1' não é um valor do tipo '$2'"],
  [/^index (.*) out of range for a string of length (\S*)$/, 'índice $1 fora dos limites de uma string de comprimento $2'],
  [/^slice (.*) to (.*) out of range for a string of length (\S*)$/, 'fatia $1 a $2 fora dos limites de uma string de comprimento $3'],
  [/^index (.*) out of range for '(.*)'$/, (m, i, n) => `índice ${i} fora dos limites ${of(n)}`],
  [/^slice out of range for '(.*)'$/, (m, n) => `fatia fora dos limites ${of(n)}`],
  [/^slice (.*) of '(.*)' against its direction \((.*)\)$/, (m, s, n, d) => `fatia ${s} de '${UNNAMED[n] ?? n}' no sentido contrário ao seu (${d})`],
  [/^part-select (\[.*?\]) of '(.*)' in the opposite order of its range (\[.*\])$/, "seleção $1 de '$2' na ordem inversa à dos seus limites $3"],
  [/^aggregate has no element for index (.*)$/, 'o agregado não tem elemento para o índice $1'],
  [/^aggregate has a part of (\S+) elements? for a range of (\S+)$/, (m, n, len) => `o agregado tem uma parte de ${n} ${n === '1' ? 'elemento' : 'elementos'} para uma gama de ${len}`],
  [/^aggregate of (\S+) elements? for an array of (\S+)$/, (m, n, len) => `agregado de ${n} ${n === '1' ? 'elemento' : 'elementos'} para um array de ${len}`],
  [/^aggregate has two elements for index (.*)$/, 'o agregado tem dois elementos para o índice $1'],
  [/^aggregate has two elements for field '(.*)'$/, "o agregado tem dois elementos para o campo '$1'"],
  [/^string aggregate: no value for character (.*)$/, 'agregado de uma string: nenhum valor para o carácter $1'],
  [/^(.+): the value and the count are vectors$/, '$1: o valor e o número de posições são vetores'],
  [/^'(\S+) of a string is not supported \(use std_logic_vector\)$/, "'$1 de uma string não é suportado (use std_logic_vector)"],
  [/^'value of '(.*)' is not supported$/, "'value de '$1' não é suportado"],
  [/^'(\S+) requires a whole signal$/, "'$1 precisa de um sinal inteiro, não de uma parte"],
  [/^attribute '(\S+) is not supported$/, "o atributo '$1 não é suportado"],
  [/^operand (\S+) of '(.*)' is neither an array of the result's type nor an element of it$/, "o operando $1 de '$2' não é um array do tipo do resultado nem um elemento dele"],
  [/^operand (\S+) of '(.*)' has elements of (\S+) bits, and the array's have (\S+)$/, "o operando $1 de '$2' tem elementos de $3 bits, e os do array têm $4"],
  [/^an unpacked array in a concatenation of bits: only its elements can be$/, 'um array (unpacked) numa concatenação de bits: só os seus elementos podem estar'],
  [/^a concatenation of (\S+) elements assigned to an array of (\S+)$/, 'uma concatenação de $1 elementos atribuída a um array de $2'],
  [/^parameter '(.*)' of '(.*)' has (\S+) elements, and its actual has (\S+)$/, "o parâmetro '$1' de '$2' tem $3 elementos, e o objeto que lhe é dado tem $4"],
  [/^parameter '(.*)' of '(.*)': an array of vectors against its actual's direction \((.*), its actual's (.*)\) is not supported$/, "parâmetro '$1' de '$2': um array de vetores no sentido contrário ao do objeto que lhe é dado ($3, o dele $4) não é suportado"],
  [/^a conversion to '(.*)' of a value that is no array of the same elements$/, "uma conversão para '$1' de um valor que não é um array dos mesmos elementos"],
  [/^a conversion to '(.*)' of a value that is no record of that type$/, "uma conversão para '$1' de um valor que não é um registo desse tipo"],
  [/^a conversion to '(.*)' of a slice of run-time bounds is not supported$/, "uma conversão para '$1' de uma fatia com limites calculados durante a execução não é suportada"],
  [/^a conversion to '(.*)', of (\S+) elements, of an array of (\S+)$/, "uma conversão para '$1', de $2 elementos, de um array de $3"],
  [/^operator '(.*)' is not defined for these arrays: their elements are not of one discrete type$/, "o operador '$1' não está definido para estes arrays: os seus elementos não são de um mesmo tipo discreto"],
  [/^the string "(.*)" has (\S+) elements, and its array has (\S+)$/, 'a string "$1" tem $2 elementos, e o seu array tem $3'],
  [/^'(.*)' is not a value of the array's elements \(in the string "(.*)"\)$/, "'$1' não é um valor dos elementos do array (na string \"$2\")"],
  [/^alias '(.*)' has (\S+) elements, and the object it names has (\S+)$/, "o alias '$1' tem $2 elementos, e o objeto a que dá nome tem $3"],
  [/^alias '(.*)': an array of vectors against its object's direction \((.*), its object's (.*)\) is not supported$/, "alias '$1': um array de vetores no sentido contrário ao do seu objeto ($2, o do objeto $3) não é suportado"],
  [/^inout port '(.*)' of '(.*)' goes against the direction of its actual: not supported for an array of vectors$/, "o porto inout '$1' de '$2' tem o sentido contrário ao do que lhe está ligado: não suportado num array de vetores"],
  [/^'(.*)' indexed with (.*) indices$/, "'$1' indexado com $2 índices"],
  // instances (elab-instance.js)
  [/^more than (\d+) instances in the design's hierarchy, at (.*)$/, 'mais de $1 instâncias na hierarquia do projeto, em $2'],
  [/^instance hierarchy too deep at (.*)$/, 'hierarquia de instâncias demasiado profunda em $1'],
  [/^module '(.*)' contains itself more than (\d+) levels deep: no generate ends it$/, "o módulo '$1' contém-se a si próprio em mais de $2 níveis: nenhum generate o termina"],
  [/^module '(.*?)' contains itself(?:, through ('.*'))?: instance '(.*)' is this module, not the primitive (\S+) \(rename the module\)$/,
    (m, n, by, i, p) => `o módulo '${n}' contém-se a si próprio${by ? `, através de ${by}` : ''}: a instância '${i}' é este módulo, não a primitiva ${p} (mude o nome do módulo)`],
  [/^module '(.*?)' contains itself(?:, through ('.*'))? \(instance '(.*)'\)$/,
    (m, n, by, i) => `o módulo '${n}' contém-se a si próprio${by ? `, através de ${by}` : ''} (instância '${i}')`],
  [/^generic '([^']*)' of component '([^']*)' has no value: the component gives it no default, so the instance maps it$/, "o genérico '$1' do componente '$2' não tem valor: o componente não lhe dá um valor por omissão, por isso a instância atribui-lhe um"],
  [/^generic '(.*)' has no value$/, "o genérico '$1' não tem valor"],
  [/^inout port '(.*)' connected to an expression is treated as input$/, "o porto inout '$1', ligado a uma expressão, é tratado como uma entrada"],
  [/^output port '(.*)' of '(.*)' is connected to a non-assignable expression$/, "o porto de saída '$1' de '$2' está ligado a uma expressão que não pode ser atribuída"],
  [/^input port '(.*)' of '(.*)' is not connected$/, "o porto de entrada '$1' de '$2' não está ligado"],
  [/^port '(.*)' of '(.*)' has no bounds of its own, and its actual gives none: connect it to a signal or a slice$/,
    "o porto '$1' de '$2' não tem limites próprios, e o que lhe está ligado não lhe dá nenhuns: ligue-o a um sinal ou a uma fatia de um sinal"],
  [/^too many port connections for '(.*)'$/, "ligações a portos a mais em '$1'"],
  // (Verilog's pullup and pulldown, #11221)
  [/^(.+): '(.*)' is a variable, and only a net can be pulled$/, "$1: '$2' é uma variável, e só uma net pode ter um pull"],
  [/^module (.*): the path delays of its specify block are not simulated$/, 'módulo $1: os atrasos dos caminhos do seu bloco specify não são simulados'],
  [/^(.+): a supply strength is not supported on an array's element$/, '$1: uma força supply não é suportada num elemento de um array'],
  [/^(.+): its terminal is one bit, and this net has (.+)$/, '$1: o seu terminal é de um bit, e esta net tem $2'],
  [/^(.+): an array of (.+), and this net has (.+)$/, '$1: um array de $2, e esta net tem $3'],
  [/^disable: no block or task named '(.*)' is found$/, "disable: não se encontra nenhum bloco ou tarefa com o nome '$1'"],
  [/^too many parameter overrides for '(.*)'$/, "valores de parâmetros a mais para '$1'"],
  [/^\$sscanf does not read '(.*)': it stops there$/, "$$sscanf não lê '$1': para aí"],
  [/^defparam '(.*)': there is no such instance, ignored$/, "defparam '$1': não há nenhuma instância com esse nome, ignorado"],
  [/^defparam '(.*)': in a generate block, it reaches only the instances of that block, ignored$/, "defparam '$1': num bloco generate, só alcança as instâncias desse bloco, ignorado"],
  [/^defparam '(.*)': its value depends on itself$/, "defparam '$1': o seu valor depende dele próprio"],
  [/^'(.*)' is a specparam: the value of a parameter or a localparam cannot use it$/, "'$1' é um specparam: o valor de um parameter ou de um localparam não o pode usar"],
  [/^parameter '(.*)' of '(.*)' is (.+), its value computed at the parameter's (.+) bits; ISE builds (.+), computed at the (.+) bits of the expression$/,
    "o parâmetro '$1' de '$2' é $3, o seu valor calculado com os $4 bits do parâmetro; o ISE constrói $5, calculado com os $6 bits da expressão"],
  [/^defparam: module '(.*)' has no parameter '(.*)'$/, "defparam: o módulo '$1' não tem nenhum parâmetro '$2'"],
  [/^module '(.*)' has no (port|parameter) '(.*)'$/, (m, mod, w, n) => `o módulo '${mod}' não tem nenhum ${w === 'port' ? 'porto' : 'parâmetro'} '${n}'`],
  [/^module\/entity '(.*)' not found \(instance '(.*)'\)$/, "módulo / entidade '$1' não encontrado (instância '$2')"],
  [/^primitive '(.*)': generic '(.*)' is not modelled, ignored$/, "primitiva '$1': o genérico '$2' não está modelado, ignorado"],
  [/^port '(.*)' of '(.*)': the actual is (.*), not a static signal name$/, (m, p, i, w) => `porto '${p}' de '${i}': o que lhe é ligado é ${ACTUAL[w] ?? w}, não o nome estático de um sinal`],
  [/^port '(.*)': the actual has (.*) bits, neither (.*) nor (.*) x (.*)$/, "porto '$1': o que lhe é ligado tem $2 bits, nem $3 nem $4 x $5"],
  // statements (elab-stmt.js)
  [/^event '(.*)' is triggered by -> (.*): it is not assigned another event or null$/, "o evento '$1' é disparado por -> $2: não lhe é atribuído outro evento nem null"],
  [/^'(.*)' is not an event: -> triggers a named event$/, "'$1' não é um evento: -> dispara um evento com nome"],
  [/^'triggered' is a named event's: '(.*)' is not an event$/, "'triggered' é de um evento com nome: '$1' não é um evento"],
  [/^'(.*)' is a variable: use ':='$/, "'$1' é uma variável: use ':='"],
  [/^function assigns signal '(.*)'$/, "a função atribui um valor ao sinal '$1'"],
  // declarations and types (elaborate.js)
  [/^function '(.*)' calls itself and is not automatic: all its calls share its variables, so the circuit may not do as the simulation; declare it automatic$/,
    "a função '$1' chama-se a si própria e não é automatic: todas as suas chamadas partilham as suas variáveis, pelo que o circuito pode não fazer o que a simulação faz; declare-a automatic"],
  [/^task '(.*)' calls itself and is not automatic: all its calls share its variables, so the circuit may not do as the simulation; declare it automatic$/,
    "a tarefa '$1' chama-se a si própria e não é automatic: todas as suas chamadas partilham as suas variáveis, pelo que o circuito pode não fazer o que a simulação faz; declare-a automatic"],
  [/^'(.*)': a static variable of a block or a subprogram is initialized once, before time 0: its initializer must be constant; declare it automatic to initialize it at each entry \(IEEE 1800-2017 6\.21\)$/,
    "'$1': uma variável estática de um bloco ou de um subprograma é inicializada uma só vez, antes do instante 0: o seu valor inicial tem de ser constante; declare-a automatic para a inicializar em cada entrada (IEEE 1800-2017 6.21)"],
  [/^package '(.*)' not found$/, "package '$1' não encontrado"],
  [/^unknown type '(.*)'$/, "tipo '$1' desconhecido"],
  // (the bounds of an array's elements and of a record's fields, elab-bounds.js, #11966)
  [/^a constraint of a record's fields given to '(.*)', which is no record$/, "limites para os campos de um registo dados a '$1', que não é um registo"],
  [/^'(.*)' has no elements to give bounds to: it is a record$/, "'$1' não tem elementos a que dar limites: é um registo"],
  [/^record '(.*)' has no field '(.*)'$/, "o registo '$1' não tem o campo '$2'"],
  [/^a range given to '(.*)', a record: write its fields' bounds, as in (.*)$/, "uma gama dada a '$1', um registo: escreva os limites dos seus campos, como em $2"],
  [/^bounds given to an array that has its own already$/, 'limites dados a um array que já tem os seus'],
  [/^bounds given to an element that is no array$/, 'limites dados a um elemento que não é um array'],
  [/^(.+): a length of (.+) is wanted, and what it is given has (.+)$/, (m, w, n, k) => `${boundedPt(w)}: é preciso um comprimento de ${n}, e o que lhe é dado tem ${k}`],
  [/^(.+): an array of vectors against its value's direction is not supported$/, (m, w) => `${boundedPt(w)}: um array de vetores contra a direção do seu valor não é suportado`],
  [/^(.+) and what it is given have elements of two lengths$/, (m, w) => `${boundedPt(w)} e o que lhe é dado têm elementos de dois comprimentos`],
  [/^the field '(.*)' of '(.*)' has no length here: give it, as in (.*)$/, "o campo '$1' de '$2' não tem aqui comprimento: indique-o, como em $3"],
  [/^the elements of '(.*)' have no length here: give it, as in (.*)$/, "os elementos de '$1' não têm aqui comprimento: indique-o, como em $2"],
  [/^'(.*)' returns no value whose elements' length is known, or values of two lengths: give its result a type with bounds, a subtype$/,
    "'$1' não devolve nenhum valor com elementos de comprimento conhecido, ou devolve valores de dois comprimentos: dê ao resultado um tipo com limites, um subtipo"],
  [/^the elements that an aggregate gives '(.*)' are not of one length$/, "os elementos que um agregado dá a '$1' não têm todos o mesmo comprimento"],
  [/^unconstrained type '(.*)' needs an index range$/, "o tipo sem limites '$1' precisa dos limites do índice"],
  [/^'(.*)' has no range$/, "'$1' não tem limites"],
  [/^cannot assign to '(.*)'$/, "não é possível atribuir um valor a '$1'"],
  [/^'(.*)' redeclared$/, "'$1' declarado de novo"],
  [/^function '(.*)' is declared here and never given a body with these parameters$/, "a função '$1' é declarada aqui e nunca recebe um corpo com estes parâmetros"],
  [/^procedure '(.*)' is declared here and never given a body with these parameters$/, "o procedimento '$1' é declarado aqui e nunca recebe um corpo com estes parâmetros"],
  [/^width mismatch: target is (.*) bits, value is (.*) bits$/, 'larguras diferentes: o destino tem $1 bits, o valor tem $2 bits'],
  // the simulation (interp*.js, simulator.js)
  [/^process '(.*)' loops forever without waiting \(missing wait\/delay\?\)$/, "o processo '$1' repete-se para sempre sem esperar (falta um wait / atraso?)"],
  [/^delta cycle limit \((.*)\) exceeded at (.*): combinational loop\?$/, 'limite de ciclos delta ($1) excedido em $2: ciclo combinatório?'],
  [/^invalid assignment target (.+)$/, 'destino de atribuição $1 inválido'],
  [/^value (.*) out of range (.*) to (.*)$/, 'valor $1 fora dos limites $2 a $3'],
  [/^slice (\S+ \S+ \S+) out of range (\S+ \S+ \S+)$/, 'fatia $1 fora dos limites $2'],
  [/^index (.*) out of range (\S+ \S+ \S+)$/, 'índice $1 fora dos limites $2'],
  [/^cannot assign signal '(.*)' in a constant expression$/, "não é possível atribuir um valor ao sinal '$1' numa expressão constante"],
  [/^writeline to '(.*)', a file opened for reading$/, "writeline para '$1', um ficheiro aberto para leitura"],
  [/^readline from '(.*)', a file opened for writing$/, "readline de '$1', um ficheiro aberto para escrita"],
  [/^readline: file '(.*)' not found in the project$/, "readline: ficheiro '$1' não encontrado no projeto"],
  [/^readline: no line left in '(.*)' \(check endfile\)$/, "readline: não há mais linhas em '$1' (verifique com endfile)"],
  [/^(\S+): no value of the variable's type at the start of the line "(.*)"$/, '$1: nenhum valor do tipo da variável no início da linha "$2"'],
  [/^math_real function (.*) not supported$/, 'a função $1 do math_real não é suportada'],
  [/^recursion too deep in function (.*) \(more than (\d+|\w+) nested calls\)$/, 'recursão demasiado profunda na função $1 (mais de $2 chamadas encaixadas)'],
  [/^recursion too deep in function (.*)$/, 'recursão demasiado profunda na função $1'],
  [/^cannot evaluate node '(.*)'$/, "não é possível avaliar o nó '$1'"],
  [/^cannot execute '(.*)'$/, "não é possível executar '$1'"],
  [/^operator (.*) on (arrays|strings|real values)$/, (m, o, w) => `operador ${o} sobre ${w === 'real values' ? 'valores reais' : w}`],
  [/^unknown operator (.*)$/, 'operador $1 desconhecido'],
  [/^division by zero \(operator (.*)\)$/, 'divisão por zero (operador $1)'],
  [/^function (.*) ended without return$/, 'a função $1 terminou sem return'],
  [/^function (.*) returned nothing$/, 'a função $1 não devolveu nenhum valor'],
];

const STRINGS = new Map([...Object.entries(HDL_PT), ...Object.entries(HDL_SV_PT), ...Object.entries(HDL_SYNTAX_PT), ...Object.entries(HDL_CHECKS_PT)]);
const PATTERNS = [...HDL_SYNTAX_PT_PATTERNS, ...HDL_CHECKS_PT_PATTERNS, ...HDL_PT_PATTERNS, ...HDL_SV_PT_PATTERNS];

/** The Portuguese of a diagnostic's English text; the text itself when it has none (a design's own message). */
export function hdlText(text) {
  const s = STRINGS.get(text);
  if (s !== undefined) return s;
  // (an error of a running process: where it is, after it)
  const at = /^([\s\S]+) \(in ([^"]*\/[^"]*)\)$/.exec(text), said = at && hdlText(at[1]);
  if (at && said !== at[1]) return `${said} (em ${at[2]})`;
  // (a covergroup's new: why it failed, after it)
  const cg = /^new of covergroup '(.*?)'\((.*?)\): ([\s\S]+)$/.exec(text);
  if (cg) return `new do covergroup '${cg[1]}'(${cg[2]}): ${hdlText(cg[3])}`;
  // (a PSL property's monitor that does not read: its error, after it; vhdl/parse-psl.js)
  const psl = /^PSL property not checked by the simulation nor by Verify: ([\s\S]+)$/.exec(text);
  if (psl) return `propriedade PSL não verificada pela simulação nem por Verificar: ${hdlText(psl[1])}`;
  // (the types of VHDL's expressions, #9697)
  const types = vhdlTypeText(text);
  if (types) return types;
  for (const [re, rep] of PATTERNS) if (re.test(text)) return text.replace(re, rep);
  return text;
}
