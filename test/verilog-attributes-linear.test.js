// Verilog's attribute instances, (* ram_style = "block", keep *), read in time linear with their length (#10561): the
// regular expression that read them went back to each letter of a name, or each space after it, that no '=', comma or end
// follows. The names and values are what they were; the time by the ratio of two lengths, not by a limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../packages/silinx-hdl/src/verilog/lexer.js';

const read = text => {
  const errs = [], { tokens } = tokenize(`(*${text}*) module m; endmodule\n`, 'm.v', errs);
  assert.deepEqual(errs, []);   // (no error, no warning)
  assert.equal(tokens[0].v, 'module');
  return tokens[0].attrs;
};

test('#10561 an attribute instance: its names, their values, what is not one passed', () => {
  for (const [text, want] of [
    [' keep ', { keep: 1 }],
    [' ram_style = "block", keep', { ram_style: 'block', keep: 1 }],
    [' a = 3 , b="x, y" ,c = 4\'b1010 ', { a: '3', b: 'x, y', c: "4'b1010" }],
    [' a = "x" "y", b', { a: 'x" "y', b: 1 }],          // (more than a string: up to the comma)
    [' a = "x, b = 2', { a: 'x', b: '2' }],               // (a string not closed)
    [' a = "q\\"r, s", b', { a: 'q\\"r, s', b: 1 }],
    [' a =, b', { b: 1 }],                                 // (no value: no attribute)
    [' a = , b', { a: '', b: 1 }],
    [' a - b, c', { b: 1, c: 1 }],
    [' 1x, $y, z$1', { x: 1, y: 1, z$1: 1 }],
    [' a\n =\n 1,\n b\n', { a: '1', b: 1 }],
    [' - ', {}],
  ]) assert.deepEqual(read(text), want, text);
});

const ms = text => { const t = performance.now(); read(text); return performance.now() - t; };

test('#10561 sixteen times the length, about sixteen times the time (two hundred and fifty-six before)', () => {
  const N = 2000, TIMES = 16;
  for (const [what, text] of [
    ['a long name', n => ` ${'a'.repeat(n)}- `],
    ['spaces after a name', n => ` a${' '.repeat(n)}- `],
    ['names with no comma', n => ` ${'a '.repeat(n / 2)}- `],
    ['strings not closed', n => ' a="\\"'.repeat(n / 6)],
  ]) {
    const short = text(N), long = text(TIMES * N);
    // (the fastest read of each: what else runs on the machine only adds to one, so more reads when they are far apart)
    let a = Infinity, b = Infinity;
    for (let k = 0; k < 10 && (k < 2 || b / a >= 4 * TIMES); k++) { a = Math.min(a, ms(short)); b = Math.min(b, ms(long)); }
    assert.ok(b / a < 4 * TIMES, `${what}: ${(b / a).toFixed(1)} times the time`);
  }
});
