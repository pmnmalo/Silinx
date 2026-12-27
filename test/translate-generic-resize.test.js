// VHDL translated to Verilog: resize to a width that a generic gives (#11217). A signed value keeps its sign, made wider or
// narrower; two widths written otherwise ('N + 1', the target's '(N)-(0)+1') are one; never an exception. The Verilog simulated, for
// two values of the generic, against numbers worked out by hand and against the VHDL. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

// (the inputs that the expression reads, no others)
const TYPES = { g: 'signed(3 downto 0)', u: 'unsigned(10 downto 0)', c: 'signed(N-1 downto 0)', d: 'signed(N-1 downto 0)', a: 'unsigned(N-1 downto 0)', b: 'unsigned(N-1 downto 0)' };
const inputsOf = text => Object.keys(TYPES).filter(n => new RegExp(`\\b${n}\\b`).test(text));
const vhdl = (text, top, N) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (N : positive := ${N}); port (${inputsOf(text).map(n => `${n} : in ${TYPES[n]}; `).join('')}y : out std_logic_vector(${top} downto 0)); end;
architecture r of t is begin
  y <= std_logic_vector(${text});
end;`;
const translated = (text, top, N = 8) => translateSource(vhdl(text, top, N), { path: 't.vhd', to: 'verilog' });
// y for the inputs, with no message of its compilation nor its lint
function valueOf(path, text, inputs) {
  const lib = compile([{ path, text }]), design = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...design.diags, ...designChecks(lib, elaborate(lib, 't'))].filter(m => m.severity !== 'info').map(m => m.message)
    .filter(m => !/^Input <\w<[\d:]+>> is never used\.$/.test(m)), []);   // (a slice read: the bits it leaves)
  const sim = new Simulator(design, {}), port = new Map(design.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  for (const n of Object.keys(inputs)) { const w = port.get(n).val.w; sim.force(port.get(n), V.fromInt(BigInt.asUintN(w, BigInt(inputs[n] ?? 0)), w, false)); }
  sim.run(1000);
  return V.toBin(port.get('y').val);
}
const binary = (v, w) => BigInt.asUintN(w, BigInt(v)).toString(2).padStart(w, '0');

// [the expression, y's left bound, its Verilog, the inputs, its value, y's length for N]
const ROWS = [
  ['resize(g, N + 1)', 'N', "$signed(g < 0 ? g | $signed({1'b1, {N{1'b0}}}) : g & ~$signed({1'b1, {N{1'b0}}}))", { g: -3 }, -3, N => N + 1],
  ['resize(g, N - 1)', 'N-2', null, { g: -3 }, -3, N => N - 1],
  ['resize(g(2 downto 0), N)', 'N-1', null, { g: -3 }, -3, N => N],
  ['resize(c(4 downto 0), N)', 'N-1', null, { c: -16 }, -16, N => N],
  ['resize(c, N + 1)', 'N', 'c', { c: -16 }, -16, N => N + 1],
  ['resize(c, N + 1)', 'N+1-1', 'c', { c: -16 }, -16, N => N + 1],
  ['resize(not c, N + 1)', 'N', '$signed(~c)', { c: 5 }, -6, N => N + 1],
  ['resize(c - d, N + 1)', 'N', '$signed(c - d)', { c: 5, d: 9 }, -4, N => N + 1],
  ['resize(g, N)', 'N-1', null, { g: -3 }, -3, N => N],
  ['resize(c, 2*N)', '2*N-1', 'c', { c: -16 }, -16, N => 2 * N],
  // (two of them added, once refused)
  ['resize(c, N + 1) - resize(d, N + 1)', 'N', 'c - d', { c: -16, d: 9 }, -25, N => N + 1],
  // a signed read as unsigned: zeros
  ['resize(unsigned(c), N + 1)', 'N', '$unsigned(c)', { c: 5 }, 5, N => N + 1],
  ['resize(unsigned(not c), N + 1)', 'N', null, { c: -1 }, 0, N => N + 1],
  ['resize(a, N + 1) + resize(b, N + 1)', 'N', 'a + b', { a: 63, b: 63 }, 126, N => N + 1],
  ['resize(a, N - 1)', 'N-2', 'a', { a: 33 }, 33, N => N - 1],
  // an unsigned widened, then read as signed: zeros on its left (a stack overflow, once)
  ['signed(resize(a, N + 3))', 'N+2', "$signed({{(N + 3)-N{1'b0}}, a})", { a: 127 }, 127, N => N + 3],
  ['resize(signed(resize(a + b, N + 1)), N + 3)', 'N+2', null, { a: 63, b: 63 }, 126, N => N + 3],
  ['signed(resize(a, N + 1)) - signed(resize(b, N + 1))', 'N', null, { a: 5, b: 100 }, -95, N => N + 1],
  ['-signed(resize(a, N + 1))', 'N', null, { a: 100 }, -100, N => N + 1],
];
test('#11217 resize to a generic\'s width: the sign kept, the values of the VHDL, for two values of the generic; no warning', () => {
  for (const [text, top, verilog, inputs, value, length] of ROWS) for (const N of [8, 7]) {
    const r = translated(text, top, N);
    assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
    if (verilog) assert.match(r.text, new RegExp(`assign y = ${verilog.replace(/[$()[\]+*{}|?]/g, '\\$&')};`), text);
    const expected = binary(value, length(N));
    assert.equal(valueOf('t.vhd', vhdl(text, top, N), inputs), expected, `${text}, N = ${N}: the VHDL`);
    assert.equal(valueOf('t.v', r.text, inputs), expected, `${text}, N = ${N}: the Verilog`);
  }
  // (a value whose bits above the sign's differ: zeros of an unsigned one)
  assert.equal(valueOf('t.v', translated('resize(unsigned(c), N + 1)', 'N').text, { c: -1 }), '011111111');
});

// [the expression, y's left bound, N, the inputs, y as a signed number]: made narrower, or wider for one value of the generic alone
const NARROW = [
  ['resize(c, N - 1)', 'N-2', 8, { c: -3 }, -3], ['resize(c, N - 1)', 'N-2', 8, { c: 100 }, 36], ['resize(c, N - 1)', 'N-2', 8, { c: -100 }, -36],
  ['resize(c, 4)', '3', 8, { c: 100 }, 4], ['resize(c, 4)', '3', 8, { c: -100 }, -4], ['resize(c, 4)', '3', 3, { c: -3 }, -3],
  ['resize(resize(c, N + 2), N)', 'N-1', 8, { c: -100 }, -100],
  ['resize(g, N)', 'N-1', 3, { g: 5 }, 1], ['resize(g, N)', 'N-1', 3, { g: -7 }, -3], ['resize(g, N)', 'N-1', 2, { g: -6 }, -2],
  ['resize(g(2 downto 0), N)', 'N-1', 2, { g: 2 }, 0], ['resize(g, N) + c', 'N-1', 3, { g: 5, c: 1 }, 2],
  // an unsigned read as signed: its low bits, the left one its sign
  ['signed(resize(a(2 downto 0), N))', 'N-1', 8, { a: 7 }, 7], ['signed(resize(a(2 downto 0), N))', 'N-1', 3, { a: 7 }, -1],
  ['signed(resize(u, N))', 'N-1', 8, { u: 200 }, -56], ['signed(resize(u, N))', 'N-1', 12, { u: 2000 }, 2000],
  ['signed(resize(a * b, 2*N + 1))', '2*N', 8, { a: 255, b: 255 }, 65025], ['resize(c * d, 2*N + 1)', '2*N', 8, { c: -128, d: 127 }, -16256],
  // an operation of an unsigned made of a signed, and an integer
  ['resize(unsigned(d) + 1, N + 1)', 'N', 8, { d: -1 }, 0], ['resize(unsigned(d) + 1, N + 1)', 'N', 8, { d: -2 }, 255],
  // 11 bits in a product, for an N below and above them
  ['signed(resize(u, N + 1) * a)', '2*N', 4, { u: 2047, a: 3 }, 93], ['signed(resize(u, N + 1) * a)', '2*N', 12, { u: 2047, a: 3 }, 6141],
  // a borrow is not shifted in
  ['shift_right(resize(a, N + 3) - 2, 1)', 'N+2', 8, { a: 0 }, 1023],
  ['shift_right(signed(resize(u, N + 1) or resize(a, N + 1)), 3)', 'N', 1, { u: 1748, a: 1 }, 0],
];
test('#11217 made narrower, or narrower for some values of the generic: the sign and the low bits, as numeric_std\'s resize; no warning', () => {
  for (const [text, top, N, inputs, value] of NARROW) {
    const at = `${text}, N = ${N}`, r = translated(text, top, N), signedOf = y => Number(BigInt.asIntN(y.length, BigInt(`0b${y}`)));
    assert.deepEqual([r.errors, r.warnings ?? []], [[], []], at);
    assert.equal(signedOf(valueOf('t.vhd', vhdl(text, top, N), inputs)), value, `${at}: the VHDL`);
    assert.equal(signedOf(valueOf('t.v', r.text, inputs)), value, `${at}: the Verilog`);
  }
});

test('#11217 never an exception; what the Verilog cannot say is refused with a message', () => {
  // each a stack overflow, once
  for (const [text, top] of [['resize(signed(a), N + 1)', 'N'], ['resize((-(not c)), N + 2)', 'N+1'], ['resize(resize(d, N), N + 2)', 'N+1'], ['resize((resize(c, N) + c), N + 1)', 'N'],
    ['signed(resize(resize(b, N - 2), N - 1))', 'N-2']]) {
    const r = translated(text, top);
    if (/N - 2/.test(text)) assert.deepEqual(r.errors.map(e => [e.message, e.line]), [["a signed operation of a width that is a generic's, read at another width, cannot be translated to Verilog", 4]]);
    else assert.deepEqual(r.errors, [], text);
  }
});
