// The design checks in Portuguese (#9995, web/js/i18n-hdl-checks.js): every message of core/lint.js, core/lint-design.js and core/lint-drivers.js, and
// of a source's other checks (core/hdl-check.js, core/reserved.js), read from the code; a new one with no Portuguese fails.
// Real designs' warnings, exactly; how they are drawn (web/js/diaghelp.js: the message, its help with the English original).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { expression, textsOf } from './tool-reasons.js';
import { hdlCheck } from '../core/hdl-check.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let stored = 'pt';
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? stored : null), setItem(k, v) { if (k === 'silinx.lang') stored = v; }, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');
const { HDL_CHECKS_PT, HDL_CHECKS_PT_PATTERNS } = await import('../web/js/i18n-hdl-checks.js');
const { drawnMessage, hintTooltip, hintsLoaded } = await import('../web/js/diaghelp.js');
await hintsLoaded;

const ENGLISH = /\b(?:the|its|it|not|of|is|are|by|and|or|without|that|which|be|used|only|never|should|found|signals?|input|unit|line|lines|assigned|assignment|statement|clock|list|integer without|range:|missing|rename|word|type|current|expected|drivers|loop|block;)\b/i;
const translated = (en) => {
  const pt = hdlText(en);
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt.replace(/'[^']*'|\([^()]*\)/g, ''), ENGLISH, `${en}\n${pt}`);
  assert.doesNotMatch(pt, /undefined|\$[1-9]/, `${en}\n${pt}`);
  return pt;
};

const LINES = "x ? 'lines 4 and 9' : 'a.v line 4 and b.v line 9'";
// (the one that synthesis gives too, written there, #12165)
const EARLY = /earlyReadText = name => (`[^`]+`)/.exec(fs.readFileSync(path.join(ROOT, 'packages', 'silinx-hdl', 'src', 'synth-latch.js'), 'utf8'))[1];
/** The messages of a source: [{ line, text }]: add(…)'s fifth argument, a diagnostic's message. */
function messages(src) {
  const code = src.split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n'), out = [];
  for (const m of code.matchAll(/\badd\((?=')|\bmessage: /g)) {
    let at = m.index + m[0].length;
    if (m[0] === 'add(') for (let k = 0; k < 4; k++) at = code.indexOf(',', at + expression(code, at).length) + 1;
    const said = expression(code, at);
    if (/^e\.message$/.test(said)) continue;   // (an elaboration's: test/i18n-hdl.test.js)
    for (const text of textsOf(said, (e) => (/line|\.w\b/i.test(e) ? '4' : 'x1'), new Map([['lines', LINES], ['earlyReadText(name)', EARLY]]))) out.push({ line: code.slice(0, m.index).split('\n').length, text });
  }
  return out;
}
const FILES = ['lint.js', 'lint-design.js', 'lint-drivers.js', 'hdl-check.js', 'design-size.js', 'reserved.js'];
const texts = () => FILES.flatMap((f) => messages(fs.readFileSync(path.join(ROOT, 'core', f), 'utf8')).map((m) => ({ ...m, f })));

test('#9995 every design check\'s message has its Portuguese, its names kept', () => {
  const missing = [], seen = new Set();
  for (const { f, line, text } of texts()) {
    seen.add(text);
    try {
      const pt = translated(text);
      assert.equal(pt.split('x1').length, text.split('x1').length, `its names kept: ${text}\n${pt}`);
    } catch (e) { missing.push(`${f}:${line}: ${e.message}`); }
  }
  assert.deepEqual(missing, []);
  assert.ok(seen.size >= 28, `${seen.size} texts`);
});

test('#9995 nothing in the dictionary is left of a check there no longer is', () => {
  const said = texts().map((x) => x.text);
  assert.deepEqual(Object.keys(HDL_CHECKS_PT).filter((k) => !said.includes(k)), []);
  assert.deepEqual(HDL_CHECKS_PT_PATTERNS.map(([re]) => re).filter((re) => !said.some((x) => re.test(x))).map(String), []);
});

test('#9995 the check itself: a new check\'s message is found, and fails with no Portuguese', () => {
  const src = "add('gizmo', 'warning', fileOf(p), s.loc?.line ?? 1, `A gizmo <${short(s)}> of ${a ? 'one' : 'two'} parts.`, 'Silinx:1');\nout.push({ line, message: `a gizmo named '${n}'` });";
  assert.deepEqual(messages(src).map((m) => m.text), ['A gizmo <x1> of one parts.', 'A gizmo <x1> of two parts.', "a gizmo named 'x1'"]);
  assert.throws(() => translated('A gizmo <x1> of one parts.'), /no Portuguese/);
});

const check = (file, text) => hdlCheck({ path: file, sources: [{ path: file, lang: /\.vhd$/.test(file) ? 'vhdl' : 'verilog', text }] }).diags;
const VHDL = `library ieee;
use ieee.std_logic_1164.all;
entity t is port (a, b : in std_logic; y : out std_logic); end t;
architecture r of t is
begin
  process (a) begin
    if a = '1' then
      y <= b;
    end if;
  end process;
end r;
`;
const VERILOG = `module t(input clk, input [2:0] d, output reg q);
reg n;
always @(posedge clk) q = d[0];
endmodule
`;

test('#9995 the checks of real designs, exactly, in VHDL and in Verilog, each warning', () => {
  const said = (d) => `${d.severity} ${d.line} ${d.tool}: ${drawnMessage(d)}`;
  assert.deepEqual(check('t.vhd', VHDL).map(said).sort(), [
    'warning 7 Silinx:737: Encontrado um latch de 1 bit para o sinal <y>. As instruções case ou if incompletas podem gerar latches.',
    'warning 8 HDLCompiler:92: b devia estar na lista de sensibilidade do processo',
  ]);
  assert.deepEqual(check('t.v', VERILOG).map(said).sort(), [
    'warning 1 Silinx:647: A entrada <d<2:1>> nunca é usada.',
    'warning 3 Silinx: Atribuição bloqueante (=) a <q> num bloco always com relógio; use uma atribuição não bloqueante (<=).',
  ]);
  // (an error of the rules)
  assert.deepEqual(check('t.vhd', VHDL.replace('y <= b;', 'y <= b; a <= b;')).filter((d) => d.severity === 'error').map(said), ['error 8 HDLCompiler: O objeto <a>, do modo IN, não pode ser alterado.']);
});

test('#9995 how a check is drawn: in Portuguese, the English original in its help; XST\'s own line as XST wrote it', () => {
  const d = check('t.vhd', VHDL).find((x) => x.check === 'latch');
  assert.equal(d.message, 'Found 1-bit latch for signal <y>. Latches may be generated from incomplete case or if statements.', 'the message itself stays English');
  assert.match(hintTooltip(d), /^\n\nExplicação: [\s\S]+\nComo corrigir: [\s\S]+\nEm inglês: Found 1-bit latch for signal <y>\. Latches may be generated from incomplete case or if statements\.$/);
  for (const x of [{ ...d, source: 'console', check: undefined, tool: 'Xst:737' }, { ...d, source: 'ise', check: undefined, tool: 'Xst:737' }]) {
    assert.equal(drawnMessage(x), d.message);
    assert.doesNotMatch(hintTooltip(x), /Em inglês/);
  }
});

test('#9995 a module named with a reserved word, and SystemVerilog in a Verilog file: the checks of a source', () => {
  assert.equal(hdlText("SystemVerilog construct 'logic' in a Verilog file: rename it .sv"), "Construção 'logic' de SystemVerilog num ficheiro Verilog: mude-lhe a extensão para .sv");
  assert.match(hdlText("The module name 'signal' is a reserved word of VHDL and Verilog: rename it (Rename in the Design pane), or its HDL may not compile."), /^O nome do módulo 'signal' é uma palavra reservada de VHDL e Verilog: /);
});
