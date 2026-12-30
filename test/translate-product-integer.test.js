// VHDL translated to Verilog: a vector multiplied by an integer that may not fit it (#11313). numeric_std cuts the integer to the
// vector's width first, whatever the width of the result. The Verilog simulated, against the product worked out here, for a width
// that is known and for one that a generic gives. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const cut = (s, w, v) => (s ? BigInt.asIntN : BigInt.asUintN)(w, BigInt(v));
function translated(text, N, generic, signed) {
  const type = signed ? 'signed' : 'unsigned', inputs = [`x : in ${type}(${generic ? 'N-1' : N - 1} downto 0)`];
  if (/\bi\b/.test(text)) inputs.push(`i : in ${signed ? 'integer' : 'natural'}`);
  const r = translateSource(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (N : positive := ${N}); port (${inputs.join('; ')}; y : out std_logic_vector(39 downto 0)); end;
architecture a of t is constant K : integer := 700; begin
  y <= std_logic_vector(resize(${text}, 40));
end;`, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual([r.ok, r.errors, r.warnings ?? []], [true, [], []], text);
  return r.text;
}
function valueOf(text, x, i) {
  const lib = compile([{ path: 't.v', text }]), design = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...design.diags, ...designChecks(lib, elaborate(lib, 't'))].filter((m) => m.severity !== 'info').map((m) => m.message), []);
  const sim = new Simulator(design, {});
  for (const { name, sig } of design.top.ports) if (name !== 'y') sim.force(sig, V.fromInt(BigInt.asUintN(sig.val.w, BigInt(name === 'x' ? x : i)), sig.val.w, name === 'i'));
  sim.run(1000);
  return V.toBin(design.top.ports.find((p) => p.name === 'y').sig.val);
}
const binary = (v) => BigInt.asUintN(40, v).toString(2).padStart(40, '0');
// [the expression, its integer]; i: the input's
const ROWS = [['x * 300', 300], ['300 * x', 300], ['x * 200', 200], ['x * 100', 100], ['x * 3', 3], ['x * K', 700], ['x * i', null], ['i * x', null], ['x * (-300)', -300], ['x * (-3)', -3]];

test('#11313 a product with an integer cut to the vector\'s width, signed and unsigned, of a known width and of a generic\'s; no warning', () => {
  for (const signed of [true, false]) for (const N of [2, 8, 12]) for (const generic of [false, true]) for (const [text, k] of ROWS) {
    if (!signed && k < 0) continue;
    const verilog = translated(text, N, generic, signed);
    for (const [x, i] of [[-3, 300], [5, 2], [-(2 ** (N - 1)), signed ? -1000 : 1000]]) {
      const want = cut(signed, N, x) * cut(signed, N, k ?? i);
      assert.equal(valueOf(verilog, x, i), binary(want), `${text}, ${signed ? 'signed' : 'unsigned'}, N ${N}, x ${x}, i ${i}: ${verilog}`);
    }
  }
});

test('#11313 the text: what fits stays as it was written, a constant that does not is given its value', () => {
  const y = (text, generic, signed) => /y = (.*);/.exec(translated(text, 8, generic, signed))[1];
  assert.deepEqual([y('x * 100', false, true), y('x * 300', false, true), y('x * 200', false, true)], ['low_40_signed(low_16_signed(x * 100))', 'low_40_signed(low_16_signed(x * 44))', 'low_40_signed(low_16_signed(x * -56))']);
  assert.deepEqual([y('x * 200', false, false), y('x * 300', false, false), y('x * 300', true, false)], ["{{24{1'b0}}, low_16(x * 200)}", "{{24{1'b0}}, low_16(x * 44)}", "{{(N+N)-N{1'b0}}, x} * (300 & {N{1'b1}})"]);
});
