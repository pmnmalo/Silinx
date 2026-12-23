// Verilog translated to VHDL: the low bits of a part-select, of an element of a memory and of a vector whose range is not
// (n-1 downto 0), given to a narrower vector or to one bit. VHDL numbers a slice's elements as its vector does:
// b(7 downto 3)(3 downto 0) is outside its range, b(6 downto 3) is meant. The exact text, and the values against the
// Verilog's own and against numbers worked out here. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const B = 0b10110101, U = 0b11001011, R = 0b01101100;
const low = (x, at, n) => ((x >> at) & (2 ** n - 1)).toString(2).padStart(n, '0');
const parity = (x, at, n) => String([...low(x, at, n)].filter(c => c === '1').length % 2);
const HEAD = 'input [7:0] b, input [11:4] u, input [0:7] r, input signed [7:0] s';
// [the Verilog's output, its bits, its VHDL (null: any), its value]
const CASES = [
  ['b', 4, 'b(3 downto 0)', low(B, 0, 4)],
  ['b[7:3]', 4, 'b(6 downto 3)', low(B, 3, 4)],
  ['b[7:3]', 1, 'b(3)', low(B, 3, 1)],
  ['s[7:3]', 4, 'std_logic_vector(s(6 downto 3))', low(B, 3, 4)],
  ['u', 4, 'u(7 downto 4)', low(U, 0, 4)],
  ['u', 1, 'u(4)', low(U, 0, 1)],
  ['u[10:6]', 3, 'u(8 downto 6)', low(U, 2, 3)],
  ['r', 4, 'r(4 to 7)', low(R, 0, 4)],
  ['r', 1, 'r(7)', low(R, 0, 1)],
  ['r[1:5]', 3, 'r(3 to 5)', low(R, 2, 3)],
  ['r[1:5]', 1, 'r(5)', low(R, 2, 1)],
  // (a reduction written bit by bit)
  ['^u[10:6]', 1, 'u(6) xor u(7) xor u(8) xor u(9) xor u(10)', parity(U, 2, 5)],
  ['^r[1:5]', 1, 'r(5) xor r(4) xor r(3) xor r(2) xor r(1)', parity(R, 2, 5)],
  ['b[7:3] & u[10:6]', 3, null, low((B >> 3) & (U >> 2), 0, 3)],
];

function values(path, text) {
  const lib = compile([{ path, text }]), d = elaborate(lib, 't');
  // (an input, or a part of it, that y does not read: said of the VHDL, which names the bits it takes)
  const messages = [...lib.errors, ...d.diags, ...designChecks(lib, elaborate(lib, 't'))].filter(m => m.severity !== 'info').map(m => m.message).filter(m => !/^Input <.*> is never used\.$/.test(m));
  const sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  for (const [n, x] of Object.entries({ b: B, u: U, r: R, s: B })) if (port.has(n)) sim.force(port.get(n), V.fromInt(BigInt(x), port.get(n).val.w, n === 's'));
  sim.run(1000);
  return { messages, y: V.toBin(port.get('y').val) };
}

for (const [x, n, text, want] of CASES) {
  test(`#9878 ${x} given to ${n} bit${n > 1 ? 's' : ''}`, () => {
    const v = `module t(${HEAD}, output ${n > 1 ? `[${n - 1}:0] ` : ''}y);\n  assign y = ${x};\nendmodule\n`;
    const tr = translateSource(v, { path: 't.v', to: 'vhdl' });
    assert.deepEqual(tr.errors, []);
    if (text) assert.equal(/\n {4}y <= (.*);/.exec(tr.text)[1], text);
    assert.equal(values('t.v', v).y, want, 'the Verilog');
    const h = values('t.vhd', tr.text);
    assert.equal(h.y, want, tr.text);
    assert.deepEqual(h.messages, []);
  });
}

test('#9878 an element of a memory whose elements do not end at 0', () => {
  const v = 'module t(input clk, input [7:0] b, output [3:0] y);\n  reg [11:4] m [0:1];\n  always @(posedge clk) m[0] <= b;\n  assign y = m[0];\nendmodule\n';
  const tr = translateSource(v, { path: 't.v', to: 'vhdl' });
  assert.deepEqual(tr.errors, []);
  assert.match(tr.text, /y <= m\(0\)\(7 downto 4\);/);
});
