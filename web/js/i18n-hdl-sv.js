// Portuguese of the elaboration's and the simulator's errors (#9788), SystemVerilog's own: the texts of
// packages/silinx-hdl/src/sv-*.js and rand-solve.js. Looked up by hdlText (web/js/i18n-hdl.js, whose header says how) and by
// nothing else. The language's keywords (class, covergroup, clocking block, bins, constraint, mailbox…) stay as they are.

const TYPES = {
  'a string': 'uma string', 'a queue': 'uma fila', 'a dynamic array': 'um array dinâmico', 'an associative array': 'um array associativo', 'an array': 'um array',
  'a real': 'um real', 'a class handle': 'um handle de uma classe', 'an open array': 'um array aberto', 'an array of arrays': 'um array de arrays',
};
const PLURALS = { strings: 'strings', queues: 'filas', 'dynamic arrays': 'arrays dinâmicos' };
/** A type as a message says it ("a queue", "an array of strings", "a 80-bit value"), in Portuguese. */
function type(en) {
  if (TYPES[en]) return TYPES[en];
  const list = /^an array of (.+)$/.exec(en), wide = /^a (\d+)-bit value$/.exec(en);
  if (list) return `um array de ${PLURALS[list[1]] ?? list[1].replace(/^(\d+)-bit values$/, 'valores de $1 bits')}`;
  return wide ? `um valor de ${wide[1]} bits` : en.replace(/^an? /, 'um ');
}
const count = (n) => (n === 'no' ? 'nenhum argumento' : `${n.replace(' or ', ' ou ')} ${n === '1' ? 'argumento' : 'argumentos'}`);
const takes = (what) => ({ 'no argument': 'não recebe argumentos', 'no arguments': 'não recebe argumentos', 'one argument': 'recebe um argumento', 'at most one argument': 'recebe no máximo um argumento' }[what] ?? `recebe ${what}`);
// (a virtual interface as a message says it: "a virtual interface bus.slave")
const DONE = { read: 'lido', written: 'escrito', driven: 'atribuído', 'waited on': 'esperado' };
const instance = (en) => en.replace(/^the /, 'a ');
const DPI = 'a DPI recebe valores integrais (svBitVecVal * ou svLogicVecVal * acima de 64 bits), real, string e arrays de valores integrais de 64 bits ou menos ou de reais (de tamanho fixo: um array de C; dinâmicos: um array aberto)';
const DPI_TAKES = 'the DPI takes integral values \\(svBitVecVal \\* or svLogicVecVal \\* over 64 bits\\), real, string and arrays of integral values of 64 bits or fewer or reals \\(fixed-size: a C array; dynamic: an open array\\)';
const PATTERN = "um padrão de atribuição '{…}";

export const HDL_SV_PT = {
  // a cast's size (elab-call.js, #11173)
  'the size of a cast is a constant expression': 'o tamanho de uma conversão é uma expressão constante',
  'the size of a cast is a number of bits, 1 or more': 'o tamanho de uma conversão é um número de bits, 1 ou mais',
  // the classes (sv-class.js)
  "'new' is called by 'new(…)', or as super.new(…) in a constructor, not through a handle": "'new' é chamado por 'new(…)', ou como super.new(…) num construtor, não através de um handle",
  'new h copies the object of class handle h': 'new h copia o objeto do handle h de uma classe',
  'new(…) makes an object: assign it to a handle of its class': 'new(…) cria um objeto: atribua-o a um handle da sua classe',
  'a virtual interface is compared with another virtual interface or null, not with a class handle': 'uma virtual interface compara-se com outra virtual interface ou com null, não com um handle de uma classe',
  'null is assigned to a class handle, not to a value': 'null atribui-se a um handle de uma classe, não a um valor',
  '$cast takes two arguments: the destination and the source': '$cast recebe dois argumentos: o destino e a origem',
  '$cast converts a class handle to a handle of another class here': 'aqui, $cast converte um handle de uma classe num handle de outra classe',
  'null handle: copied by new': 'handle null: copiado por new',
  "$cast failed: an unknown value is not one of the enumeration's": '$cast falhou: um valor desconhecido não é um dos da enumeração',
  // the clocking blocks (sv-clocking.js)
  '#1step is an input skew: an output is driven #0 or later': '#1step é um desvio (skew) de entrada: uma saída é atribuída em #0 ou depois',
  'an input skew other than #1step is not supported yet: an input is sampled just before the clocking event':
    'um desvio (skew) de entrada diferente de #1step ainda não é suportado: uma entrada é amostrada imediatamente antes do evento de relógio',
  '##n waits on the default clocking block: declare one (default clocking cb @(posedge clk); … endclocking)':
    '##n espera pelo clocking block por omissão: declare um (default clocking cb @(posedge clk); … endclocking)',
  // the coverage (sv-cover.js)
  'type_option.strobe = 1 (sampling at the end of the time step) is not supported': 'type_option.strobe = 1 (amostrar no fim do passo de tempo) não é suportado',
  'a coverpoint covers an integral value (bit, logic, int…)': 'um coverpoint cobre um valor integral (bit, logic, int…)',
  'a cross crosses two coverpoints or more': 'um cross cruza dois ou mais coverpoints',
  // the processes, semaphores and mailboxes (sv-process.js, sv-mailbox.js)
  'a character of a string is assigned on its own, s[i] = c: not here': 'um carácter de uma string é atribuído sozinho, s[i] = c: não aqui',
  'a character of a string is assigned with =, at once: not with <= nor with a delay': 'um carácter de uma string é atribuído com =, logo: nem com <= nem com um atraso',
  'process has no parameters': 'process não tem parâmetros',
  "semaphore has no parameters: #(…) gives a mailbox its messages' type": 'semaphore não tem parâmetros: #(…) dá a um mailbox o tipo das suas mensagens',
  "mailbox #(T) takes one type, its messages'": 'mailbox #(T) recebe um tipo, o das suas mensagens',
  'a process is not made by new: process::self() gives the running one': 'um process não é criado por new: process::self() dá o que está a correr',
  'a chandle is made by C (a DPI function), not by new: it is null until one gives it': 'um chandle é criado pelo C (uma função da DPI), não por new: é null até uma o dar',
  'process::self() takes no arguments': 'process::self() não recebe argumentos',
  'process::self() is called out of a process': 'process::self() é chamado fora de um processo',
  'a process awaits itself: it would wait forever': 'um processo espera por si próprio: esperaria para sempre',
  // the queues and the arrays (sv-queue.js)
  'new[] makes a dynamic array: assign it to one': 'new[] cria um array dinâmico: atribua-o a um',
  // the randomization (sv-rand.js)
  'foreach in a constraint runs over one dimension: foreach (a[i])': 'foreach numa constraint percorre uma dimensão: foreach (a[i])',
  'a constraint reads an integral value: not a real, a string, a handle or an array': 'uma constraint lê um valor integral: não um real, uma string, um handle ou um array',
  'a constraint reads a value with x or z bits': 'uma constraint lê um valor com bits x ou z',
  'srandom(seed) is a statement: it returns nothing': 'srandom(seed) é uma instrução: não devolve nenhum valor',
  'srandom takes one argument, the seed': 'srandom recebe um argumento, a semente',
  "randomize() returns 1 or 0: use its value (if (!h.randomize()) …, assert (h.randomize())), or void'(h.randomize())":
    "randomize() devolve 1 ou 0: use o seu valor (if (!h.randomize()) …, assert (h.randomize())), ou void'(h.randomize())",
  'randomize(v, …) of chosen variables is not supported: randomize() randomizes the rand properties':
    'randomize(v, …) de variáveis escolhidas não é suportado: randomize() dá valores aleatórios às propriedades rand',
  "std::randomize() returns 1 or 0: use its value, or void'(std::randomize(…))": "std::randomize() devolve 1 ou 0: use o seu valor, ou void'(std::randomize(…))",
  'std::randomize(v, …) takes the variables to randomize': 'std::randomize(v, …) recebe as variáveis a que dar valores aleatórios',
  'std::randomize randomizes variables: give each by its name': 'std::randomize dá valores aleatórios a variáveis: indique cada uma pelo seu nome',
  // the scans (sv-scan.js)
  '$sscanf takes a string, a format and the variables it assigns': '$sscanf recebe uma string, um formato e as variáveis a que atribui valores',
  '$value$plusargs takes a format and the variable it assigns': '$value$plusargs recebe um formato e a variável a que atribui um valor',
  '$test$plusargs takes a string': '$test$plusargs recebe uma string',
};

export const HDL_SV_PT_PATTERNS = [
  // the classes (sv-class.js)
  [/^class '(.*)' extends '(.*)', which is not a class( declared yet)?$/, (m, c, b, yet) => `a classe '${c}' estende '${b}', que não é uma classe${yet ? ' já declarada' : ''}`],
  [/^method '(.*)' is declared twice in class '(.*)'$/, "o método '$1' está declarado duas vezes na classe '$2'"],
  [/^constraint '(.*)' is declared twice in class '(.*)'$/, "a constraint '$1' está declarada duas vezes na classe '$2'"],
  [/^'(.*)' is declared twice in class '(.*)'$/, "'$1' está declarado duas vezes na classe '$2'"],
  [/^the constructor of class '(.*)' is not static$/, "o construtor da classe '$1' não pode ser static"],
  [/^virtual method '(.*)' of class '(.*)' is not static$/, "o método virtual '$1' da classe '$2' não pode ser static"],
  [/^pure virtual method '(.*)' in class '(.*)', which is not virtual$/, "método virtual puro '$1' na classe '$2', que não é virtual"],
  [/^class '(.*)' does not implement pure virtual method '(.*)' of class '(.*)'$/, "a classe '$1' não implementa o método virtual puro '$2' da classe '$3'"],
  [/^extern method '(.*)' of class '(.*)' has no body: write (.*) after the class$/, "o método extern '$1' da classe '$2' não tem corpo: escreva $3 depois da classe"],
  [/^(.*) is not as its extern prototype in class '(.*)' declares it$/, "$1 não é como o seu protótipo extern na classe '$2' o declara"],
  [/^(property|method) (.*) of class '(.*)' is (local|protected): used only in its class( and the classes that extend it)?$/,
    (m, w, n, c, q, ext) => `${w === 'method' ? 'o método' : 'a propriedade'} ${n} da classe '${c}' é ${q}: só se usa na sua classe${ext ? ' e nas classes que a estendem' : ''}`],
  [/^'(.*)' is not a parameterized class: #\(…\) gives a parameterized class's parameters$/, "'$1' não é uma classe com parâmetros: #(…) dá os parâmetros de uma classe com parâmetros"],
  [/^class '(.*)' has (.*) parameter\(s\), given (.*)$/, "a classe '$1' tem $2 parâmetro(s), foram dados $3"],
  [/^class '(.*)' needs a value for its parameter '(.*)': it has no default$/, "a classe '$1' precisa de um valor para o seu parâmetro '$2': não tem valor por omissão"],
  [/^parameter '(.*)' of class '(.*)' is a (type|value): given a (?:type|value)$/,
    (m, p, c, w) => `o parâmetro '${p}' da classe '${c}' é um ${w === 'type' ? 'tipo: foi dado um valor' : 'valor: foi dado um tipo'}`],
  [/^parameter '(.*)' of class '(.*)' takes a constant$/, "o parâmetro '$1' da classe '$2' recebe uma constante"],
  [/^static method '(.*)' uses property '(.*)': it has no object \(this\)$/, "o método static '$1' usa a propriedade '$2': não tem objeto (this)"],
  [/^null has no property '(.*)'$/, "null não tem nenhuma propriedade '$1'"],
  [/^class '(.*)' has no (property|method) '(.*)'$/, (m, c, w, n) => `a classe '${c}' não tem ${w === 'method' ? 'nenhum método' : 'nenhuma propriedade'} '${n}'`],
  [/^(.*) of class '(.*)' takes no argument and is not static$/, "$1 da classe '$2' não recebe argumentos e não pode ser static"],
  [/^pure virtual method '(.*)' of class '(.*)' has no body: called through super$/, "o método virtual puro '$1' da classe '$2' não tem corpo: chamado através de super"],
  [/^pure virtual method '(.*)' of class '(.*)': no class implements it$/, "método virtual puro '$1' da classe '$2': nenhuma classe o implementa"],
  [/^pure virtual method '(.*)' of class '(.*)' called: it has no body$/, "método virtual puro '$1' da classe '$2' chamado: não tem corpo"],
  [/^class '(.*)' is virtual: new makes an object of a class that extends it$/, "a classe '$1' é virtual: new cria um objeto de uma classe que a estende"],
  [/^covergroup '(.*)' is made by new in a method of class '(.*)'$/, "o covergroup '$1' é criado por new num método da classe '$2'"],
  [/^class '(.*)' has no constructor: new takes no arguments$/, "a classe '$1' não tem construtor: new não recebe argumentos"],
  [/^a class handle is compared with == or != to another handle or null, not with '(.*)'$/, "um handle de uma classe compara-se por == ou != com outro handle ou com null, não com '$1'"],
  [/^handles of classes '(.*)' and '(.*)' compared$/, "comparação de handles das classes '$1' e '$2'"],
  [/^property '(.*)' is const: assigned only by its declaration( or its class's constructor)?$/,
    (m, n, c) => `a propriedade '${n}' é const: só recebe um valor na sua declaração${c ? ' ou no construtor da sua classe' : ''}`],
  [/^a handle of class '(.*)' takes a handle of its class or null, not a value$/, "um handle da classe '$1' recebe um handle da sua classe ou null, não um valor"],
  [/^a handle of class '(.*)' is assigned to a handle of its class, not to a value$/, "um handle da classe '$1' atribui-se a um handle da sua classe, não a um valor"],
  [/^a handle of class '(.*)' assigned to one of class '(.*)': \$cast\(dst, src\) converts a handle to a derived class$/,
    "um handle da classe '$1' atribuído a um da classe '$2': $$cast(dst, src) converte um handle para uma classe derivada"],
  [/^a handle of class '(.*)' assigned to one of class '(.*)'$/, "um handle da classe '$1' atribuído a um da classe '$2'"],
  [/^\$cast of a handle of class '(.*)' to class '(.*)': neither derives from the other$/, "$$cast de um handle da classe '$1' para a classe '$2': nenhuma deriva da outra"],
  [/^\$cast failed: the value (.*) is not one of the enumeration's$/, '$$cast falhou: o valor $1 não é um dos da enumeração'],
  [/^\$cast failed: an object of class '(.*)' is not a '(.*)'$/, "$$cast falhou: um objeto da classe '$1' não é um '$2'"],
  [/^class '(.*)' is declared by typedef class but not defined$/, "a classe '$1' está declarada por typedef class mas não está definida"],
  [/^null handle: its virtual method '(.*)' called$/, "handle null: chamado o seu método virtual '$1'"],
  [/^null handle: its property '(.*)' (read|written)$/, (m, n, w) => `handle null: ${w === 'read' ? 'lida' : 'escrita'} a sua propriedade '${n}'`],
  [/^null handle: its (.*) called$/, 'handle null: chamado o seu $1'],
  [/^unknown class operation (.*)$/, 'operação de classes $1 desconhecida'],
  // the clocking blocks (sv-clocking.js)
  [/^default clocking (.*): '(.*)' is not a clocking block$/, "default clocking $1: '$2' não é um clocking block"],
  [/^clocking block (.*): its event is a signal's \(@\(posedge clk\)\)$/, 'clocking block $1: o seu evento é o de um sinal (@(posedge clk))'],
  [/^clocking block (.*): '(.*)' is declared twice$/, "clocking block $1: '$2' está declarado duas vezes"],
  [/^clocking block (.*): '(.*)'( = …)? is not a signal of the module(: name one \(input (.*) = a\))?$/,
    (m, c, n, eq, name, x) => `clocking block ${c}: '${n}'${eq ?? ''} não é um sinal do módulo${name ? `: indique um (input ${x} = a)` : ''}`],
  [/^'(.*)' is not a signal of clocking block (.*)$/, "'$1' não é um sinal do clocking block $2"],
  [/^@\((posedge|negedge) (.*)\): a clocking block is waited on as @\((.*)\)$/, '@($1 $2): espera-se por um clocking block com @($3)'],
  [/^'(.*)' is an input of clocking block (.*): it is read, not driven$/, "'$1' é uma entrada do clocking block $2: lê-se, não se lhe atribui um valor"],
  [/^clocking block (.*)'s output '(.*)' is driven with <= \(a synchronous drive\), not =$/, "a saída '$2' do clocking block $1 é atribuída com <= (uma atribuição síncrona), não com ="],
  [/^clocking block (.*)'s output '(.*)' is driven whole, not a part of it$/, "a saída '$2' do clocking block $1 é atribuída inteira, não uma parte dela"],
  [/^clocking block (.*)'s output '(.*)': its drive's delay is its skew, or ##n before it$/, "saída '$2' do clocking block $1: o atraso da sua atribuição é o seu desvio (skew), ou ##n antes dela"],
  [/^clocking block (.*) is waited on \(@\((.*)\)\), not read$/, 'espera-se pelo clocking block $1 (@($2)), não se lê'],
  [/^clocking block (.*)'s output '(.*)' is driven, not read$/, "a saída '$2' do clocking block $1 é atribuída, não lida"],
  [/^##(.*): a number of cycles, 0 or more$/, '##$1: um número de ciclos, 0 ou mais'],
  // the coverage (sv-cover.js)
  [/^((?:type_)?option\..*) is a string$/, '$1 é uma string'],
  [/^((?:type_)?option\..*) is not supported (\(option\.at_least, .*\))$/, '$1 não é suportada $2'],
  [/^((?:type_)?option\..*) cannot be (.*)$/, '$1 não pode ser $2'],
  [/^bins (.*): a repetition \[\* (.*)\] is of 1 or more$/, 'bins $1: uma repetição [* $2] é de 1 ou mais'],
  [/^bins (.*): more than (.*) transitions, or one of more than (.*) values$/, 'bins $1: mais de $2 transições, ou uma de mais de $3 valores'],
  [/^bins (.*): more than (.*) (transitions|values)$/, (m, b, n, w) => `bins ${b}: mais de ${n} ${w === 'values' ? 'valores' : 'transições'}`],
  [/^bins '(.*)' is declared twice in (coverpoint|cross) '(.*)'$/, "bins '$1' está declarado duas vezes no $2 '$3'"],
  [/^bins (.*) = default: one bin, not an array$/, 'bins $1 = default: um só bin, não um array'],
  [/^wildcard bins (.*): of values, not transitions$/, 'wildcard bins $1: de valores, não de transições'],
  [/^bins (.*) of transitions: write (.*) \(one bin per transition\) or one bin$/, 'bins $1 de transições: escreva $2 (um bin por transição) ou um só bin'],
  [/^wildcard bins (.*): one bin, not an array$/, 'wildcard bins $1: um só bin, não um array'],
  [/^bins (.*): at least one bin$/, 'bins $1: pelo menos um bin'],
  [/^a coverpoint of (.*) bits: at most 64$/, 'um coverpoint de $1 bits: no máximo 64'],
  [/^cross (.*): (.*) bins, more than (.*)$/, 'cross $1: $2 bins, mais de $3'],
  [/^binsof\((.*)\): '(.*)' is not a coverpoint of cross '(.*)'$/, "binsof($1): '$2' não é um coverpoint do cross '$3'"],
  [/^binsof\((.*)\): coverpoint '(.*)' has no bins '(.*)'$/, "binsof($1): o coverpoint '$2' não tem bins '$3'"],
  [/^a covergroup's argument '(.*)' is an input$/, "o argumento '$1' de um covergroup é uma entrada"],
  [/^(cross|coverpoint) '(.*)' is declared twice in covergroup '(.*)'$/, "o $1 '$2' está declarado duas vezes no covergroup '$3'"],
  [/^cross '(.*)': '(.*)' is a cross, not a coverpoint$/, "cross '$1': '$2' é um cross, não um coverpoint"],
  [/^coverpoint '(.*)': bins (.*) and (.*) overlap \(option\.detect_overlap\)$/, "coverpoint '$1': os bins $2 e $3 sobrepõem-se (option.detect_overlap)"],
  [/^(.*)\(\) takes no argument here$/, '$1() não recebe argumentos aqui'],
  [/^(.*)\(\) is a statement: it returns nothing$/, '$1() é uma instrução: não devolve nenhum valor'],
  [/^(.*)\(\) returns the coverage, a real: use its value$/, '$1() devolve a cobertura, um real: use o seu valor'],
  [/^illegal bin (.*) of coverpoint (.*) in covergroup (.*) hit at (.*): values? (.*)$/,
    (m, b, p, g, at, v) => `bin ilegal ${b} do coverpoint ${p} do covergroup ${g} atingido em ${at}: ${v.includes(' => ') ? 'valores' : 'valor'} ${v}`],
  [/^illegal bin (.*) of cross (.*) in covergroup (.*) hit at (.*): bins (.*)$/, 'bin ilegal $1 do cross $2 do covergroup $3 atingido em $4: bins $5'],
  // the DPI (sv-dpi.js)
  [new RegExp(`^(.*): its argument '(.*)' is (.*): ${DPI_TAKES}$`), (m, f, a, k) => `${f}: o seu argumento '${a}' é ${type(k)}: ${DPI}`],
  [new RegExp(`^(.*): its argument is (.*): ${DPI_TAKES}$`), (m, f, k) => `${f}: o seu argumento é ${type(k)}: ${DPI}`],
  [new RegExp(`^(.*): it returns (.*): ${DPI_TAKES}$`), (m, f, k) => `${f}: devolve ${type(k)}: ${DPI}`],
  [/^(.*): it returns (.*): the DPI returns integral values of 64 bits or fewer, real and string \(a wider value or an array: an output argument\)$/,
    (m, f, k) => `${f}: devolve ${type(k)}: a DPI devolve valores integrais de 64 bits ou menos, real e string (um valor mais largo ou um array: um argumento de saída)`],
  [/^(.*): no function (.*) where the import is declared \(export a function of the module or the file that imports\)$/,
    '$1: não há nenhuma função $2 onde o import está declarado (exporte uma função do módulo ou do ficheiro que importa)'],
  [/^(.*): (.*) is a task: C calls SystemVerilog functions \(a task may wait, a C function cannot\)$/,
    '$1: $2 é uma tarefa: o C chama funções de SystemVerilog (uma tarefa pode esperar, uma função de C não)'],
  [/^(.*): its (output|inout) argument '(.*)' is not supported: C gets the function's result$/,
    (m, f, d, a) => `${f}: o seu argumento ${d === 'output' ? 'de saída' : 'inout'} '${a}' não é suportado: o C recebe o resultado da função`],
  [/^(.*): no C file of the project defines (.*)\(\) \(the DPI runs the project's C files on Silinx's C interpreter\)$/,
    '$1: nenhum ficheiro C do projeto define $2() (a DPI corre os ficheiros C do projeto no interpretador de C do Silinx)'],
  [/^(.*): a chandle passed to the project's C or returned by it is not supported yet$/, '$1: um chandle passado ao C do projeto ou devolvido por ele ainda não é suportado'],
  // the methods of the enumerations, the queues, the arrays and the strings (sv-enum.js, sv-queue.js, sv-string.js)
  [/^'(.*)' is not a method of an enumeration (\(.*\))$/, "'$1' não é um método de uma enumeração $2"],
  [/^'(.*)' is not a method of (.*?) \((.*); the array methods: (.*)\)$/, (m, n, k, l, a) => `'${n}' não é um método de ${type(k)} (${l}; os métodos dos arrays: ${a})`],
  [/^'(.*)' is not a method of (an associative array|a string) (\(.*\))$/, (m, n, k, l) => `'${n}' não é um método de ${type(k)} ${l}`],
  [/^an enumeration's (.*)\(\) takes (.*)$/, (m, f, a) => `o ${f}() de uma enumeração ${takes(a)}`],
  [/^(an? .*?)'s (.*)\(\) takes the name of its iterator, or no argument$/, (m, k, f) => `o ${f}() de ${type(k)} recebe o nome do seu iterador, ou nenhum argumento`],
  [/^(an? .*?)'s (.*)\(\) takes (.*) arguments?$/, (m, k, f, n) => `o ${f}() de ${type(k)} recebe ${count(n)}`],
  [/^an associative array has no (.*)\(\): its keys keep it in order$/, 'um array associativo não tem $1(): as suas chaves mantêm-no ordenado'],
  [/^(.*)\(\) takes no 'with' clause$/, "$1() não recebe uma cláusula 'with'"],
  [/^(.*)\(\) needs a 'with \(…\)' clause: the elements it looks for$/, "$1() precisa de uma cláusula 'with (…)': os elementos que procura"],
  [/^new\[(.*)\]: a dynamic array's size is 0 or more$/, 'new[$1]: o tamanho de um array dinâmico é 0 ou mais'],
  [/^(.*)\(\) of elements that are not numbers$/, '$1() de elementos que não são números'],
  // the processes, semaphores and mailboxes (sv-process.js, sv-mailbox.js)
  [/^a process's (.*)\(\) is not supported yet$/, 'o $1() de um process ainda não é suportado'],
  [/^process's (.*) returns nothing: call it as a statement$/, 'o $1 de process não devolve nenhum valor: chame-o como uma instrução'],
  [/^(.*)'s (.*) is a task \(it (may wait|waits)\): call it as a statement$/, (m, k, f, w) => `o ${f} de ${k} é uma tarefa (${w === 'waits' ? 'espera' : 'pode esperar'}): chame-o como uma instrução`],
  [/^(.*)'s (.*) takes (no arguments?|one argument|at most one argument)$/, (m, k, f, a) => `o ${f} de ${k} ${takes(a)}`],
  [/^(.*)'s messages are (.*): (.*) is given a string$/, 'as mensagens de $1 são $2: foi dada uma string a $3'],
  [/^(.*)'s messages are (.*): (.*) takes a variable of that type$/, 'as mensagens de $1 são $2: $3 recebe uma variável desse tipo'],
  [/^a (.*) is not copied by new$/, 'um $1 não é copiado por new'],
  [/^new of a (.*) takes at most one argument: its (bound|keys)$/, (m, k, w) => `new de um ${k} recebe no máximo um argumento: ${w === 'bound' ? 'o seu limite' : 'as suas chaves'}`],
  [/^(.*) has no method '(.*)'$/, "$1 não tem nenhum método '$2'"],
  [/^a mailbox's bound is 0 \(none\) or more, not (.*)$/, 'o limite de um mailbox é 0 (nenhum) ou mais, não $1'],
  [/^set_randstate is given '(.*)', not a state get_randstate gave$/, "set_randstate recebeu '$1', não um estado dado por get_randstate"],
  // the assignment patterns (sv-pattern.js)
  [/^an assignment pattern '\{…\} has one default: at most$/, `${PATTERN} tem no máximo um default`],
  [/^an assignment pattern '\{…\} is either positional or keyed: not both$/, `${PATTERN} é por posição ou por chaves: não as duas coisas`],
  [/^an assignment pattern '\{…\} of (a dynamic array|a queue) lists its elements: no keys$/, (m, k) => `${PATTERN} de ${type(k)} lista os seus elementos: sem chaves`],
  [/^an assignment pattern '\{…\} of an associative array lists its entries, key: value$/, `${PATTERN} de um array associativo lista as suas entradas, chave: valor`],
  [/^an assignment pattern '\{…\} of (a struct|an array) of (.*) (field|element)(s?) lists (.*)$/,
    (m, k, n, w, s, l) => `${PATTERN} de ${k === 'a struct' ? 'uma struct' : 'um array'} de ${n} ${w === 'field' ? 'campo' : 'elemento'}${s} lista ${l}`],
  [/^an assignment pattern '\{…\}: the struct has no field '(.*)'$/, `${PATTERN}: a struct não tem nenhum campo '$1'`],
  [/^an assignment pattern '\{…\} takes its target's type: a queue's, a dynamic or associative array's, a struct's or a fixed array's$/,
    `${PATTERN} recebe o tipo do seu destino: uma fila, um array dinâmico ou associativo, uma struct ou um array de tamanho fixo`],
  // the randomization (sv-rand.js, rand-solve.js)
  [/^rand property '(.*)' of class '(.*)': only an integral one \(bit, logic, int…\) is randomized$/, "propriedade rand '$1' da classe '$2': só uma integral (bit, logic, int…) recebe valores aleatórios"],
  [/^randc property '(.*)' of class '(.*)': at most (.*) bits \((.*)\)$/, "propriedade randc '$1' da classe '$2': no máximo $3 bits ($4)"],
  [/^solve … before names random properties: '(.*)' is not one$/, "solve … before indica propriedades aleatórias: '$1' não é uma"],
  [/^foreach in a constraint runs over a queue or a dynamic array: '(.*)' is not one$/, "foreach numa constraint percorre uma fila ou um array dinâmico: '$1' não é nenhum dos dois"],
  [/^unsupported constraint '(.*)'$/, "constraint '$1' não suportada"],
  [/^a constraint on a random property: '(.*)' is not supported \(relations, arithmetic, logic, \?:, inside, a constant bit\)$/,
    "uma constraint sobre uma propriedade aleatória: '$1' não é suportado (relações, aritmética, lógica, ?:, inside, um bit constante)"],
  [/^a dist is a constraint of its own, not inside if or -> \((.*)\)$/, 'um dist é uma constraint própria, não dentro de um if ou de -> ($1)'],
  [/^a soft constraint inside if or -> is not supported: write it at the block's top \((.*)\)$/, 'uma constraint soft dentro de um if ou de -> não é suportada: escreva-a no nível de topo do bloco ($1)'],
  [/^'(.*)' is not a (random property|constraint) of class '(.*)'$/, (m, n, w, c) => `'${n}' não é uma ${w === 'constraint' ? w : 'propriedade aleatória'} da classe '${c}'`],
  [/^(.*)\(\) as a value is one (random property|constraint)'s: (.*), 1 or 0$/, (m, f, w, h) => `${f}() como valor é o de uma ${w === 'constraint' ? w : 'propriedade aleatória'}: ${h}, 1 ou 0`],
  [/^(.*)\(on\) takes one argument: 0 turns it off, 1 on$/, '$1(on) recebe um argumento: 0 desliga, 1 liga'],
  [/^std::randomize: '(.*)' is not integral \(bit, logic, int…\)$/, "std::randomize: '$1' não é integral (bit, logic, int…)"],
  [/^(?:randomize\(\) of class '(.*?)'|(std::.*?)) failed at (.*?): (.*)$/, (m, c, std, at, why) => `${std ?? `randomize() da classe '${c}'`} falhou em ${at}: ${unsolved(why)}`],
  // the streaming concatenations (sv-stream.js)
  [/^a streaming concatenation (\{.*\}) holds vectors, strings and arrays of them, not (.*)$/, (m, w, k) => `uma concatenação de streaming ${w} contém vetores, strings e arrays deles, não ${type(k)}`],
  [/^'(.*)' is not a slice size of a streaming concatenation: a number or a type of fixed width$/, "'$1' não é um tamanho de fatia de uma concatenação de streaming: um número ou um tipo de largura fixa"],
  [/^a streaming concatenation's slice size is a positive constant, not (.*)$/, 'o tamanho de fatia de uma concatenação de streaming é uma constante positiva, não $1'],
  [/^a streaming concatenation (\{.*\}) of a size set as it runs is assigned to a vector, a queue, a dynamic array or a string$/,
    'uma concatenação de streaming $1 de tamanho definido durante a simulação atribui-se a um vetor, a uma fila, a um array dinâmico ou a uma string'],
  [/^a streaming concatenation's (.*) bits do not fit its (.*)-bit target$/, 'os $1 bits de uma concatenação de streaming não cabem no seu destino de $2 bits'],
  [/^a streaming concatenation (\{.*\}) is assigned with =, not <=$/, 'a uma concatenação de streaming $1 atribui-se um valor com =, não com <='],
  [/^a streaming concatenation (\{.*\}) is assigned vectors, strings and arrays of them, not (.*)$/, (m, w, k) => `a uma concatenação de streaming ${w} atribuem-se vetores, strings e arrays deles, não ${type(k)}`],
  [/^a streaming concatenation's source has (.*) bits: its targets take (.*)$/, 'a origem de uma concatenação de streaming tem $1 bits: os seus destinos recebem $2'],
  // the virtual interfaces (sv-vif.js)
  [/^(?:interface (.*)'s '(.*)'|a (virtual interface .*)) assigned to a value: assign it to a virtual interface \((.*)\), or use one of its signals \((.*)\.<signal>\)$/,
    (m, i, inst, v, decl, s) => `${v ? `uma ${v} atribuída` : `'${inst}' da interface ${i} atribuído`} a um valor: atribua-${v ? 'a' : 'o'} a uma virtual interface (${decl}), ou use um dos seus sinais (${s}.<sinal>)`],
  [/^a (virtual interface .*) takes an instance of interface (.*), another virtual interface of it or null, not a value$/, 'uma $1 recebe uma instância da interface $2, outra virtual interface dela ou null, não um valor'],
  [/^a (virtual interface .*) takes an instance of interface (.*), not of interface (.*)$/, 'uma $1 recebe uma instância da interface $2, não da interface $3'],
  [/^a (virtual interface .*) takes an instance with (signal|clocking block) (.*): (.*) has none$/,
    (m, v, w, n, i) => `uma ${v} recebe uma instância com o ${w === 'signal' ? 'sinal' : w} ${n}: ${instance(i)} não o tem`],
  [/^'(.*)' is not a signal of (?:modport (.*) of )?interface (.*)$/, (m, n, p, i) => `'${n}' não é um sinal ${p ? `do modport ${p} ` : ''}da interface ${i}`],
  [/^null virtual interface: its (signal|clocking block) '(.*)' (read|written|driven|waited on)$/,
    (m, w, n, d) => `virtual interface null: ${DONE[d]} o seu ${w === 'signal' ? 'sinal' : w} '${n}'`],
];

// why a randomize() failed (rand-solve.js), the constraints' own text in quotes as it is
function unsolved(why) {
  return why.replace(/ cannot all be met$/, ' não podem ser todas cumpridas')
    .replace(/^("[\s\S]*") is never met$/, '$1 nunca é cumprida')
    .replace(/^no values of (.*?) found that meet ([\s\S]*) \((\d+) attempts: they may conflict\)$/, 'não foram encontrados valores de $1 que cumpram $2 ($3 tentativas: podem estar em conflito)')
    .replace(/^randc (.*): at most (\d+) bits \((\d+)\)$/, 'randc $1: no máximo $2 bits ($3)')
    .replace(/^a constraint reads a value with x or z bits$/, HDL_SV_PT['a constraint reads a value with x or z bits']);
}
