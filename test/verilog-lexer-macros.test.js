// Silinx - the Verilog lexer's macro helpers moved out of tokenize (#8888): a `define's text read (defineOf) and a
// macro use's actual arguments read (macroArgs), each against what tokenize makes of the same text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineOf, macroArgs, tokenize } from '../packages/silinx-hdl/src/verilog/lexer.js';

test('defineOf: a name, its parameters (with their defaults) and its body; null for no name', () => {
  assert.deepEqual(defineOf('W 8'), { name: 'W', params: null, body: '8' });
  assert.deepEqual(defineOf('EMPTY'), { name: 'EMPTY', params: null, body: '' });
  assert.deepEqual(defineOf('ADD(a, b) ((a) + (b))'), { name: 'ADD', params: [{ name: 'a' }, { name: 'b' }], body: '((a) + (b))' });
  assert.deepEqual(defineOf('F(x, y = 2 ) x*y'), { name: 'F', params: [{ name: 'x' }, { name: 'y', def: '2' }], body: 'x*y' });
  assert.deepEqual(defineOf('G() 1'), { name: 'G', params: [], body: '1' });
  // a default with parentheses of its own, read to the list's closing one (#8665: UVM's `uvm_report_begin)
  assert.deepEqual(defineOf('B(S, RO=get_ro()) begin RO.x(S); end'), { name: 'B', params: [{ name: 'S' }, { name: 'RO', def: 'get_ro()' }], body: 'begin RO.x(S); end' });
  assert.deepEqual(defineOf('Q(a = ")") a'), { name: 'Q', params: [{ name: 'a', def: '")"' }], body: 'a' });
  assert.deepEqual(defineOf('U(a b'), { name: 'U', params: null, body: '(a b' });
  assert.deepEqual(defineOf('S (x) x'), { name: 'S', params: null, body: '(x) x' });
  assert.equal(defineOf('8bad'), null);
  assert.equal(defineOf(''), null);
});

test('macroArgs: the arguments at depth 0, the newlines they span, where the use ends', () => {
  const at = s => { const ch = k => s[k], has = k => k < s.length; return macroArgs(ch, has, 0); };
  assert.deepEqual(at('(a, b)x'), { args: ['a', 'b'], nl: '', j: 6 });
  assert.deepEqual(at('  ( f(1, 2), {c, d}, [3:0] )'), { args: ['f(1, 2)', '{c, d}', '[3:0]'], nl: '', j: 28 });
  assert.deepEqual(at('(a,\n b,\n c)'), { args: ['a', 'b', 'c'], nl: '\n\n', j: 11 });
  assert.deepEqual(at('()'), { args: [''], nl: '', j: 2 });
  // (a string literal whole, its commas and parentheses its own, #8665)
  assert.deepEqual(at('("a, (b", c)'), { args: ['"a, (b"', 'c'], nl: '', j: 12 });
  assert.deepEqual(at(' x'), { args: [], nl: '', j: 1 });
  // (as tokenize reads them: a use's arguments, its errors)
  const toks = s => { const e = []; const r = tokenize(s, 't.v', e); return [r.tokens.filter(t => t.t !== 'eof').map(t => t.v).join(' '), e.map(x => x.message)]; };
  assert.deepEqual(toks('`define ADD(a, b) ((a) + (b))\nassign y = `ADD(f(1, 2), {c,\n d});'), ['assign y = ( ( f ( 1 , 2 ) ) + ( { c , d } ) ) ;', []]);
  assert.deepEqual(toks('`define F(x, y = 2) x*y\nassign y = `F(3,);'), ['assign y = 3 * 2 ;', []]);
  assert.deepEqual(toks('`define F(x) x\nassign y = `F(1, 2);'), ['assign y = 1 ;', ['macro `F expects 1 argument(s)']]);
  assert.deepEqual(toks('`define 8x 1'), ['', ['bad `define']]);
  assert.deepEqual(toks('`define B(S, RO=get_ro()) RO.x(S)\nassign y = `B(1);'), ['assign y = get_ro ( ) . x ( 1 ) ;', []]);
});
