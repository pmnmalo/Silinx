// Silinx HLS: a C or C++ source with a bracket that matches none (#10641, core/c-brackets.js), as while it is typed: one
// error at its place, from the check, the C simulation and the synthesis, where the passes before the parser ran for ever
// (C++; C with a struct) or threw; C with no struct keeps the parser's own errors; a source whose brackets match, none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkC } from '../core/c-check.js';
import { simulateC } from '../core/c-interp.js';
import { cToHdl } from '../core/c-hdl.js';
import { parse } from '../core/c-parse.js';
import { unclosedMessage, unopenedMessage, mismatchMessage, UNCLOSED_ANGLE } from '../core/c-brackets.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

const msgs = (ds) => ds.map((d) => `${d.line}:${d.col}: ${d.severity}: ${d.message}`);
function refused(src, file, error) {
  assert.deepEqual(msgs(checkC(src, file, { top: 'top', synthesis: true }).diagnostics), [error], `checkC: ${src}`);
  const s = simulateC(src, { file });
  assert.deepEqual([s.ok, msgs(s.diagnostics)], [false, [error]], `simulateC: ${src}`);
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(src, { file, top: 'top', lang });
    assert.deepEqual([g.ok, msgs(g.diagnostics)], [false, [error]], `${lang}: ${src}`);
  }
}
const EOF = "';' expected before the end of the file";

test('a bracket never closed: the error at it, the innermost one', () => {
  refused('int main() {', 't.cpp', `1:12: error: ${unclosedMessage('{')}`);
  refused('int top(', 't.cpp', `1:8: error: ${unclosedMessage('(')}`);
  refused('int a[', 't.cpp', `1:6: error: ${unclosedMessage('[')}`);
  refused('namespace n {\nint top(int a) { return a; }\n', 't.cpp', `1:13: error: ${unclosedMessage('{')}`);
  refused('struct S {', 't.c', `1:10: error: ${unclosedMessage('{')}`);
  refused('struct S { int x; };\nint top() {\n  struct S s = {1;\n', 't.c', `3:16: error: ${unclosedMessage('{')}`);
});

test('a bracket that closes none, or another\'s', () => {
  refused('int main() { return 0; } }', 't.cpp', `1:26: error: ${unopenedMessage('}')}`);
  refused('int top(int a) {\n  return (a;\n}', 't.cpp', `3:1: error: ${mismatchMessage('(', '}', 2)}`);
});

test('a template\'s or a library type\'s < never closed; a comparison\'s is none', () => {
  refused('template<typename T', 't.cpp', `1:9: error: ${UNCLOSED_ANGLE}`);
  refused('std::vector<int', 't.cpp', `1:12: error: ${UNCLOSED_ANGLE}`);
  assert.deepEqual(parse('int top(int a, int b) { return a < b; }', 't.cpp').errors, []);
});

test('a declaration the file ends in', () => {
  for (const src of ['namespace', 'using namespace', 'template<int N> int']) refused(src, 't.cpp', `2:1: error: ${EOF}`);
});

test('a source cut after any of its characters, or with one bracket fewer: checked, never thrown', () => {
  const src = '#include "hls_stream.h"\ntemplate<int N> struct S { int x[N]; };\nnamespace n { int f(int a) { return (a + 1) * 2; } }\n'
    + 'void top(hls::stream<int> &i, hls::stream<int> &o) {\n  S<2> s = {{1, 2}};\n  for (int k = 0; k < 2; k++) { o.write(i.read() + s.x[k]); }\n}\n';
  assert.deepEqual(parse(src, 't.cpp').errors, []);
  for (let k = 0; k < src.length; k++) {
    parse(src.slice(0, k), 't.cpp');
    if ('()[]{}'.includes(src[k])) assert.equal(parse(src.slice(0, k) + src.slice(k + 1), 't.cpp').errors.length, 1, `without its character ${k}`);
  }
});

test('C with no struct: the parser\'s errors, all of them, as before', () => {
  assert.deepEqual(parse('int f(int x) {\n  return y\n}\nint h( { }', 't.c').errors.map((e) => `${e.line}:${e.col} ${e.message}`),
    ["3:1 ';' expected after 'return', not '}'", "4:8 a type expected, not '{'"]);
});

test('in Portuguese', () => {
  assert.equal(hdlText(unclosedMessage('{')), "'{' nunca é fechado: esperava-se '}' antes do fim do ficheiro");
  assert.equal(hdlText(unopenedMessage(')')), "')' não fecha nenhum '('");
  assert.equal(hdlText(mismatchMessage('(', '}', 2)), "esperava-se ')', para fechar o '(' da linha 2, não '}'");
  assert.equal(hdlText(UNCLOSED_ANGLE), "'<' nunca é fechado: esperava-se '>'");
  assert.equal(hdlText(EOF), "esperava-se ';' antes do fim do ficheiro");
});
