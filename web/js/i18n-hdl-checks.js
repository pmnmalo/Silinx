// Portuguese of the design checks' messages (#9995): the texts of core/lint.js, core/lint-design.js and core/lint-drivers.js (in XST's style: latch
// inferred, incomplete sensitivity list…), and of the other checks Check Syntax makes of a source (core/hdl-check.js,
// core/reserved.js). Part of the diagnostics' dictionary (web/js/i18n-hdl.js, which loads it with the language, never in
// English). XST's own lines stay as XST wrote them. test/i18n-hdl-checks.test.js reads the texts from the code: a new one
// with no Portuguese fails.
import { t } from './i18n.js';   // (read only inside a pattern's function: no cycle at load time)

// (a value's type: a type's name, but for a string's)
const typeName = (n) => (n === 'string literal' ? 'literal string' : n);
// (where the drivers of a signal are: "lines 4 and 9", "a.vhd line 4 and b.vhd line 9")
const drivers = (at) => at.replace(/^lines (\S+) and (\S+)$/, 'linhas $1 e $2').replace(/^(.*) line (\d+) and (.*) line (\d+)$/, '$1 linha $2 e $3 linha $4');

export const HDL_CHECKS_PT = {
  "Case statement without 'when others' choice": "Instrução case sem a escolha 'when others'",
  "Case statement without 'default' in a combinational always block": "Instrução case sem 'default' num bloco always combinatório",
};

export const HDL_CHECKS_PT_PATTERNS = [
  // the rules (core/lint.js): errors
  [/^<(.*)> is not declared\.$/, '<$1> não está declarado.'],
  [/^Object <(.*)> of mode IN can not be updated\.$/, 'O objeto <$1>, do modo IN, não pode ser alterado.'],
  [/^Object <(.*)> of mode OUT can not be read\.$/, 'O objeto <$1>, do modo OUT, não pode ser lido.'],
  [/^Type error near (.*) ; current type (.*); expected type (.*)$/, (m, n, a, b) => `Erro de tipo perto de ${n}; tipo atual ${typeName(a)}; tipo esperado ${typeName(b)}`],
  [/^Procedural assignment to a non-register <(.*)> is not permitted, left-hand side should be reg\/integer\/time\/genvar$/,
    'A atribuição procedimental a <$1>, que não é um registo, não é permitida: o lado esquerdo tem de ser reg/integer/time/genvar'],
  [/^Target <(.*)> of concurrent assignment or output port connection should be a net type\.$/, 'O destino <$1> de uma atribuição concorrente ou da ligação de um porto de saída tem de ser de um tipo net (wire).'],
  [/^Multi-source in Unit <(.*)> on signal <(.*)>; this signal is connected to multiple drivers \((.*)\)\.$/,
    (m, u, s, at) => `Várias fontes na unidade <${u}> no sinal <${s}>; este sinal é comandado em mais do que um sítio (${drivers(at)}).`],
  [/^Signal <(.*)> of Unit <(.*)> is driven twice \((.*)\), by the same thing: one of the two is enough\.$/,
    (m, s, u, at) => `O sinal <${s}> da unidade <${u}> é comandado duas vezes (${drivers(at)}), pela mesma coisa: uma das duas basta.`],
  [/^Signal <(.*)> of Unit <(.*)> is driven twice \((.*)\), and nothing reads it\.$/,
    (m, s, u, at) => `O sinal <${s}> da unidade <${u}> é comandado duas vezes (${drivers(at)}), e nada o lê.`],
  [/^Invalid use of input signal <(.*)> as target\.$/, 'Uso inválido do sinal de entrada <$1> como destino.'],
  // latches, sensitivity lists (core/lint.js)
  [/^Found (\d+)-bit latch for signal <(.*)>\. Latches may be generated from incomplete case or if statements\.$/,
    (m, n, s) => `Encontrado um latch de ${n} bit${n === '1' ? '' : 's'} para o sinal <${s}>. As instruções case ou if incompletas podem gerar latches.`],
  [/^One or more signals are missing in the sensitivity list of always block\. The missing signals are: (.*)$/,
    'Falta pelo menos um sinal na lista de sensibilidade do bloco always. Os sinais em falta são: $1'],
  [/^The always block does not run when these signals change, as only '(.*)', which it calls, reads them: (.*)$/,
    "O bloco always não corre quando estes sinais mudam, porque só '$1', que ele chama, os lê: $2"],
  [/^(.*) should be on the sensitivity list of the process$/, '$1 devia estar na lista de sensibilidade do processo'],
  // the later rules (core/lint-design.js)
  [/^Variable <(.*?)> is read before it is assigned in a combinational block: the simulation reads the value of the block's run before, the circuit the one assigned after$/, 'A variável <$1> é lida antes de ser atribuída num bloco combinatório: a simulação lê o valor da execução anterior do bloco, o circuito o que é atribuído depois'],
  [/^Unit <(.*?)> : the following signal\(s\) form a combinatorial loop: (.*)\.$/, 'Unidade <$1> : o(s) seguinte(s) sinal(is) forma(m) um ciclo combinatório: $2.'],
  [/^Input <(.*)> is never used\.$/, 'A entrada <$1> nunca é usada.'],
  [/^Signal <(.*)>, unconnected in block <(.*)>, is tied to its initial value\.$/, 'O sinal <$1>, por ligar no bloco <$2>, fica preso ao seu valor inicial.'],
  [/^Inout <(.*)> is never assigned\.$/, 'Ao porto inout <$1> nunca é atribuído um valor.'],
  [/^Signal <(.*)> is assigned but never used\. This unconnected signal will be trimmed during the optimization process\.$/,
    'Ao sinal <$1> é atribuído um valor, mas nunca é usado. Este sinal por ligar será eliminado na otimização.'],
  [/^Signal <(.*)> is used but never assigned\. This sourceless signal will be automatically connected to value GND\.$/,
    'O sinal <$1> é usado, mas nunca lhe é atribuído um valor. Este sinal sem fonte será ligado automaticamente ao valor GND.'],
  [/^Name conflict \(<(.*)> and <(.*)>, renaming (.*) as (.*)\)$/, 'Conflito de nomes (<$1> e <$2>, $3 passa a chamar-se $4)'],
  [/^Signal <(.*)> is used as a clock but it is generated by logic \((.* )?line (\d+)\), not by a clock input\.$/,
    (m, s, f, l) => `O sinal <${s}> é usado como relógio, mas é gerado por lógica (${f ?? ''}linha ${l}), não por uma entrada de relógio.`],
  [/^Clock signal <(.*)> is used as data \(in logic\), not only as a clock edge\.$/, 'O sinal de relógio <$1> é usado como dados (em lógica), não só como flanco de relógio.'],
  [/^Blocking assignment \(=\) to <(.*)> in a clocked always block; use a non-blocking assignment \(<=\)\.$/, 'Atribuição bloqueante (=) a <$1> num bloco always com relógio; use uma atribuição não bloqueante (<=).'],
  [/^Non-blocking assignment \(<=\) to <(.*)> in a combinational always block; use a blocking assignment \(=\)\.$/, 'Atribuição não bloqueante (<=) a <$1> num bloco always combinatório; use uma atribuição bloqueante (=).'],
  [/^(Signal|Variable) <(.*)> is an integer without a range: synthesis makes it 32 bits wide\.$/,
    (m, k, n) => `${k === 'Signal' ? 'O sinal' : 'A variável'} <${n}> é um inteiro sem gama (range): a síntese dá-lhe 32 bits.`],
  // a source's other checks (core/hdl-check.js, core/reserved.js: the module's name, as the console says it)
  [/^SystemVerilog construct '(.*)' in a Verilog file: rename it \.sv$/, "Construção '$1' de SystemVerilog num ficheiro Verilog: mude-lhe a extensão para .sv"],
  [/^The module name '.*' is a reserved word of [\s\S]*$/, (m) => t(m)],
];
