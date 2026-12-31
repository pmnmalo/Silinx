// Portuguese of the parsers' syntax errors and warnings (#9995), VHDL's and Verilog's: the texts of
// packages/silinx-hdl/src/vhdl and packages/silinx-hdl/src/verilog, and the library's (a module defined twice, an architecture
// with no entity…). Part of the diagnostics' dictionary (web/js/i18n-hdl.js, which loads it with the language, never in
// English). Names, numbers and the languages' keywords and symbols stay as they are. test/i18n-hdl-syntax.test.js reads the
// texts from the code: a new one with no Portuguese fails.

// what the text has where another thing is expected (VHDL's describe(), Verilog's token)
const found = (x) => ({ 'end of file': 'o fim do ficheiro', "'eof'": 'o fim do ficheiro', 'bit-string literal': 'um literal de bits (bit string)' }[x] ?? x);
const unexpected = (x) => `${found(x).replace(/^(?:o|um) /, '')} inesperado`;
// what a VHDL name is of
const NAMED = { identifier: 'um identificador', 'enumeration literal': 'um literal de enumeração', 'a name': 'um nome', expression: 'uma expressão',
  "name after '.'": "um nome depois de '.'", 'type name': 'o nome de um tipo', 'field name': 'o nome de um campo', 'subtype name': 'o nome de um subtipo', 'entity name': 'o nome de uma entidade',
  'component name': 'o nome de um componente', 'instance label': 'a etiqueta de uma instância', 'package name': 'o nome de um package', 'architecture name': 'o nome de uma arquitetura',
  'subprogram name': 'o nome de um subprograma', 'library name': 'o nome de uma biblioteca', 'configuration name': 'o nome de uma configuração',
  'attribute name': 'o nome de um atributo', 'alias name': 'o nome de um alias', 'loop parameter': 'o parâmetro do ciclo', 'generate parameter': 'o parâmetro do generate' };
// what a VHDL declaration or a labelled statement is: [its article, its name]
const KIND = { block: ['do', 'bloco'], process: ['do', 'processo'], generate: ['do', 'generate'], instance: ['da', 'instância'], assertion: ['da', 'asserção'],
  'procedure call': ['da', 'chamada de um procedimento'], assignment: ['da', 'atribuição'], signal: ['do', 'sinal'], 'shared variable': ['da', 'variável partilhada'],
  variable: ['da', 'variável'], constant: ['da', 'constante'], file: ['do', 'ficheiro'], alias: ['do', 'alias'], function: ['da', 'função'], procedure: ['do', 'procedimento'],
  type: ['do', 'tipo'], 'enumeration literal': ['do', 'literal de enumeração'], generic: ['do', 'genérico'], port: ['do', 'porto'], parameter: ['do', 'parâmetro'],
  'generate parameter': ['do', 'parâmetro do generate'], component: ['do', 'componente'], label: ['da', 'etiqueta'] };
const ofKind = (k) => (KIND[k] ?? ['de', k]).join(' ');
const theKind = (k) => { const [a, n] = KIND[k] ?? ['do', k]; return `${a.slice(1)} ${n}`; };
const where = (line, file) => (line ? ` (linha ${line}${file ? ` de ${file}` : ''})` : '');
const PLACE = { 'concurrent statement part': 'na parte das instruções concorrentes', 'declarative part': 'na parte das declarações',
  'sequential statement': 'numa instrução sequencial', 'design-unit level': 'fora das unidades do projeto (entity, architecture, package…)',
  expression: 'numa expressão', 'module body': 'no corpo do módulo' };
// why a number literal is wrong (Verilog's; VHDL's bit strings have their own)
const DIGIT = { octal: 'octal', binary: 'binário', hexadecimal: 'hexadecimal', decimal: 'decimal' };
const badNumber = (why) => (why === 'no digits' ? 'sem algarismos'
  : why === 'x, z or ? in a decimal number must be its only digit' ? 'x, z ou ? num número decimal tem de ser o seu único algarismo'
    : why.replace(/^'(.*)' is not an? (\w+) digit$/, (m, c, b) => `'${c}' não é um algarismo ${DIGIT[b] ?? b}`));
// a property's part the simulation does not check (parser-assert.js, parse-psl.js)
const SKIPPED = [
  [/^a concurrent (\w+) that is not '(.*)'$/, "um $1 concorrente que não é '$2'"],
  [/^(\w+ property) clocked by something other than one clock edge$/, '$1 com um relógio que não é um só flanco'],
  [/^(\w+ property) with 'disable' not followed by 'iff'$/, "$1 com 'disable' sem 'iff' a seguir"],
  [/^(\w+ property) with a sequence or a sampled-value function$/, '$1 com uma sequência ou uma função de valores amostrados'],
  [/^(\w+ property) with \|=> and no clocking event \((.*)\)$/, '$1 com |=> e sem evento de relógio ($2)'],
  [/^(\w+ property) with s_eventually \(a fairness assumption\)$/, '$1 com s_eventually (uma hipótese de equidade)'],
  [/^(\w+ property) with s_eventually and no clocking event \((.*)\)$/, '$1 com s_eventually e sem evento de relógio ($2)'],
  [/^(\w+ property) with s_eventually and a pass or else action$/, '$1 com s_eventually e uma ação de sucesso ou de else'],
  [/^PSL property other than (.*)$/, 'propriedade PSL diferente de $1'],
  [/^PSL property with no clock \((.*)\)$/, 'propriedade PSL sem relógio ($1)'],
  [/^PSL property (.*) with no antecedent$/, 'propriedade PSL $1 sem antecedente'],
];
const skipped = (why) => { for (const [re, rep] of SKIPPED) if (re.test(why)) return why.replace(re, rep); return why; };
const NOT_CHECKED = 'não verificada pela simulação nem por Verificar';

export const HDL_SYNTAX_PT = {
  'a package has no ports: they are declared in a module': 'um package não tem portos: declaram-se num módulo',
  // Verilog's preprocessor and tokens (verilog/lexer.js)
  '`elsif without `ifdef': '`elsif sem `ifdef', '`else without `ifdef': '`else sem `ifdef', '`endif without `ifdef': '`endif sem `ifdef', 'missing `endif': 'falta `endif',
  'bad `define': '`define inválido', 'bad `timescale': '`timescale inválido', 'bad `include': '`include inválido',
  '`include nested too deeply': '`include com demasiados níveis de encaixe',
  'bad number literal': 'literal numérico inválido', 'unterminated string': 'string por terminar',
  // SystemVerilog's covergroups (verilog/parser-cover.js, parser.js, parser-refuse.js)
  "a covergroup's ref arguments are not supported yet: pass the value (an input argument), or name the variable in the covergroup":
    'os argumentos ref de um covergroup ainda não são suportados: passe o valor (um argumento input), ou use o nome da variável no covergroup',
  "a covergroup sampled at a block event (@@) is not supported: give it a signal's event": 'um covergroup amostrado num evento de um bloco (@@) não é suportado: dê-lhe o evento de um sinal',
  "expected 'function sample(…)' after 'with'": "esperava-se 'function sample(…)' depois de 'with'",
  "a cross's functions are not supported: select its bins with binsof": 'as funções de um cross não são suportadas: selecione os seus bins com binsof',
  'an array of cross bins is not supported: one bin per select': 'um array de bins de um cross não é suportado: um bin por seleção',
  'default sequence bins are not supported': 'os bins default sequence não são suportados',
  "a bins' with (…) filter is not supported: list the values": 'o filtro with (…) de um bins não é suportado: indique os valores um a um',
  "a class's covergroup sampled at an event is not supported yet: call its sample()": 'o covergroup de uma classe amostrado num evento ainda não é suportado: chame o seu sample()',
  'a covergroup outside a module has no sampling event: call its sample()': 'um covergroup fora de um módulo não tem evento de amostragem: chame o seu sample()',
  "SystemVerilog's covergroups are not loaded yet: check the design again": 'os covergroups do SystemVerilog ainda não estão carregados: verifique o projeto outra vez',
  "SystemVerilog's classes are not loaded yet: check the design again": 'as classes do SystemVerilog ainda não estão carregadas: verifique o projeto outra vez',
  "SystemVerilog's interfaces are not loaded yet: check the design again": 'as interfaces do SystemVerilog ainda não estão carregadas: verifique o projeto outra vez',
  // Verilog's expressions, items and statements (verilog/parser*.js)
  'a positional argument after a named one: the positional ones come first': 'um argumento por posição depois de um por nome: os por posição vêm primeiro',
  'generate loop step must assign the loop variable': 'o passo do ciclo generate tem de atribuir um valor à variável do ciclo',
  'expected loop step assignment': 'esperava-se a atribuição do passo do ciclo',
  'an exported task (export "DPI-C" task) is not supported: C calls SystemVerilog functions (a task may wait, a C function cannot)':
    'uma tarefa exportada (export "DPI-C" task) não é suportada: o C chama funções do SystemVerilog (uma tarefa pode esperar, uma função de C não)',
  'a global clocking block is not supported yet: declare a clocking block (clocking cb @(posedge clk); … endclocking)':
    'um bloco global clocking ainda não é suportado: declare um bloco clocking (clocking cb @(posedge clk); … endclocking)',
  "expected 'before' in solve … before …": "esperava-se 'before' em solve … before …",
  "expected ':=' or ':/' after a dist's value": "esperava-se ':=' ou ':/' depois de um valor de um dist",
  'wait_order is not supported: wait for each event in turn, @(a); @(b);': 'wait_order não é suportado: espere por cada evento à vez, @(a); @(b);',
  'expected a call': 'esperava-se uma chamada',
  'intra-assignment event control is not supported': 'o controlo por eventos dentro de uma atribuição não é suportado',
  'tagged unions are not supported': 'as uniões tagged não são suportadas',
  'an enum name range needs integer literals': 'a gama de nomes de um enum precisa de literais inteiros',
  // VHDL's tokens (vhdl/lexer.js)
  'invalid decimal bit-string literal': 'literal de bits decimal inválido', 'unterminated block comment': 'comentário de bloco por terminar',
  'unterminated extended identifier': 'identificador estendido por terminar', 'malformed based literal': 'literal com base mal formado',
  'unterminated string literal': 'literal string por terminar',
  // VHDL's statements, declarations and expressions (vhdl/parse*.js)
  'block generics/ports are not supported': 'os genéricos / portos de um bloco não são suportados',
  'configuration instantiation is not supported: name the entity and its architecture': 'a instanciação de uma configuração não é suportada: indique a entidade e a sua arquitetura',
  "'use open' is not supported": "'use open' não é suportado",
  "'use configuration' is not supported: name the entity and its architecture": "'use configuration' não é suportado: indique a entidade e a sua arquitetura",
  "a configuration's generic map or port map is not supported: write it in the instance": "o 'generic map' ou 'port map' de uma configuração não é suportado: escreva-o na instância",
  'unsupported formal in association': 'formal não suportado numa associação',
  'multi-element waveform in conditional assignment: only the first element is used': 'forma de onda com vários elementos numa atribuição condicional: só o primeiro elemento é usado',
  'unsupported alias declaration (ignored)': 'declaração de alias não suportada (ignorada)',
  'subprogram instantiation is not supported': 'a instanciação de subprogramas não é suportada',
  'allocators (new) are not supported': 'a reserva de memória (new) não é suportada',
  "expected '=>' in aggregate": "esperava-se '=>' num agregado",
  "expected attribute name after '": "esperava-se o nome de um atributo depois de '",
  "expected name after '.'": "esperava-se um nome depois de '.'",
  'a slice takes exactly one range': 'uma fatia tem exatamente uma gama de índices',
  'multiple indices on a chained name are not supported': 'vários índices num nome encadeado não são suportados',
  'block statements are not allowed in sequential code': 'as instruções block não são permitidas em código sequencial',
  'force/release are not supported; treated as a plain assignment': 'force / release não são suportados; tratados como uma atribuição simples',
  'aggregate assignment targets with choices are not supported': 'os agregados com escolhas como destino de uma atribuição não são suportados',
  'invalid procedure call': 'chamada de procedimento inválida',
  "non-constant severity level; using 'error'": "nível de severity não constante; é usado 'error'",
  'unterminated configuration declaration': 'declaração de configuração por terminar',
  'entity statement part is ignored': 'a parte das instruções da entidade é ignorada',
  'generic types / subprograms / packages are not supported': 'os tipos / subprogramas / packages genéricos não são suportados',
  'package instantiation is not supported': 'a instanciação de packages não é suportada',
  'package generics are not supported': 'os genéricos de um package não são suportados',
};

export const HDL_SYNTAX_PT_PATTERNS = [
  // what both parsers say
  [/^expected ';' after ([\s\S]*)$/, "esperava-se ';' depois de $1"],
  [/^expected '<=', ':=' or ';' but found ([\s\S]*)$/, (m, x) => `esperava-se '<=', ':=' ou ';' mas encontrou-se ${found(x)}`],
  [/^expected 'function' or 'task' after (\w+ ".*?") but found ([\s\S]*)$/, (m, w, x) => `esperava-se 'function' ou 'task' depois de ${w} mas encontrou-se ${found(x)}`],
  [/^expected 'coverpoint', 'cross' or 'option' in a covergroup but found ([\s\S]*)$/, (m, x) => `esperava-se 'coverpoint', 'cross' ou 'option' num covergroup mas encontrou-se ${found(x)}`],
  [/^expected bins, ignore_bins or illegal_bins but found ([\s\S]*)$/, (m, x) => `esperava-se bins, ignore_bins ou illegal_bins mas encontrou-se ${found(x)}`],
  [/^expected binsof\(…\) in a cross's bins but found ([\s\S]*)$/, (m, x) => `esperava-se binsof(…) nos bins de um cross mas encontrou-se ${found(x)}`],
  [/^expected ('.+?') but found ([\s\S]*)$/, (m, w, x) => `esperava-se ${w} mas encontrou-se ${found(x)}`],
  // (only the names VHDL's and Verilog's parsers say: a C or Python file's error is another's)
  [new RegExp(`^expected (${Object.keys(NAMED).map((k) => k.replace('.', '\\.')).join('|')}) but found ([\\s\\S]*)$`), (m, w, x) => `esperava-se ${NAMED[w]} mas encontrou-se ${found(x)}`],
  [/^expected ('\w+')$/, 'esperava-se $1'],
  [/^unexpected character '([\s\S]*)'$/, "carácter '$1' inesperado"],
  [/^unexpected ('.*') outside module$/, (m, x) => `${unexpected(x)} fora de um módulo`],
  [/^unexpected ('.*') in class ('.*')$/, (m, x, c) => `${unexpected(x)} na classe ${c}`],
  [/^unexpected ([\s\S]*) (?:in|at) (concurrent statement part|declarative part|sequential statement|design-unit level|expression|module body)$/, (m, x, p) => `${unexpected(x)} ${PLACE[p]}`],
  // Verilog's pullup and pulldown (verilog/parser-items.js, #11221)
  [/^(\w+) has one terminal$/, '$1 tem um só terminal'],
  [/^(\w+) has no delay$/, '$1 não tem atraso'],
  [/^(\w+): its strength must have one of (\w+): (.*)$/, '$1: a sua força tem de ter uma de $2: $3'],
  // Verilog's preprocessor and tokens (verilog/lexer.js)
  [/^`include file '(.*)' not found in the project$/, "ficheiro '$1' do `include não encontrado no projeto"],
  [/^macro `(\S+) expects (\d+) argument\(s\)$/, 'a macro `$1 precisa de $2 argumento(s)'],
  [/^macro `(\S+) expands too deeply \(more than (\d+) nested expansions\)$/, 'a macro `$1 expande-se com demasiados níveis (mais de $2 expansões encaixadas)'],
  [/^macro `(\S+): the macros' expansions exceed (\d+) characters$/, 'macro `$1: as expansões das macros passam de $2 caracteres'],
  [/^undefined macro `(\S+)$/, 'macro `$1 não definida'],
  [/^bad number literal (\S*): (.*)$/, (m, n, why) => `literal numérico ${n} inválido: ${badNumber(why)}`],
  // assertions (verilog/parser-assert.js, vhdl/parse-psl.js)
  [/^(.*): not checked by the simulation nor by Verify$/, (m, why) => `${skipped(why)}: ${NOT_CHECKED}`],
  // SystemVerilog's covergroups, DPI, clocking blocks, classes (verilog/parser-cover.js, parser-refuse.js)
  [/^a covergroup's function is sample\(…\), not (.*)\(…\)$/, 'a função de um covergroup é sample(…), não $1(…)'],
  [/^a cross bins' (\w+) is not supported: select its bins with binsof … intersect$/, 'o $1 dos bins de um cross não é suportado: selecione os seus bins com binsof … intersect'],
  [/^a transition's \[(.*) …\] repetition is not supported: write \[\* n\] \(consecutive\)$/, 'a repetição [$1 …] de uma transição não é suportada: escreva [* n] (consecutiva)'],
  [/^a clocking block's edge skew \((.*)\) is not supported yet: give a delay \(#2\) or none$/, 'o desvio por flanco ($1) de um bloco clocking ainda não é suportado: dê um atraso (#2) ou nenhum'],
  [/^'(.*)' in a clocking block: it holds its signals \(input, output, inout\) and their default skews$/, "'$1' num bloco clocking: este tem os seus sinais (input, output, inout) e os desvios por omissão destes"],
  [/^'(.*)' is not an interface: a virtual interface names one \((.*)\)$/, "'$1' não é uma interface: uma virtual interface tem o nome de uma ($2)"],
  [/^'(.*)' (declares a class's random property|declares a class's random-cyclic property|is a constraint block of a class): declare it in a class, whose randomize\(\) gives its random properties values$/,
    (m, w, k) => `'${w}' ${k.startsWith('is') ? 'é um bloco de restrições de uma classe' : `declara uma propriedade aleatória${k.includes('cyclic') ? ' cíclica' : ''} de uma classe`}: declare-o numa classe, cujo randomize() dá valores às suas propriedades aleatórias`],
  [/^'(.*)': (a SystemC function imported|a function exported to SystemC) \(Silinx imports C functions: import "DPI-C"\), of SystemVerilog's verification language, which Silinx does not support: it simulates and synthesizes the design constructs \((.*)\); write a test bench as a module with initial blocks, tasks and \$display$/,
    (m, w, k) => `'${w}': ${k.startsWith('a S') ? 'uma função de SystemC importada' : 'uma função exportada para SystemC'} (o Silinx importa funções de C: import "DPI-C"), da linguagem de verificação do SystemVerilog, que o Silinx não suporta: simula e sintetiza as construções de projeto (módulos, interfaces, always_ff / always_comb, packages); escreva uma bancada de teste como um módulo com blocos initial, tarefas e $display`],
  [/^expected 'endclass' but found end of file$/, "esperava-se 'endclass' mas encontrou-se o fim do ficheiro"],
  [/^'(.*)' in a constraint is not supported: write each value's constraint$/, "'$1' numa restrição não é suportado: escreva a restrição de cada valor"],
  // Verilog's modules and ports (verilog/parser.js)
  [/^the end label '(.*)' is not the name '(.*)' it ends$/, "a etiqueta final '$1' não é o nome '$2' do que termina"],
  [/^port '(.*)' has no direction declaration$/, "o porto '$1' não tem a declaração da sua direção"],
  [/^'(.*)': a net's delay with no value in its declaration is not supported: give the delay to the assignment that drives it \((.*)\)$/,
    "'$1': o atraso de uma net sem valor na sua declaração não é suportado: dê o atraso à atribuição que a comanda ($2)"],
  [/^port '(.*)' is declared twice$/, "o porto '$1' está declarado duas vezes"],
  [/^a program block has no (\w+): its processes are initial ones$/, 'um bloco program não tem $1: os seus processos são initial'],
  [/^a program block instantiates no module: '(.*)' is instantiated in a module, the program given its signals as ports$/,
    "um bloco program não instancia módulos: '$1' é instanciado num módulo, e o program recebe os sinais deste como portos"],
  [/^port '(.*)': an unconnected explicit port (.*) is not supported$/, "porto '$1': um porto explícito por ligar, $2, não é suportado"],
  [/^port '(.*)': an explicit port is a signal, a part of one or a concatenation of them$/, "porto '$1': um porto explícito é um sinal, uma parte de um sinal ou uma concatenação deles"],
  [/^port '(.*)': its signals have different directions$/, "porto '$1': os seus sinais têm direções diferentes"],
  [/^port '(.*)': an explicit inout port is not supported$/, "porto '$1': um porto explícito inout não é suportado"],
  [/^'(.*)' is not in the port list$/, "'$1' não está na lista de portos"],
  // SystemVerilog's interfaces (verilog/sv-interfaces.js, compile.js)
  [/^interface (\S+) is defined twice$/, 'a interface $1 está definida duas vezes'],
  [/^interface (\S+): (.*)$/, (m, n, why) => `interface ${n}: ${inInterface(why)}`],
  [/^module (\S+): its port of interface (\S+): <interface>\[\.<modport>\] <name>$/, 'módulo $1: o seu porto da interface $2: <interface>[.<modport>] <nome>'],
  [/^module (\S+): its port '(.*)' is of interface '(.*)', which no source defines$/, "módulo $1: o seu porto '$2' é da interface '$3', que nenhuma fonte define"],
  [/^module (\S+): no port (\d+)$/, 'módulo $1: não há o porto $2'],
  [/^module (\S+): its port '(.*)' \(interface (\S+)\) connected to '(.*)': connect it to an interface of (\S+)$/, "módulo $1: o seu porto '$2' (interface $3) ligado a '$4': ligue-o a uma interface $5"],
  [/^module (\S+): its port '(.*)' is interface (\S+)'s, '(.*)' interface (\S+)'s$/, "módulo $1: o seu porto '$2' é da interface $3, '$4' da interface $5"],
  [/^'(.*)' is not a modport of interface (\S+)$/, "'$1' não é um modport da interface $2"],
  [/^clocking block (\S+) is not in interface (\S+)'s modport (\S+)$/, 'o bloco clocking $1 não está no modport $3 da interface $2'],
  [/^'(.*)' is not a signal of interface ([^\s']+)(?:'s modport (\S+))?$/, (m, s, i, p) => `'${s}' não é um sinal ${p ? `do modport ${p} ` : ''}da interface ${i}`],
  // VHDL's tokens (vhdl/lexer.js)
  [/^'(.*)' is not an? (octal|binary|hexadecimal) digit nor a std_logic value$/, (m, c, b) => `'${c}' não é um algarismo ${DIGIT[b]} nem um valor de std_logic`],
  [/^invalid identifier '(.*)'$/, "identificador '$1' inválido"],
  [/^invalid digit in base-(\d+) literal$/, 'algarismo inválido num literal de base $1'],
  // VHDL's declarations and statements (vhdl/parse*.js)
  [/^declaration ('.*') not allowed in statement part$/, 'a declaração $1 não é permitida na parte das instruções'],
  [/^(access|file|protected) types are not supported$/, 'os tipos $1 não são suportados'],
  [/^unsupported type definition (.*)$/, (m, x) => `definição de tipo não suportada: ${found(x)}`],
  [/^(?:internal parser error|parser crashed): ([\s\S]*)$/, 'erro interno do analisador sintático: $1'],   // (the editor's words too, web/js/editor.js)
  // names declared twice, defaults, pure functions (vhdl/labels.js, interface-refs.js, purity.js)
  [/^Redeclaration of symbol (.*): the label of the (.*) \(line (\d+)\) is also the name of (.+?) '(.*)'(?: \(line (\d+)(?: of (.*))?\))?\.$/,
    (m, s, k, l, w, n, l2, f) => `Símbolo ${s} declarado de novo: a etiqueta ${ofKind(k)} (linha ${l}) é também o nome ${ofKind(w)} '${n}'${where(l2, f)}.`],
  [/^Redeclaration of symbol (.*): the (.*) \(line (\d+)\) has the name of (.+?) '(.*)'(?: \(line (\d+)(?: of (.*))?\))? of its entity\.$/,
    (m, s, k, l, w, n, l2, f) => `Símbolo ${s} declarado de novo: ${theKind(k)} (linha ${l}) tem o nome ${ofKind(w)} '${n}'${where(l2, f)} da sua entidade.`],
  [/^Initializing expression of (\w+) '(.*)' is not valid in this context as it contains reference to other interface objects \((LRM [\d.]+)\): it uses (\w+) '(.*)' \(line (\d+)\)\.$/,
    (m, k, n, lrm, w, u, l) => `A expressão do valor inicial ${ofKind(k)} '${n}' não é válida neste contexto porque se refere a outros objetos da interface (${lrm}): usa ${theKind(w)} '${u}' (linha ${l}).`],
  [/^Function (.*) is not pure: it (uses|calls) (.+?) '(.*)' at line (\d+)\.( VHDL 87 allowed this; VHDL 93 requires the keyword IMPURE\.)?$/,
    (m, f, v, w, n, l, old) => `A função ${f} não é pura: ${v === 'uses' ? `usa ${theKind(w)}` : w === 'impure function' ? 'chama a função impura' : 'chama o procedimento com efeitos secundários'} '${n}' na linha ${l}.${old ? ' O VHDL 87 permitia-o; o VHDL 93 exige a palavra-chave IMPURE.' : ''}`],
  // the library of the sources (elaborate.js)
  [/^module '(.*)' redefined \(previous in (.*)\)$/, "módulo '$1' redefinido (o anterior em $2)"],
  [/^configuration specification: no instance '(.*)' of the component '(.*)' in its region$/, "especificação de configuração: nenhuma instância '$1' do componente '$2' na sua região"],
  [/^entity '(.*)' has no architecture '(.*?)'(?: \(it has (.*)\))?$/, (m, e, a, has) => `a entidade '${e}' não tem a arquitetura '${a}'${has ? ` (tem ${has})` : ''}`],
  [/^configuration '(.*?)' is not applied: '(.*?)' has its architecture '(.*?)', the last one, not '(.*?)'(?:: instantiate entity (.*))?$/,
    (m, c, e, last, a, inst) => `a configuração '${c}' não é aplicada: '${e}' tem a sua arquitetura '${last}', a última, e não '${a}'${inst ? `: instancie 'entity ${inst}'` : ''}`],
  [/^configuration '(.*?)' is not applied: the component '(.*?)' is the entity of its name, not '(.*)'$/, "a configuração '$1' não é aplicada: o componente '$2' é a entidade com o seu nome, e não '$3'"],
  [/^configuration '(.*?)' is not applied: '(use open|use configuration)' is not supported(: name the entity and its architecture)?$/,
    (m, c, use, name) => `a configuração '${c}' não é aplicada: '${use}' não é suportado${name ? ': indique a entidade e a sua arquitetura' : ''}`],
  [/^configuration '(.*?)' is not applied: a configuration's generic map or port map is not supported: write it in the instance$/, "a configuração '$1' não é aplicada: o 'generic map' ou 'port map' de uma configuração não é suportado: escreva-o na instância"],
  [/^architecture '(.*)' of unknown entity '(.*)'$/, "arquitetura '$1' da entidade '$2', desconhecida"],
  [/^top module '(.*)' not found$/, "módulo de topo '$1' não encontrado"],
];

// an interface's fault, after its name (verilog/sv-interfaces.js)
const IN_INTERFACE = [
  [/^its parameter has no default value$/, 'o seu parâmetro não tem valor por omissão'],
  [/^a port it cannot read$/, 'um porto que não se consegue ler'],
  [/^its port '(.*)' is not an input \(an interface's ports are its inputs\)$/, "o seu porto '$1' não é uma entrada (os portos de uma interface são as suas entradas)"],
  [/^'(.*)' in an interface is not supported: an interface holds its signals, parameters and modports$/, "'$1' numa interface não é suportado: uma interface tem os seus sinais, parâmetros e modports"],
  [/^a clocking block with no endclocking$/, 'um bloco clocking sem endclocking'],
  [/^its clocking block has a name \((.*)\)$/, 'o seu bloco clocking tem de ter um nome ($1)'],
  [/^clocking block (\S+) is defined twice$/, 'o bloco clocking $1 está definido duas vezes'],
  [/^a signal with a value given in its declaration is not supported \(assign it in a module\)$/, 'um sinal com um valor dado na sua declaração não é suportado (atribua-o num módulo)'],
  [/^a declaration it cannot read$/, 'uma declaração que não se consegue ler'],
  [/^modport (\S+): its list in \( \)$/, 'modport $1: a sua lista entre ( )'],
  [/^modport (\S+): '(.*)' in a modport is not supported \(its signals' directions are\)$/, "modport $1: '$2' num modport não é suportado (as direções dos seus sinais são)"],
  [/^modport (\S+): a signal with its direction \((.*)\)$/, 'modport $1: um sinal com a sua direção ($2)'],
  [/^no endinterface$/, 'sem endinterface'],
  [/^(clocking block|modport) (\S+): '(.*)' is not a (signal|clocking block) of the interface$/, (m, w, n, x, k) => `${w === 'modport' ? 'modport' : 'bloco clocking'} ${n}: '${x}' não é um ${k === 'signal' ? 'sinal' : 'bloco clocking'} da interface`],
  [/^inside a macro: not supported$/, 'dentro de uma macro: não suportada'],
  [/^an array of interfaces \((.*)\) is not supported$/, 'um array de interfaces ($1) não é suportado'],
  [/^no port (.*)$/, 'não há o porto $1'],
  [/^its instance used inside a macro: not supported$/, 'a sua instância usada dentro de uma macro: não suportado'],
  [/^its signal used inside a macro: not supported$/, 'o seu sinal usado dentro de uma macro: não suportado'],
];
function inInterface(why) { for (const [re, rep] of IN_INTERFACE) if (re.test(why)) return why.replace(re, rep); return why; }
