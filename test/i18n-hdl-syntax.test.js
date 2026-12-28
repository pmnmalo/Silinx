// The parsers' syntax errors in Portuguese (#9995, web/js/i18n-hdl-syntax.js): every text VHDL's and Verilog's parsers give an
// error or a warning, and the library's, read from the code (its ternaries' branches apart, its other ${…} filled); a new one
// with no Portuguese fails. Real sources' errors, exactly; how they are drawn (web/js/diaghelp.js), and what stays as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { expression, textsOf } from './tool-reasons.js';
import { compile } from '../core/compile.js';
import { NESTING_MESSAGE, STMT_NESTING_MESSAGE, widthMessage } from '../packages/silinx-hdl/src/util.js';
import { refusedMessage } from '../packages/silinx-hdl/src/verilog/parser-refuse.js';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'silinx-hdl', 'src');
let stored = 'pt';
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? stored : null), setItem(k, v) { if (k === 'silinx.lang') stored = v; }, removeItem() {} }, configurable: true, writable: true });
const { diagText, t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');
const { HDL_SYNTAX_PT, HDL_SYNTAX_PT_PATTERNS } = await import('../web/js/i18n-hdl-syntax.js');
const { drawnMessage, hintTooltip, hintsLoaded } = await import('../web/js/diaghelp.js');
await hintsLoaded;

// (an English word of a sentence; what is quoted or in parentheses, SystemVerilog's words and the names left out first)
const ENGLISH = /\b(?:the|its|it|not|of|is|are|by|or|and|without|that|which|cannot|be|supported|used|only|outside|inside|before|after|here|expected|unexpected|found|but|missing|bad|unterminated|invalid|statement|declaration|expression|value|name|with|has|have|given|called|unknown|unsupported|declared|twice|checked|identifier|library|entity|component|loop|line|label|file|constant|port|signal|function|digits?|number|literal of|end of)\b|'s\b/i;
const LEFT_OUT = /'[^']*'|"[^"]*"|\([^()]*\)|<[^<>]*>|@\([^()]*\)|`\w+|function sample|solve … before|os tipos file|PSL|clocking block|default sequence|constraint \w+|\$\w+|with \(…\)|IMPURE|\bx1\b/g;
const translated = (en) => {
  const pt = hdlText(en);
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt.replace(LEFT_OUT, ''), ENGLISH, `${en}\n${pt}`);
  assert.doesNotMatch(pt, /undefined|\$[1-9]/, `${en}\n${pt}`);
  return pt;
};

const either = (...a) => a.slice(0, -1).map((x) => `x ? ${JSON.stringify(x)} : `).join('') + JSON.stringify(a.at(-1));
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n');
const FILES = ['architectures.js', 'elaborate.js', 'compile.js', ...['verilog', 'vhdl'].flatMap((d) => fs.readdirSync(path.join(SRC, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))];
const all = FILES.map(read).join('\n');
// the texts another place gives a message, read from the code too: what a VHDL name is of, what a declaration or a label is
const literals = (re) => [...new Set([...all.matchAll(re)].map((m) => m[1]))];
const NAMES = ['identifier', ...literals(/\bexpectId\('([^']+)'\)/g)];
const KINDS = [...new Set([...literals(/\bwhat: '([^']+)'/g), 'shared variable', 'signal', 'function', 'procedure'])];
const STATEMENTS = ['block', 'process', 'generate', 'instance', 'assertion', 'procedure call', 'assignment'];
const CLASSES = [...literals(/\bcls: '([^']+)'/g).filter((x) => x !== 'other'), 'signal', 'variable', 'shared variable', 'function', 'procedure'];
const FOUND = either("'x1'", '"x1"', 'end of file', 'bit-string literal');
const COMMON = { 'this.describe(this.peek())': FOUND, 'this.describe(tok)': FOUND, 'this.describe(t)': FOUND, 'this.describe(prev)': FOUND, 'this.tok.v || this.tok.t': either('x1', 'eof'), 't.v || t.t': either('x1', 'eof') };
const VALUES = {
  'verilog/lexer.js': { bad: either('no digits', 'x, z or ? in a decimal number must be its only digit', "'x' is not a decimal digit", "'9' is not an octal digit", "'9' is not a binary digit", "'9' is not a hexadecimal digit"),
    "size || ''": "'8'" },
  'vhdl/parser.js': { what: either(...NAMES) },
  'architectures.js': { 'architecturesText(mod)': either('', ' (it has x1, x1)'), how: either('', ': instantiate entity work.x1(x1)'), 'b.unsupported': either(...literals(/\bunsupported: "([^"]+)"/g)) },
  'vhdl/labels.js': { 'l.what': either(...STATEMENTS), 'd.what': either(...KINDS), 'n.what': either(...KINDS), where: either('', ' (line 3)', ' (line 3 of a/b.vhd)'), 'l.line': "'4'", 'd.line': "'4'" },
  'vhdl/interface-refs.js': { what: either('generic', 'port', 'parameter'), 'obj.what': either('generic', 'port', 'parameter'), 'obj.line': "'4'" },
  'vhdl/purity.js': { what: either(...CLASSES.map((c) => `uses ${c}`), 'calls impure function', 'calls side-effect procedure'), 'first.line': "'4'" },
  'vhdl/parse-decls.js': { 'this.peek().value': either('access', 'file', 'protected') },
};
// the calls whose text is all made elsewhere, checked there: a message passed on, the limits', a refusal's, a pure function's
// (none: a skip() with no reason, an assertion's node)
const PASSED = new Set(['', 'null', 'message', 'b.unsupported', 'msg', 'm', 'e.message', 'NESTING_MESSAGE', 'STMT_NESTING_MESSAGE', "widthMessage('the number', t.size)", 'includesMessage(m[1])', 'includeTextMessage(m[1])', "refusedMessage(word, word === 'import' || word === 'export' ? `${word} \"${this.peek().v}\"` : word)"]);
// (a declaration's word: never the end of the file, nor a literal)
const NEVER = /^declaration (?!')/;
const NUMBERS = /^(?:MAX_\w+|n \+ 1|mac\.params\.length|base)$/;
const CALLS = /\bthis\.(?:error|warn|fail|diag)\(|\berr\(|\bnew Err\(|\breturn skip\(|\bmessage: |\bunsupported: |\bsay\((?:b\.)?loc, |\bconst msg = |\breport\(d, s, /g;

/** The messages of a source: [{ line, text }]; `others` gets the calls whose text is no text of theirs. */
function messages(file, code, others = []) {
  const out = [], consts = new Map([...Object.entries(COMMON), ...Object.entries(VALUES[file] ?? {})]);
  const sample = (e) => (NUMBERS.test(e) ? '7' : 'x1');
  if (file === 'vhdl/purity.js') consts.set('msg', "'Function x1 is not pure: it uses signal \\'x1\\' at line 4.'");
  for (const m of code.matchAll(CALLS)) {
    let at = m.index + m[0].length;
    if (m[0] === 'err(' && file.endsWith('sv-interfaces.js')) for (let k = 0; k < 2; k++) at = code.indexOf(',', at + expression(code, at).length) + 1;
    const line = code.slice(0, m.index).split('\n').length, psl = file.endsWith('parse-psl.js');
    // (a text in two parts, one after the other: `…` + `…`)
    const said = expression(code, at).replace(/(['"`])\s*\+\s*\1/g, '');
    if (PASSED.has(said) || !/^['"`]|\?/.test(said)) { others.push(`${file}: ${said}`); continue; }
    for (const text of textsOf(said, sample, consts)) {
      if (NEVER.test(text)) continue;
      // (a property's part: skip's words around it)
      out.push({ line, text: m[0] === 'return skip(' ? `${psl ? 'PSL ' : ''}${text}: not checked by the simulation nor by Verify` : text });
    }
  }
  return out;
}

test('#9995 every error and warning of the parsers has its Portuguese, whatever its names', () => {
  const missing = new Set(), seen = new Set(), others = [];
  for (const f of FILES) for (const { line, text } of messages(f, read(f), others)) {
    seen.add(text);
    try {
      const pt = translated(text);
      assert.equal(pt.split('x1').length, text.split('x1').length, `its names kept: ${text}\n${pt}`);
    } catch (e) { missing.add(`${f}:${line}: ${e.message}`); }
  }
  assert.deepEqual([...missing], []);
  assert.deepEqual(others.filter((x) => !PASSED.has(x.slice(x.indexOf(': ') + 2))), [], 'a text the test cannot read');
  assert.ok(seen.size >= 400, `${seen.size} texts`);
});

test('#9995 nothing in the dictionary is left of a text the parsers no longer give', () => {
  const texts = [...FILES.flatMap((f) => messages(f, read(f)).map((m) => m.text)), ...['rand', 'constraint', 'import', 'export'].map((w) => refusedMessage(w)), 'internal parser error: x1'];
  const strings = Object.keys(HDL_SYNTAX_PT).filter((k) => !texts.includes(k));
  const patterns = HDL_SYNTAX_PT_PATTERNS.map(([re]) => re).filter((re) => !texts.some((x) => re.test(x))).map(String);
  assert.deepEqual([strings, patterns], [[], []]);
});

test('#9995 the check itself: a new error is found, its branches apart, and fails with no Portuguese', () => {
  const src = "if (a) this.error(b ? `a gizmo '${n}' here` : 'no gizmo, none', t);\nthis.fail('one more gizmo');\nerrors.push({ line, message: `a gizmo of ${x}` });";
  assert.deepEqual(messages('new.js', src).map((m) => m.text), ["a gizmo 'x1' here", 'no gizmo, none', 'one more gizmo', 'a gizmo of x1']);
  assert.throws(() => translated("a gizmo 'x1' here"), /no Portuguese/);
});

test('#9995 the texts made elsewhere: the limits, the constructs refused, a PSL property\'s own error', () => {
  for (const x of [NESTING_MESSAGE, STMT_NESTING_MESSAGE, widthMessage('the number', 1e9), ...['rand', 'randc', 'constraint', 'import', 'export'].map((w) => refusedMessage(w))]) translated(x);
  assert.equal(hdlText("PSL property not checked by the simulation nor by Verify: expected ')' but found ';'"), "propriedade PSL não verificada pela simulação nem por Verificar: esperava-se ')' mas encontrou-se ';'");
});

const errorsOf = (lang, text) => compile([{ path: lang === 'vhdl' ? 'a.vhd' : 'a.sv', lang, text }]).errors.map((d) => `${d.severity} ${d.line}: ${d.message}\n${diagText(d.message)}`);

test('#9995 the errors of real sources, exactly, in VHDL and in Verilog', () => {
  const HEAD = 'library ieee; use ieee.std_logic_1164.all;\nentity m is port (a : in std_logic; y : out std_logic); end m;\narchitecture r of m is\n';
  const cases = [
    ['vhdl', `${HEAD}begin\ny <= a\nend r;`, ["error 5: expected ';' after 'a'\nesperava-se ';' depois de 'a'"]],
    ['vhdl', `${HEAD}begin\ny <= (a;\nend r;`, ["error 5: expected ')' but found ';'\nesperava-se ')' mas encontrou-se ';'"]],
    ['vhdl', `${HEAD}signal a : std_logic;\nbegin\ny <= a;\nend r;`,
      ["error 4: Redeclaration of symbol a: the signal (line 4) has the name of port 'a' (line 2) of its entity.\nSímbolo a declarado de novo: o sinal (linha 4) tem o nome do porto 'a' (linha 2) da sua entidade."]],
    ['verilog', 'module m(input a, output y);\nassign y = a\nendmodule', ["error 2: expected ';' after 'a'\nesperava-se ';' depois de 'a'"]],
    ['verilog', "module m(output [1:0] y);\nassign y = 2'b12;\nendmodule", ["error 2: bad number literal 2'b12: '2' is not a binary digit\nliteral numérico 2'b12 inválido: '2' não é um algarismo binário"]],
    ['verilog', 'module m(input a, output y);\nassign y = `NADA;\nendmodule', ["error 2: undefined macro `NADA\nmacro `NADA não definida", "error 2: unexpected ';' in expression\n';' inesperado numa expressão"]],
  ];
  for (const [lang, text, want] of cases) assert.deepEqual(errorsOf(lang, text), want, text);
});

test('#9995 how a syntax error is drawn: in Portuguese, the English original in its help, found by the English message', () => {
  const d = { severity: 'error', file: 'a.vhd', line: 4, message: "expected ';' after 'a'" };
  assert.equal(drawnMessage(d), "esperava-se ';' depois de 'a'");
  assert.match(hintTooltip(d), /^\n\nExplicação: [\s\S]+\nComo corrigir: [\s\S]+\nEm inglês: expected ';' after 'a'$/);
  // the parser's own check with an XST number; the same words of a tool's, or of the C compiler's: as written
  const label = { ...d, tool: 'HDLParsers:1202', check: 'label-name', message: "Redeclaration of symbol u: the label of the process (line 4) is also the name of signal 'u' (line 2)." };
  assert.equal(drawnMessage(label), "Símbolo u declarado de novo: a etiqueta do processo (linha 4) é também o nome do sinal 'u' (linha 2).");
  assert.equal(drawnMessage({ ...d, file: 'a.py', message: 'expected one gizmo but found two' }), 'expected one gizmo but found two', 'another language\'s');
  assert.equal(hdlText('parser crashed: x is not a function'), 'erro interno do analisador sintático: x is not a function');
  for (const x of [{ ...d, source: 'console' }, { ...d, tool: 'SilinxC' }, { ...label, check: undefined, source: 'ise' }]) assert.equal(drawnMessage(x), x.message);
});

test('#9995 a line of the interface that says such an error: in Portuguese too, each of several', () => {
  const said = [
    ['the ports are not taken from the top: the top t does not compile: "src/t.v" Line 3: expected \';\' after \'a\'.', 'os portos não são tirados do topo: o topo t não compila: "src/t.v" Linha 3: esperava-se \';\' depois de \'a\'.'],
    ["'t' cannot be elaborated: expected ';' after 'a'; $clog2 is not supported by XST (ISE 14.7); use a constant function instead; the user's own",
      "'t' não elabora: esperava-se ';' depois de 'a'; o $clog2 não é suportado pelo XST (ISE 14.7); use antes uma função constante; the user's own"],
    ["View the Last Capture: the capture's replay does not compile: undefined macro `X", 'Ver a Última Captura: a repetição da captura não compila: macro `X não definida'],
    ["Simulate Bench: fpga: its module m does not compile: expected ')' but found ';'", "Simular a Bancada: fpga: o seu módulo m não compila: esperava-se ')' mas encontrou-se ';'"],
    ["its model build/m.v does not elaborate: 'x' is not declared", "o seu modelo build/m.v não elabora: 'x' não está declarado"],
    ["The ports of the top-level module 'm' cannot be read: top module 'm' not found.", "Os portos do módulo de topo 'm' não podem ser lidos: módulo de topo 'm' não encontrado."],
    ["A's post-map model: build/m.v:4: 'x' is not declared", "o modelo pós-Map de A: build/m.v:4: 'x' não está declarado"],
  ];
  for (const [en, pt] of said) assert.equal(t(en), pt);
});
