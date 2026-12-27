// The elaboration's and the simulator's errors in Portuguese (#9788, web/js/i18n-hdl.js, web/js/i18n-hdl-sv.js): every text
// packages/silinx-hdl/src gives an error, a warning or a simulator's message, read from the code (its ternaries' branches
// apart, its other ${…} filled); a new one with no Portuguese fails. Real designs' messages, exactly; how they are drawn
// (web/js/diaghelp.js: the message, its help with the English original), and what stays as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { expression, textsOf } from './tool-reasons.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { NESTING_MESSAGE, STMT_NESTING_MESSAGE } from '../packages/silinx-hdl/src/util.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let stored = 'pt';
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? stored : null), setItem(k, v) { if (k === 'silinx.lang') stored = v; }, removeItem() {} }, configurable: true, writable: true });
const { diagText, t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');
const { drawnMessage, hintTooltip, hintsLoaded } = await import('../web/js/diaghelp.js');
await hintsLoaded;

// (an English word of a sentence; the names and the quoted keywords left out first)
const ENGLISH = /\b(?:the|its|not|of|is|are|by|or|and|without|that|which|cannot|be|supported|used|only|outside|inside|before|after|here|write|assignment|statements?|expression|reads?|value|takes?|has|have|given|called|missing|unknown|unsupported|declared|assigned|driven|string's|argument|arguments|property|method|class|field|element|bits wide)\b/i;
const NAMES = /'value\b|\$value\$plusargs|solve … before|\(subtype t is .* is\)|'[^' ]*'|"[^"]*"|\([^()]*\)|typedef class/g;
const translated = (en) => {
  const pt = hdlText(en);
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt.replace(NAMES, ''), ENGLISH, `${en}\n${pt}`);
  assert.doesNotMatch(pt, /undefined|\$[1-9]|\$\$/, `${en}\n${pt}`);
  return pt;
};

// what a name of a file's messages stands for, when it is a text of its own (an expression, as the code writes it)
const either = (a, b) => `x ? ${JSON.stringify(a)} : ${JSON.stringify(b)}`;
const VALUES = {
  'elab-instance.js': { 'architecturesText(mod)': either('', ' (it has inv, buf)'), what: either('the result of an operator on a signal', 'indexed by a signal') },
  'sv-class.js': { what: either("property 'x1'", "method 'x1'") },
  'sv-cover.js': { what: either('option.x1', 'type_option.x1') },
  'sv-dpi.js': { what: either('import "DPI-C" function x1', 'export "DPI-C" function x1'), 'n.what': '\'import "DPI-C" function x1\'',
    'typeText(args[k].t)': either('an array of strings', 'a 80-bit value'), 'typeText(t)': either('an open array', 'a queue'), 'typeText(bad.t)': "'an array of arrays'", 'typeText(fn.retT)': "'a dynamic array'" },
  'sv-mailbox.js': { "(spec.args[0] === spec.args[1] ? 'one argument' : 'at most one argument')": either('one argument', 'at most one argument') },
  'sv-queue.js': { 'name(q.t)': either('a queue', 'a dynamic array'), 'what(t)': either('an associative array', 'an array') },
  'sv-rand.js': { what: either('random property', 'constraint') },
  'sv-stream.js': { 'typeText(n.t)': either('a real', 'a class handle'), 'typeText(src.t)': either('a string', 'an associative array') },
  'sv-vif.js': { 'vifName(vt)': "'virtual interface x1.x1'", 'vifName(t)': "'virtual interface x1'", kind: either('signal', 'clocking block'), what: "x ? 'read' : y ? 'written' : z ? 'waited on' : 'driven'" },
};
// the texts that carry only another's words: the design's own ($fatal, $error as it is elaborated), the C interpreter's
// (a randomize()'s failure: its `what` is a class's name, not modeNode's; tested with real texts below)
const FAILED = /(?:^(?:random property|constraint)|class '(?:random property|constraint)') failed at /;
const AS_WRITTEN = new Set(['x1: x1', 'import "DPI-C" function x1: x1']);

/** The messages of a source: [{ line, text }], a call's text its first argument (diag(…): its second). */
function messages(file, src, fill = 'x1') {
  const code = src.split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n'), out = [];
  const consts = new Map(Object.entries(VALUES[file] ?? {}));
  for (const m of code.matchAll(/\bconst (WHAT|TAKES) = /g)) consts.set(m[1], expression(code, m.index + m[0].length));
  for (const m of code.matchAll(/\bnew (?:Elab|Sim)Error\(|\bdiag\(|\bemit\(\{ kind: '(?:error|warning)', text: /g)) {
    let at = m.index + m[0].length;
    if (m[0] === 'diag(') at = code.indexOf(',', at + expression(code, at).length) + 1;
    const line = code.slice(0, m.index).split('\n').length;
    for (const text of textsOf(expression(code, at), () => fill, consts)) if (/[a-z]{3}/i.test(text) && / /.test(text.trim())) out.push({ line, text });
  }
  return out;
}

test('#9788 every error and warning of the elaboration and of the simulator has its Portuguese, whatever its names', () => {
  const dir = path.join(ROOT, 'packages', 'silinx-hdl', 'src'), missing = new Set(), seen = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const fill of ['x1', '\\a+b\\']) for (const { line, text } of messages(f, src, fill)) {
      if (AS_WRITTEN.has(text.replaceAll('\\a+b\\', 'x1')) || FAILED.test(text)) continue;
      if (fill === 'x1') seen.add(text);
      try {
        const pt = translated(text);
        if (fill === 'x1') assert.equal(pt.split('x1').length, text.split('x1').length, `its names kept: ${text}\n${pt}`);
      } catch (e) { missing.add(`${f}:${line}: ${e.message}`); }
    }
  }
  assert.ok(seen.size >= 360, `${seen.size} texts`);
  assert.deepEqual([...missing], []);
});

test('#9788 the check itself: a new error is found, its branches apart, and fails with no Portuguese', () => {
  const src = "if (a) throw new ElabError(b ? `a gizmo '${n.name}' here` : 'no gizmo, none', loc);\n// throw new SimError('a comment')\ndiag(E, `a gizmo of ${x}`, loc, 'warning');\nthrow new SimError(msg);";
  assert.deepEqual(messages('new.js', src).map((m) => m.text), ["a gizmo 'x1' here", 'no gizmo, none', 'a gizmo of x1']);
  assert.throws(() => translated("a gizmo 'x1' here"), /no Portuguese/);
});

test('#9788 the texts made elsewhere: the limits, the faults of Silinx, why a randomize() failed, a covergroup\'s new', () => {
  const said = [
    [NESTING_MESSAGE, /^expressão com mais de \d+ níveis de encaixe \(parênteses, chamadas, operadores unários\)$/],
    [STMT_NESTING_MESSAGE, /^instrução com mais de \d+ níveis de encaixe \(blocos, if, case, ciclos, generates\)$/],
    ['internal error reading this file: x is not a function', /^erro interno ao ler este ficheiro: x is not a function$/],
    ["internal error elaborating 'm': x is not a function", /^erro interno ao elaborar 'm': x is not a function$/],
    ['randomize() of class \'packet\' failed at 10 ns: a, b: "constraint c (line 4)", "randomize() with (line 9)" cannot all be met',
      /^randomize\(\) da classe 'packet' falhou em 10 ns: a, b: "constraint c \(line 4\)", "randomize\(\) with \(line 9\)" não podem ser todas cumpridas$/],
    ['std::randomize() failed at 0 ps: "std::randomize() with (line 9)" is never met', /^std::randomize\(\) falhou em 0 ps: "std::randomize\(\) with \(line 9\)" nunca é cumprida$/],
    ["new of covergroup 'cg'(…): null handle: its sample() called", /^new do covergroup 'cg'\(…\): handle null: chamado o seu sample\(\)$/],
    ['index 9 out of range 0 to 3 (in tb/dut/p1)', /^índice 9 fora dos limites 0 to 3 \(em tb\/dut\/p1\)$/],
  ];
  for (const [en, pt] of said) assert.match(hdlText(en), pt);
  // (the rest of the messages: a design's own, one no check of Silinx's gives: as they are)
  for (const en of ["';' expected before 'end'", 'the counter overflowed', 'signal x is never used']) assert.equal(hdlText(en), en);
});

const errorsOf = (lang, text, top) => {
  const lib = compile([{ path: lang === 'vhdl' ? 'a.vhd' : 'a.sv', lang, text }]), design = elaborate(lib, top);
  return { design, said: [...lib.errors, ...design.diags].map((d) => d.message) };
};

test('#9788 the errors of real designs, exactly, in VHDL and in Verilog', () => {
  const cases = [
    ['verilog', 'module m(input a, output y);\nassign y = a & b2[0];\nsub u(.a(a));\nendmodule', "module/entity 'sub' not found (instance 'u')", "módulo / entidade 'sub' não encontrado (instância 'u')"],
    ['verilog', 'module m;\nspecparam d = 1;\nparameter p = d;\nendmodule', "'d' is a specparam: the value of a parameter or a localparam cannot use it", "'d' é um specparam: o valor de um parameter ou de um localparam não o pode usar"],
    ['vhdl', 'library ieee; use ieee.std_logic_1164.all;\nentity m is port (a : in std_logic; y : out std_logic); end m;\narchitecture r of m is begin\ny <= a and nada;\nend r;', "'nada' is not declared", "'nada' não está declarado"],
  ];
  for (const [lang, text, en, pt] of cases) {
    const { said } = errorsOf(lang, text, 'm');
    assert.ok(said.includes(en), `${en}\n${said.join('\n')}`);
    assert.equal(diagText(en), pt);
  }
});

test('#9788 a run\'s error, exactly: the simulator\'s own, with where it is', () => {
  const { design, said } = errorsOf('verilog', 'module tb;\ninteger i;\ninitial begin i = 0; forever i = i + 1; end\nendmodule', 'tb');
  assert.deepEqual(said, []);
  const log = [], sim = new Simulator(design);
  sim.onLog = (e) => log.push(e);
  sim.run?.(1000n);
  const e = [...sim.log, ...log].find((x) => x.kind === 'error');
  assert.ok(e, 'the run says its error');
  assert.equal(e.proc, undefined, 'the simulator\'s own, not a report of the design\'s');
  assert.notEqual(diagText(e.text), e.text);
  assert.match(diagText(e.text), / \(em tb\/[^)]*\)$/);
});

test('#9788 how a message is drawn: in Portuguese, its English original in its help, found by the English message', () => {
  const known = { severity: 'error', tool: 'HDLCompiler', file: 'a.vhd', line: 4, message: "'nada' is not declared" };
  assert.equal(drawnMessage(known), "'nada' não está declarado");
  assert.match(hintTooltip(known), /^\n\nExplicação: [\s\S]+\nComo corrigir: [\s\S]+\nEm inglês: 'nada' is not declared$/);
  // (a message with no explanation: its original alone)
  const bare = { ...known, message: 'generate loop does not terminate' };
  assert.equal(hintTooltip(bare), '\n\nEm inglês: generate loop does not terminate');
  // the simulator's own; a design's own message, a tool's line: as written, no original
  const run = { severity: 'error', tool: 'SSim', source: 'sim', message: 'sqrt of a negative real (in tb/p)' };
  assert.equal(drawnMessage(run), 'sqrt de um real negativo (em tb/p)');
  for (const d of [{ ...run, message: 'expression is not constant', proc: 'p' }, { ...known, source: 'console', tool: 'Xst' }, { ...known, tool: 'gcc' }]) {
    assert.equal(drawnMessage(d), d.message);
    assert.doesNotMatch(hintTooltip(d), /Em inglês/);
  }
  // (a line of the interface's own: its drawing)
  assert.equal(drawnMessage({ ...known, draw: () => 'x' }), 'x');
  assert.equal(t('In English'), 'Em inglês');
});

test('#9788 in English nothing is translated, and the dictionary is loaded only with Portuguese, never at start-up', () => {
  const src = fs.readFileSync(path.join(ROOT, 'web', 'js', 'i18n.js'), 'utf8');
  assert.match(src, /if \(lang === 'pt' && !hdlText\) \(\{ hdlText \} = await import\('\.\/i18n-hdl\.js'\)\)/);
  for (const f of fs.readdirSync(path.join(ROOT, 'web', 'js')).filter((x) => x.endsWith('.js') && x !== 'i18n-hdl.js')) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'web', 'js', f), 'utf8'), /^import .*i18n-hdl(?:-sv)?\.js/m, f);
  }
});

test('#9788 every place that shows these messages draws them through drawnMessage or diagText', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'web', 'js', f), 'utf8');
  assert.match(read('console.js'), /drawnMessage\(d\)\}` : drawnMessage\(d\)\)/);
  assert.match(read('editor.js'), /\$\{drawnMessage\(d\)\}\$\{hintTooltip\(d\)\}/);
  assert.match(read('processes.js'), /line\(drawnMessage\(d\)\)/);
  assert.match(read('viewers.js'), /line\(drawnMessage\(d\)\)/);
  assert.match(read('isim-console.js'), /tag \+ diagText\(text\)/);
});
