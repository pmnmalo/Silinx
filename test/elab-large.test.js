// The elaborator on a table longer than one call takes arguments (#10356): an aggregate's elements and choices, a case's
// choices, went to push(...), Math.max(...) and Math.min(...), about 110,000 at most ("Maximum call stack size exceeded").
// Each table is made here, and read back by the simulator at its first word, its last and one between.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const N = 131072, AT = [0, 77777, N - 1];
const value = i => (i * 7 + 3) % 251, bin = (x, w) => x.toString(2).padStart(w, '0');
const list = (f, sep = ', ') => Array.from({ length: N }, (_, i) => f(i)).join(sep);

/** The design elaborated with no message, and its q for each address of AT. */
function read(path, text) {
  const lib = compile([{ path, lang: path.endsWith('.v') ? 'verilog' : 'vhdl', role: 'design', text }], { keep: true });
  assert.deepEqual(lib.errors, []);
  const design = elaborate(lib, 'm');
  assert.deepEqual(design.diags, []);
  const sim = new Simulator(design, { maxWaveEvents: 0 }), port = n => design.top.ports.find(p => p.name === n).sig;
  return AT.map((a, k) => {
    sim.force(port('a'), V.fromInt(a, 17));
    sim.run((k + 1) * 1000);
    return V.toNum(port('q').val);
  });
}
const rom = (type, items) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity m is port (a : in unsigned(16 downto 0); q : out std_logic_vector(7 downto 0)); end m;
architecture r of m is
  type t is array (${type}) of std_logic_vector(7 downto 0);
  constant rom : t := (${items});
begin
  q <= rom(to_integer(a));
end r;
`;
const word = i => `"${bin(value(i), 8)}"`;

test('the length is more than one call takes', () => assert.throws(() => Math.max(...Array.from({ length: N }, (_, i) => i)), RangeError));

for (const [name, type, item] of [
  ['its elements in order', `0 to ${N - 1}`, word],
  ['its elements named', `0 to ${N - 1}`, i => `${i} => ${word(i)}`],
  ['its elements named, the bounds the aggregate\'s own', 'natural range <>', i => `${i} => ${word(i)}`],
]) {
  test(`#10356 a VHDL aggregate of ${N} words, ${name}`, { timeout: 120000 }, () => {
    assert.deepEqual(read('m.vhd', rom(type, list(item))), AT.map(value));
  });
}

test(`#10356 a VHDL aggregate of ${N} choices with no context's type`, { timeout: 120000 }, () => {
  const bits = list(i => `${i} => '${i & 1}'`);
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity m is port (a : in unsigned(16 downto 0); q : out std_logic_vector(7 downto 0)); end m;
architecture r of m is begin
  q <= x"5A" when std_logic_vector'(${bits}) = std_logic_vector'(${bits}) else x"00";
end r;
`;
  assert.deepEqual(read('m.vhd', text), [0x5a, 0x5a, 0x5a]);
});

test(`#10356 a Verilog case of ${N} choices`, { timeout: 120000 }, () => {
  const text = `module m(input [16:0] a, output reg [7:0] q);
  always @* case (a)
${list(i => `    17'd${i}: q = 8'd${value(i)};`, '\n')}
    default: q = 8'd0;
  endcase
endmodule
`;
  assert.deepEqual(read('m.v', text), AT.map(value));
});
