// VHDL translated to Verilog: numeric_std's / and mod of a vector whose width a generic gives and an integer that may not fit it (#11223).
// The Verilog, simulated for several values of the generic, against GHDL 6.1.0's values, written here, and against the VHDL. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const TYPES = { c: 'signed(N-1 downto 0)', d: 'signed(N-1 downto 0)', a: 'unsigned(N-1 downto 0)', i: 'integer', k: 'natural' };
const inputsOf = text => Object.keys(TYPES).filter(n => new RegExp(`\\b${n}\\b`).test(text));
const vhdl = (text, N) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (N : positive := ${N}); port (${inputsOf(text).map(n => `${n} : in ${TYPES[n]}; `).join('')}y : out std_logic_vector(N-1 downto 0)); end;
architecture r of t is begin
  y <= std_logic_vector(${text});
end;`;
const translated = (text, N) => {
  const r = translateSource(vhdl(text, N), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
  return r.text;
};
// y, a signed number, for the inputs; the messages of its compilation and its lint: said
function valueOf(path, text, inputs, said = []) {
  const lib = compile([{ path, text }]), design = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...design.diags, ...designChecks(lib, elaborate(lib, 't'))].filter(m => m.severity !== 'info').map(m => m.message), said);
  const sim = new Simulator(design, {}), port = new Map(design.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  for (const n of Object.keys(inputs)) { const { w, s } = port.get(n).t; sim.force(port.get(n), V.fromInt(BigInt.asUintN(w, BigInt(inputs[n])), w, !!s)); }
  sim.run(1000);
  const y = port.get('y').val;
  return Number(BigInt.asIntN(y.w, BigInt(`0b${V.toBin(y)}`)));
}

const UNUSED = ['Input <c> is never used.'];
// [the expression, N, the inputs, y as a signed number, the VHDL's warnings]
const ROWS = [
  // the issue's: 288 in 8 bits, its sign bit kept, is 32
  ['c mod 300', 8, { c: -12 }, 32], ['c mod 300', 12, { c: -12 }, 288], ['c mod 300', 8, { c: 100 }, 100],
  ['(c mod 300) / 5', 8, { c: -12 }, 6], ['(c mod 300) mod 5', 8, { c: -12 }, 2], ['signed(a) mod 300', 8, { a: 244 }, 32],
  ['c mod 5', 8, { c: -1 }, 4], ['c mod 5', 3, { c: -1 }, 0], ['c mod (-300)', 8, { c: 12 }, -32], ['c mod (-300)', 8, { c: 44 }, -128],
  ['c mod i', 8, { c: -12, i: 300 }, 32], ['c mod i', 12, { c: -12, i: 300 }, 288], ['c mod i', 8, { c: 12, i: -300 }, -32], ['c mod k', 8, { c: -12, k: 300 }, 32],
  // a divisor near the largest integer: once added past it, in a width that is known too
  ['c mod 2147483647', 8, { c: 3 }, 3], ['c mod 2147483647', 8, { c: -3 }, 124],
  // the integer divided: its quotient under its own sign; -8 / -1 in 4 bits is -8
  ['300 / c', 8, { c: 1 }, 44], ['300 / c', 8, { c: -1 }, -44], ['300 / c', 12, { c: -1 }, -300], ['i / c', 8, { i: 1000, c: 3 }, 77],
  ['(-8) / c', 4, { c: -1 }, -8], ['(-8) / c', 3, { c: -1 }, -4], ['(-8) / c', 5, { c: -1 }, 8], ['i / c', 4, { i: -8, c: -1 }, -8], ['i / c', 5, { i: -8, c: -1 }, 8],
  // divided by an integer: 0 when it does not fit, for the least value too (a constant 0 in the VHDL, which then says that c is not used)
  ['c / 8', 4, { c: -8 }, 0, UNUSED], ['c / 8', 5, { c: -8 }, -1], ['c / 300', 8, { c: -128 }, 0, UNUSED], ['c / i', 4, { c: -8, i: 8 }, 0], ['c / i', 5, { c: -8, i: 8 }, -1],
  ['(300 / a) / 3', 8, { a: 1 }, 14], ['(300 / a) / 3', 12, { a: 1 }, 100],
];
test('#11223 / and mod of a vector of a generic\'s width and an integer: the package\'s value, whether the integer fits or not; no warning', () => {
  for (const [text, N, inputs, value, said] of ROWS) {
    const at = `${text}, N = ${N}, ${JSON.stringify(inputs)}`;
    assert.equal(valueOf('t.vhd', vhdl(text, N), inputs, said), value, `${at}: the VHDL`);
    assert.equal(valueOf('t.v', translated(text, N), inputs), value, `${at}: the Verilog`);
  }
});

test('#11223 the text: one for every width; what always fits is as it was', () => {
  const of = text => translated(text, 8).match(/assign y = (.*);/)[1];
  assert.equal(of('c mod 300'), "$signed((c % 300 + 300) % 300 & ~$signed({1'b1, {N - 1{1'b0}}}))");
  assert.equal(of('c / 8'), 'N == 4 ? 0 : c / 8');
  for (const [text, verilog] of [['c / 5', 'c / 5'], ['c / (-8)', 'c / -8'], ['c rem 300', 'c % 300'], ['a mod 300', 'a % 300'], ['a / 300', 'a / 300']]) assert.equal(of(text), verilog);
});
