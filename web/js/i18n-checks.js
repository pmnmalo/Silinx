// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Portuguese of the drawings' checks (#11553): an ASM chart's Validate (core/asm.js, core/asm-graph.js, core/asm-width.js,
// core/asm-emit.js), Check Schematic (core/schdoc*.js, core/sch-array.js, core/schlive.js) and a truth table's names
// (core/logic.js). The state diagrams' are in i18n-fsm.js, the Petri nets' in i18n-petri.js, the circuits' in i18n-circuit.js.
// Merged into web/js/i18n.js after start-up (its lateDictionaries). test/check-messages-pt.test.js goes through every message.
import { t, diagText } from './i18n.js';
import { exprReason, setTypingReasons } from './i18n-expr.js';

const and = (s) => s.replace(/ and /g, ' e ');
/** An error inside a message: the interface's own, or the HDL's parser's (never one after the other). */
const said = (e) => { const own = t(e); return own === e ? diagText(e) : own; };
/** `text` through the first of `list` that matches it, or null. */
const first = (list, text) => { const p = list.find(([re]) => re.test(text)); return p ? text.replace(p[0], p[1]) : null; };

// ---------------------------------------------------------------- the ASM chart
// what a message is about, with its article (a name's owner in a clash too, in lower case there)
const WHAT = {
  'module/entity name': 'o nome do módulo/entidade', clock: 'o relógio', reset: 'o reset', generic: 'o genérico', register: 'o registo',
  'every-cycle block': 'o bloco de cada ciclo', input: 'a entrada', output: 'a saída', state: 'o estado',
  'internal register': 'o registo interno', 'internal signal': 'o sinal interno', 'synchroniser flip-flop': 'o flip-flop de sincronização',
  'state constant': 'a constante de estado', 'vhdl process label': 'a etiqueta de processo VHDL',
  decision: 'a decisão', case: 'o caso', 'conditional output box': 'a caixa de saída condicional',
};
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const what = (k) => WHAT[k.toLowerCase()];
const What = (k) => cap(what(k));
const fem = (k) => what(k).startsWith('a ');
const NAMED = 'Module/entity name|Clock|Reset|Generic|Register|Every-cycle block|Input|Output|State';
const CLAIMED = 'Clock|Reset|Generic|Input|Output|Register|Internal register|Internal signal|Synchroniser flip-flop|State constant';
const OWNER = "internal signal|VHDL process label|clock|reset|generic|input|output|register|internal register|synchroniser flip-flop|state constant";
// (a box, as core/asm.js describe names it: a conditional output box with no action has no name)
const BOX = "(Decision|Case|State|Every-cycle block|Conditional output box)(?: '(.*)')?";
const box = (k, n) => `${What(k)}${n == null ? '' : ` '${n}'`}`;
const ofBox = (s) => s.replace(/^(Decision|Case|State|Every-cycle block|Conditional output box)/, (k) => what(k)).replace(/^o /, 'ao ').replace(/^a /, 'à ');
const owner = (s) => s.replace(new RegExp(`^(${OWNER}) `), (m, k) => `${what(k)} `);
const width = (w) => (/^a value (.*) bits wide$/.test(w) ? w.replace(/^a value (.*) bits wide$/, 'um valor com $1 bits de largura') : w.replace(/^a (.*)-bit value$/, 'um valor de $1 bits'));

// what is wrong in a condition, an action or a case, after its subject
const REASONS = [
  // the names (core/asm.js makeCtx, the actions' targets)
  [/^'(.*)' is not a declared input, register or generic(?: \(did you mean '(.*)'\?\))?$/, (m, n, c) => `'${n}' não é uma entrada, um registo nem um genérico declarado${c ? ` (queria dizer '${c}'?)` : ''}`],
  [/^output '(.*)' is combinational and cannot be read \(mark it 'registered' to use its value\)$/, "a saída '$1' é combinatória e não pode ser lida (marque-a como registada para usar o seu valor)"],
  [/^'(.*)' is not a declared output or register$/, "'$1' não é uma saída nem um registo declarado"],
  [/^'(.*)' is (an input|a generic \(a constant\)) and cannot be assigned$/, (m, n, k) => (k === 'an input' ? `'${n}' é uma entrada e não pode ser atribuída` : `'${n}' é um genérico (uma constante) e não pode ser atribuído`)],
  [/^'(.*)' is (a register|a registered output) and cannot be a don't care \(X\): only a combinational output can$/,
    (m, n, k) => `'${n}' é ${k === 'a register' ? 'um registo' : 'uma saída registada'} e não pode ser um indiferente (X): só uma saída combinatória pode`],
  [/^'(.*)' is assigned more than once in the same box \(the last assignment wins\)$/, "'$1' é atribuído mais de uma vez na mesma caixa (vale a última atribuição)"],
  // the types and widths (core/asm-emit.js)
  [/^'(.*)' has (\d+) bits? \((.*)\): index (\d+) is out of range$/, (m, n, w, r, i) => `'${n}' tem ${w} bit${w === '1' ? '' : 's'} (${r}): o índice ${i} está fora do intervalo`],
  [/^generic '(.*)' cannot be indexed$/, "o genérico '$1' não pode ser indexado"],
  [/^generic '(.*)' cannot be used as a 1-bit value$/, "o genérico '$1' não pode ser usado como valor de 1 bit"],
  [/^'(.*)' cannot be applied to a (generic|boolean)$/, (m, o, k) => `'${o}' não pode ser aplicado a um ${k === 'generic' ? 'genérico' : 'booleano'}`],
  [/^'(.*)' cannot compare booleans$/, "'$1' não pode comparar booleanos"],
  [/^'(.*)' cannot combine generics and literals only \(use a register or a sized literal\)$/, "'$1' não pode combinar só genéricos e literais (use um registo ou um literal com largura)"],
  [/^'(.*)' cannot combine a comparison \(1 bit\) with a (.*); use && \/ \|\| or compare the value first \(e\.g\. x != 0\)$/,
    (m, o, k) => `'${o}' não pode combinar uma comparação (1 bit) com um ${k === 'generic' ? 'genérico' : k === 'multi-bit value' ? 'valor de vários bits' : k.replace(/^(\d+)-bit value$/, 'valor de $1 bits')}; use && / || ou compare primeiro o valor (p.ex. x != 0)`],
  [/^'(.*)' combines a value (.*) bits wide \(a width given by generics\) with (.*): in \+ - & \| \^ ~ << >> it meets only constants and values of the same width \(compare it, or slice it\)$/,
    (m, o, w, x) => `'${o}' combina um valor com ${w} bits de largura (uma largura dada por genéricos) com ${width(x)}: em + - & | ^ ~ << >> só pode juntar-se a constantes e a valores da mesma largura (compare-o, ou use uma fatia)`],
  [/^'~' cannot invert a comparison inside a (\d+)-bit expression \(the result would be \1 bits wide\); use '!' for a true\/false value$/,
    "'~' não pode inverter uma comparação dentro de uma expressão de $1 bits (o resultado teria $1 bits); use '!' para um valor verdadeiro/falso"],
  [/^~ needs a sized literal \(e\.g\. (.*)\)$/, '~ precisa de um literal com largura (p.ex. $1)'],
  [/^a boolean \(comparison\) cannot be used as a number; use it as a condition instead$/, 'um booleano (comparação) não pode ser usado como número; use-o como condição'],
  [/^a boolean cannot be used as a shift amount$/, 'um booleano não pode ser usado como número de deslocamentos'],
  [/^shift amount (\d+) is too large$/, 'o número de deslocamentos $1 é demasiado grande'],
  [/^negative literals are not supported$/, 'os literais negativos não são suportados'],
  [/^cannot negate a boolean$/, 'não se pode negar um booleano'],
  [/^negative constant result$/, 'resultado constante negativo'],
  [/^literal (\d+) does not fit in 1 bit$/, 'o literal $1 não cabe em 1 bit'],
  [/^literal (\d+) is wider than the (\d+)-bit operand it is compared with$/, 'o literal $1 é mais largo do que o operando de $2 bit(s) com que é comparado'],
  [/^value (.*) is truncated to (\d+) bit\(s\)$/, 'o valor $1 é truncado para $2 bit(s)'],
  [/^(\d+)-bit value is truncated to (\d+) bits$/, 'o valor de $1 bits é truncado para $2 bits'],
  [/^cannot assign an integer \(generic\) expression to a 1-bit target$/, 'não se pode atribuir uma expressão inteira (de genéricos) a um destino de 1 bit'],
  [/^cannot assign a (\d+)-bit (value|arithmetic result) to a 1-bit target; compare it instead( \(e\.g\. x \/= 0\))?$/,
    (m, w, k, e) => `não se pode atribuir um ${k === 'value' ? 'valor' : 'resultado aritmético'} de ${w} bit${w === '1' ? '' : 's'} a um destino de 1 bit; compare-o antes${e ? ' (p.ex. x /= 0)' : ''}`],
  // a case's expression and exits
  [/^the expression must be a signal name or a bit slice \(e\.g\. (.*) or (.*)\)$/, 'a expressão tem de ser o nome de um sinal ou uma fatia de bits (p.ex. $1 ou $2)'],
  [/^a generic is a constant and cannot be tested$/, 'um genérico é uma constante e não pode ser testado'],
  [/^'(.*)' is (.*) bits wide \(a width given by generics\): test a slice of it \(e\.g\. (.*)\)$/, "'$1' tem $2 bits de largura (uma largura dada por genéricos): teste uma fatia (p.ex. $3)"],
  [/^exit '(.*?)': empty value in '(.*)'$/, "saída '$1': valor vazio em '$2'"],
  [/^exit '(.*?)': '(.*)' is not a number \(write (\d+) binary digits, e\.g\. (.*), or a literal such as 4 or (.*)\)$/, "saída '$1': '$2' não é um número (escreva $3 dígitos binários, p.ex. $4, ou um literal como 4 ou $5)"],
  [/^exit '(.*?)': '(.*)' does not fit in (\d+) bits?$/, (m, e, v, w) => `saída '${e}': '${v}' não cabe em ${w} bit${w === '1' ? '' : 's'}`],
  [/^value (.*) is used by the exits '(.*)' and '(.*)'$/, "o valor $1 é usado pelas saídas '$2' e '$3'"],
  [/^add an 'others' exit \(the values of a (\d+)-bit expression cannot all be listed\)$/, "acrescente uma saída 'others' (não se podem listar todos os valores de uma expressão de $1 bits)"],
  [/^(\d+) value\(s\) have no exit \(e\.g\. (.*)\): add them or an 'others' exit$/, "$1 valor(es) sem saída (p.ex. $2): acrescente-os ou uma saída 'others'"],
  [/^every value has its own exit, the 'others' exit is never taken$/, "cada valor tem a sua saída, a saída 'others' nunca é tomada"],
  // the graph (core/asm-graph.js)
  [/^both branches go to the same box \(the decision has no effect\)$/, 'os dois ramos vão para a mesma caixa (a decisão não tem efeito)'],
  [/^a path reaches state '(.*)' \(the paths of an every-cycle block end without a next state: leave the exit unconnected\)$/,
    "um caminho chega ao estado '$1' (os caminhos de um bloco de cada ciclo acabam sem estado seguinte: deixe a saída por ligar)"],
  [/^loop through decision\/output boxes \(an every-cycle block must not loop\)$/, 'ciclo através de caixas de decisão/saída (um bloco de cada ciclo não pode ter ciclos)'],
  [/^case boxes are not supported in every-cycle blocks \(use decision boxes\)$/, 'as caixas de caso não são suportadas nos blocos de cada ciclo (use caixas de decisão)'],
];
// (a state diagram's and a Petri net's conditions have them too: exprReason finds them, else the parser's own)
setTypingReasons(REASONS);

// a register's width given by an expression (core/asm-width.js)
const WIDTH = [
  [/^unexpected '(.*)'$/, "'$1' inesperado"], [/^no expression$/, 'sem expressão'], [/^'(.*)' expected$/, "esperava-se '$1'"], [/^the expression ends too soon$/, 'a expressão acaba cedo demais'],
];

const half = (m, r, subject) => { const x = exprReason(r); return x === r ? m : `${subject}: ${x}`; };
const ASM = [
  [new RegExp(`^(${NAMED.replace('|Input|Output|State', '')}) has no name$`), (m, k) => `${What(k)} não tem nome`],
  [new RegExp(`^(${NAMED}) '(.*)' is not a valid identifier \\(letters, digits, single '_', must start with a letter\\)$`),
    (m, k, n) => `${What(k)} '${n}' não é um identificador válido (letras, dígitos, '_' simples, tem de começar por uma letra)`],
  [/^(Module\/entity name|Clock|Reset|Generic|Register) '(.*)' is a reserved word in (.+)$/, (m, k, n, l) => `${What(k)} '${n}' é uma palavra reservada em ${and(l)}`],
  [new RegExp(`^(${CLAIMED}) '(.*?)' clashes with (.+)$`), (m, k, n, o) => `${What(k)} '${n}' tem o mesmo nome que ${owner(o)}`],
  [/^The registers' widths call the function clog2, which clashes with (.+)$/, (m, o) => `As larguras dos registos usam a função clog2, que tem o mesmo nome que ${owner(o)}`],
  [/^Generic '(.*)': default value '(.*)' must be a non-negative integer$/, "O genérico '$1': o valor por omissão '$2' tem de ser um inteiro não negativo"],
  [/^(Input|Output|Register) '(.*)' has invalid width (.*) \(1\.\.256\)$/, (m, k, n, w) => `${What(k)} '${n}' tem uma largura inválida, ${w} (1..256)`],
  [/^Register '(.*?)': width '(.*)' is not a valid expression \((.*)\): write a number or an expression of the generics, e\.g\. clog2\(N\) or N \+ 1$/,
    (m, n, w, r) => `O registo '${n}': a largura '${w}' não é uma expressão válida (${first(WIDTH, r) ?? r}): escreva um número ou uma expressão dos genéricos, p.ex. clog2(N) ou N + 1`],
  [/^Register '(.*?)': width '(.*)': '(.*?)' is not a generic of the chart(?: \(did you mean '(.*)'\?\))?$/,
    (m, n, w, g, c) => `O registo '${n}': largura '${w}': '${g}' não é um genérico do fluxograma${c ? ` (queria dizer '${c}'?)` : ''}`],
  [/^Register '(.*?)': width '(.*)' is (.*) at the generics' default values( \(1\.\.256\))?$/,
    (m, n, w, v, r) => `O registo '${n}': a largura '${w}' é ${v.replace(/^a division by 0$/, 'uma divisão por 0').replace(/^a negative value \((.*)\)$/, 'um valor negativo ($1)')} com os valores por omissão dos genéricos${r || ''}`],
  [/^(Output|Register) '(.*?)': (?:default|reset) value '(.*)' must be a literal \((?:e\.g\. (.*))\)$/,
    (m, k, n, v, e) => `${What(k)} '${n}': o valor ${k === 'Output' ? 'por omissão' : 'de reset'} '${v}' tem de ser um literal (p.ex. ${e})`],
  [/^(Output|Register) '(.*?)': (?:default|reset) value '(.*)' is truncated to (\d+) bit\(s\)$/,
    (m, k, n, v, w) => `${What(k)} '${n}': o valor ${k === 'Output' ? 'por omissão' : 'de reset'} '${v}' é truncado para ${w} bit(s)`],
  // the graph
  [/^Duplicate node id '(.*)'$/, "Identificador de caixa duplicado '$1'"],
  [/^Duplicate (state|every-cycle block) name '(.*)'$/, (m, k, n) => `Nome de ${k === 'state' ? 'estado' : 'bloco de cada ciclo'} duplicado '${n}'`],
  [/^The chart has no states$/, 'O fluxograma não tem estados'],
  [/^No initial \(reset\) state selected$/, 'Nenhum estado inicial (de reset) escolhido'],
  [/^Initial state '(.*)' is not a state of the chart$/, "O estado inicial '$1' não é um estado do fluxograma"],
  [/^Edge '(.*)' refers to a missing node$/, "A ligação '$1' refere uma caixa que não existe"],
  [/^Edge '(.*?)' uses port '(.*)' which a (.*) box does not have$/, (m, e, p, k) => `A ligação '${e}' usa o porto '${p}', que uma caixa de ${
    { state: 'estado', decision: 'decisão', case: 'caso', output: 'saída condicional', 'every-cycle': 'cada ciclo' }[k] ?? k} não tem`],
  [new RegExp(`^${BOX} has more than one '(.*)' exit$`), (m, k, n, p) => `${box(k, n)} tem mais de uma saída '${p}'`],
  [new RegExp(`^${BOX} cannot be entered: connections may only leave an every-cycle block$`), (m, k, n) => `${box(k, n)} não pode ter entradas: as ligações só podem sair de um bloco de cada ciclo`],
  [/^Decision '(.*)' has no (1 \(true\)|0 \(false\)) branch$/, (m, c, b) => `A decisão '${c}' não tem ramo ${b[0]} (${b[0] === '1' ? 'verdadeiro' : 'falso'})`],
  [/^(Decision|Case) '(.*)' has no exits \((needs a 1 and a 0 branch|it has no effect|connect one exit per value, or 'others')\)$/, (m, k, c, r) => `${box(k, c)} não tem saídas (${
    { 'needs a 1 and a 0 branch': 'precisa de um ramo 1 e de um ramo 0', 'it has no effect': 'não tem efeito' }[r] ?? "ligue uma saída por valor, ou 'others'"})`],
  [new RegExp(`^${BOX.replace('Decision|Case|State|Every-cycle block', 'State')} has no exit( \\(next state path\\))?$`), (m, k, n, s) => `${box(k, n)} não tem saída${s ? ' (caminho para o estado seguinte)' : ''}`],
  [/^Loop through decision\/output boxes without a state \(in the block of state '(.*)'\)$/, "Ciclo através de caixas de decisão/saída sem um estado (no bloco do estado '$1')"],
  [new RegExp(`^${BOX} belongs both to the block of state '(.*)' and to (.+)$`), (m, k, n, s, a) => `${box(k, n)} pertence ao bloco do estado '${s}' e ${ofBox(a)}`],
  [new RegExp(`^${BOX} is shared by the every-cycle blocks (.+)$`), (m, k, n, l) => `${box(k, n)} é partilhad${fem(k) ? 'a' : 'o'} pelos blocos de cada ciclo ${l}`],
  [new RegExp(`^${BOX} is shared by the blocks of (.+) \\(logic will be duplicated per state\\)$`), (m, k, n, l) => `${box(k, n)} é partilhad${fem(k) ? 'a' : 'o'} pelos blocos de ${l} (a lógica será duplicada por estado)`],
  [new RegExp(`^${BOX} cannot be reached from any state or every-cycle block$`), (m, k, n) => `${box(k, n)} não pode ser alcançad${fem(k) ? 'a' : 'o'} a partir de nenhum estado nem bloco de cada ciclo`],
  [/^State '(.*)' is unreachable from the initial state$/, "O estado '$1' não pode ser alcançado a partir do estado inicial"],
  [/^'(.*?)' is assigned by the every-cycle blocks '(.*)' and '(.*)' \(each target may be assigned by one block only\)$/,
    "'$1' é atribuído pelos blocos de cada ciclo '$2' e '$3' (cada destino só pode ser atribuído por um bloco)"],
  [/^Case box has no expression \(the value to test, e\.g\. (.*)\)$/, 'A caixa de caso não tem expressão (o valor a testar, p.ex. $1)'],
  [/^Decision box has no condition$/, 'A caixa de decisão não tem condição'],
  // a condition's, an action's, a case's: its subject, then what is wrong (as it is when that has no Portuguese, not half in it)
  [/^(State|Every-cycle block) '(.*?)' action '(.*?)': ([\s\S]+)$/, (m, k, n, a, r) => half(m, r, `Ação '${a}' ${k === 'State' ? 'do estado' : 'do bloco de cada ciclo'} '${n}'`)],
  [/^Conditional output action '(.*?)': ([\s\S]+)$/, (m, a, r) => half(m, r, `Ação '${a}' da saída condicional`)],
  [/^(Decision|Case|Every-cycle block) '(.*?)': ([\s\S]+)$/, (m, k, c, r) => half(m, r, `${{ Decision: 'Decisão', Case: 'Caso' }[k] ?? 'Bloco de cada ciclo'} '${c}'`)],
];

// ---------------------------------------------------------------- the schematic
const ends = (l) => l.replace(/(^|, )port /g, '$1porto ');   // (a net's ends: U1.O, port q)
const bits = (n) => `${n} bit${+n === 1 ? '' : 's'}`;
const ports = (l) => l.replace(/\badded /g, 'acrescentados ').replace(/\bremoved /g, 'removidos ').replace(/\bdirection changed /g, 'direção mudada ');

// what is wrong with an instance, without its name (NAME: …)
const INST = [
  [/^module '(.*)' not found in the project$/, "módulo '$1' não encontrado no projeto"],
  [/^'(.+)' has the name '(.+)' now: nothing was renamed$/, "'$1' tem agora o nome '$2': nada mudou de nome"],   // (#12172)
  [/^no module selected$/, 'nenhum módulo escolhido'],
  [/^the symbol of module '(.*?)' is out of date \((?:its ports: (.+)|its symbol changed)\): Update Symbol$/,
    (m, mod, p) => `o símbolo do módulo '${mod}' está desatualizado (${p ? `os seus portos: ${ports(p)}` : 'o seu símbolo mudou'}): Atualizar Símbolo`],
  [/^pin (\S+) is connected, but module '(.*?)' (no longer has that port|has that port in the other direction now): Update Symbol, then connect it again$/,
    (m, p, mod, k) => `o pino ${p} está ligado, mas o módulo '${mod}' ${k[0] === 'n' ? 'já não tem esse porto' : 'tem agora esse porto na outra direção'}: Atualizar Símbolo, e volte a ligá-lo`],
  [/^pin (\S+) is shared by its (\d+) copies: its net '(.*?)' is (\d+) bits? wide; tick it in Shared pins, or connect it to a (\d+)-bit bus$/,
    (m, p, k, net, w, b) => `o pino ${p} é partilhado pelas suas ${k} cópias: a sua rede '${net}' tem ${bits(w)} de largura; marque-o em Pinos partilhados, ou ligue-o a um barramento de ${b} bits`],
  [/^pin (\S+) is shared by its (\d+) copies, but its net '(.*?)' is (\d+) bits wide: connect it to a (\d+)-bit net, or untick it in Shared pins$/,
    (m, p, k, net, w, b) => `o pino ${p} é partilhado pelas suas ${k} cópias, mas a sua rede '${net}' tem ${bits(w)} de largura: ligue-o a uma rede de ${bits(b)}, ou desmarque-o em Pinos partilhados`],
  [/^output (\S+) of its (\d+) copies drives the (\d+)-bit net '(.*?)': connect it to a (\d+)-bit bus$/,
    (m, p, k, w, net, b) => `a saída ${p} das suas ${k} cópias é fonte da rede '${net}' de ${bits(w)}: ligue-a a um barramento de ${b} bits`],
  [/^input (\S+) unconnected, (tied to 0|tied to 1 \(always enabled\)|always enabled|inactive)$/, (m, p, k) => `a entrada ${p} não está ligada, ${
    { 'tied to 0': 'fica a 0', 'tied to 1 (always enabled)': 'fica a 1 (sempre ativa)', 'always enabled': 'sempre ativa' }[k] ?? 'inativa'}`],
  [/^input (\S+) of '(.*)' is unconnected$/, "a entrada $1 de '$2' não está ligada"],
  [/^invalid constant value '(.*)'$/, "valor de constante inválido '$1'"],
  [/^constant value '(.*?)' is decimal (\d+), "(.*?)" in (\d+) bits?; for binary write (.+)$/, (m, v, d, b, w, x) => `o valor de constante '${v}' é o decimal ${d}, "${b}" em ${bits(w)}; para binário escreva ${x}`],
  [/^output( Q)? not connected, (skipped|gate skipped|tri-state buffer skipped)$/, (m, q, k) => `saída${q || ''} não ligada, ${
    { skipped: 'ignorado', 'gate skipped': 'porta ignorada' }[k] ?? 'buffer de três estados ignorado'}`],
  [/^no output connected, skipped$/, 'nenhuma saída ligada, ignorado'],
  [/^pin (\S+) is wired to net '(.*?)' but '(.*)' is also another net$/, "o pino $1 está ligado à rede '$2' mas '$3' também é outra rede"],
  [/^HDL block is empty$/, 'o bloco HDL está vazio'],
  [/^unknown symbol type '(.*)' skipped$/, "tipo de símbolo desconhecido '$1' ignorado"],
  [/^no (RAMB16_S\d+_S\d+): port A must not be wider than port B \((\S+) with the ports swapped\)$/, 'não há $1: o porto A não pode ser mais largo que o porto B ($2 com os portos trocados)'],
  [/^(\S+) = '(.*?)' is not a value of (\S+)'s (\S+) \((.+)\)$/, (m, g, v, r, k, l) => `${g} = '${v}' não é um valor de ${k} de ${r} (${l})`],
  [/^(\S+)'s outputs (\S+) and (\S+) cannot both be used: connect one of them$/, 'as saídas $2 e $3 de $1 não podem ser ambas usadas: ligue uma delas'],
  [/^contents ignored \(port A unused, DATA_WIDTH_A = 0\)$/, 'conteúdo ignorado (porto A não usado, DATA_WIDTH_A = 0)'],
  [/^contents: (\d+) words: the memory has (\d+) words of (\d+) bits$/, 'conteúdo: $1 palavras: a memória tem $2 palavras de $3 bits'],
  [/^contents: word (\d+) '(.*)' is not hexadecimal$/, "conteúdo: a palavra $1 '$2' não é hexadecimal"],
  [/^contents: word (\d+) '(.*)' is wider than (\d+) bits$/, "conteúdo: a palavra $1 '$2' tem mais de $3 bits"],
];

const NETS = [
  [/^net name '(.*)' is not attached to a wire$/, "o nome de rede '$1' não está preso a um fio"],
  [/^net name '(.*)' is outside its bus '(.*)' \((-?\d+) downto (-?\d+)\)$/, "o nome de rede '$1' está fora do seu barramento '$2' ($3 downto $4)"],
  [/^invalid net name '(.*)'$/, "nome de rede inválido '$1'"],
  [/^net of I\/O marker '(.*?)' also named (.+) \(marker name used\)$/, "a rede do marcador de E/S '$1' também se chama $2 (usa-se o nome do marcador)"],
  [/^net has several names: (.+)$/, 'a rede tem vários nomes: $1'],
  [/^width mismatch on net '(.*)': (.+) bits$/, "larguras diferentes na rede '$1': $2 bits"],
  [/^net '(.*?)' has (\d+) drivers \((.+)\)$/, (m, n, k, l) => `a rede '${n}' tem ${k} fontes (${ends(l)})`],
  [/^net '(.*?)' has no driver \(read by (.+)\)$/, (m, n, l) => `a rede '${n}' não tem fonte (lida por ${ends(l)})`],
  [/^net '(.*?)' is driven by (.+) and by the tri-state output(s?) (.+): only tri-state outputs and bidirectional pins may share a net$/,
    (m, n, d, s, l) => `a rede '${n}' tem como fonte ${ends(d)} e ${s ? 'as saídas' : 'a saída'} de três estados ${ends(l)}: só saídas de três estados e pinos bidirecionais podem partilhar uma rede`],
  [/^net '(.*?)' connects only (.+)$/, (m, n, e) => `a rede '${n}' só liga ${ends(e)}`],
  [/^dangling wire(s?)(?: \(net '(.*)'\))? not connected to any pin$/, (m, s, n) => `fio${s} solto${s}${n == null ? '' : ` (rede '${n}')`}, sem ligação a nenhum pino`],
  [/^bus tap (\S+) is the wrong way round: its output O \((\d+) bits?\) touches the (\d+)-bit bus '(.*)' and is not connected to it; the bus goes to its input I$/,
    (m, n, w, k, b) => `o bus tap ${n} está ao contrário: a sua saída O (${bits(w)}) toca no barramento '${b}' de ${bits(k)} e não está ligada a ele; o barramento liga-se à sua entrada I`],
  [/^bus tap (\S+) takes bits? (\S+), outside its bus '(.*?)' \((?:one bit, (\d+)|(.+))\)$/,
    (m, n, k, b, one, r) => `o bus tap ${n} tira ${/\.\./.test(k) ? 'os bits' : 'o bit'} ${k}, fora do seu barramento '${b}' (${one != null ? `um bit, ${one}` : r})`],
  [/^bus tap (\S+): its MSB \((-?\d+)\) is below its LSB \((-?\d+)\): a bus tap takes the bits MSB downto LSB$/, 'o bus tap $1: o seu MSB ($2) é menor que o seu LSB ($3): um bus tap tira os bits MSB downto LSB'],
  [/^bus tap (\S+) takes bits? (\S+) of '(.*?)' but its wire is named (.+)$/, (m, n, k, b, w) => `o bus tap ${n} tira ${/\.\./.test(k) ? 'os bits' : 'o bit'} ${k} de '${b}' mas o seu fio chama-se ${w}`],
  [/^bus '(.*?)' is driven by (.+) and, through bus taps? (.+), by (?:its|their) bit wires?$/,
    (m, b, d, l) => `o barramento '${b}' tem como fonte ${ends(d)} e, através ${/, /.test(l) ? 'dos bus taps' : 'do bus tap'} ${l}, ${/, /.test(l) ? 'os seus fios de bits' : 'o seu fio de bit'}`],
  [/^input pin (\S+) of (.+) \((.+)\) is not connected$/, 'o pino de entrada $1 de $2 ($3) não está ligado'],
  [/^I\/O marker '(.*)' is not connected$/, "o marcador de E/S '$1' não está ligado"],
];

// (an instance's message has its name first, INST's or one of its symbol's own drawing, core/schdoc-hdl-symbol.js: each its
// own pattern, so another line that starts with a name, a device's "uno: no program …", is left to its own)
const named = ([re]) => [new RegExp(`^(\\S+): ${re.source.slice(1)}`), (m, n) => `${n}: ${t(m.slice(n.length + 2))}`];

const SCH = [
  ...INST, ...NETS, ...[...INST, ...NETS].map(named),
  // its HDL's (core/schdoc-hdl*.js)
  [/^HDL blocks contain (VHDL|VERILOG) code: generate \1 \(or rewrite the blocks\)$/, 'Os blocos HDL têm código $1: gere $1 (ou reescreva os blocos)'],
  [/^declarations kept from the (VHDL|VERILOG) source were skipped$/, 'as declarações guardadas da fonte $1 foram ignoradas'],
  [/^module name '(.*?)' is not a valid identifier, using '(.*)'$/, "o nome de módulo '$1' não é um identificador válido, usa-se '$2'"],
  [/^module name '(.*?)' is the name of the primitive (\S+) instances: rename the schematic$/, "o nome de módulo '$1' é o da primitiva que $2 instancia: mude o nome do esquemático"],
  [/^(I\/O marker|net) name '(.*)' is not a valid (VHDL|VERILOG) identifier$/, (m, k, n, l) => `o nome ${k === 'net' ? 'de rede' : 'do marcador de E/S'} '${n}' não é um identificador ${l} válido`],
  [/^I\/O markers '(.*?)' and '(.*)' are on the same net$/, "os marcadores de E/S '$1' e '$2' estão na mesma rede"],
  // its Try it's (core/schlive.js), an error of the generated HDL or of a source of the project after its place
  [/^The schematic is empty: nothing to simulate\.$/, 'O esquemático está vazio: nada para simular.'],
  [/^Cannot build the simulation model: ([\s\S]+)$/, (m, e) => `Não é possível fazer o modelo de simulação: ${said(e)}`],
  [/^generated (\S+?):(\d+): ([\s\S]+)$/, (m, f, l, e) => `${f} gerado:${l}: ${said(e)}`],
  [/^(\S+\.(?:vhdl?|s?vh?)):(\d+): ([\s\S]+)$/, (m, f, l, e) => `${f}:${l}: ${said(e)}`],
];

// ---------------------------------------------------------------- the truth table
const TT = [
  [/^'(.*)' is not a valid name \(a letter, then letters, digits and single _; not a VHDL\/Verilog keyword\)$/, "'$1' não é um nome válido (uma letra, seguida de letras, dígitos e _ simples; não uma palavra reservada do VHDL/Verilog)"],
  [/^the name '(.*)' is used twice$/, "o nome '$1' é usado duas vezes"],
  [/^a truth table has 1 to (\d+) inputs$/, 'uma tabela de verdade tem 1 a $1 entradas'],
  [/^a truth table has at least 1 output$/, 'uma tabela de verdade tem pelo menos 1 saída'],
];

export const CHECKS_PT = {};
export const CHECKS_PT_PATTERNS = [...ASM, ...SCH, ...TT];
