// An array given whole to a task's or a procedure's output or inout argument (#11899): copied in and out where the body, or another argument,
// reaches it too, and where its type has a first value that the body may read; the circuit against the simulator, and the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const X = 'logic [3:0] x [0:1]';
const sv = (task, call = 'k(m);', { array = 'logic [3:0] m [0:1];', guard = '', ff = false } = {}) => [{ path: 't.sv', lang: 'verilog', text: `module t(input logic clk, input logic [3:0] a, b, output logic [3:0] p, q);
  ${array}
  ${task}
  ${ff ? 'initial begin m[0] = 0; m[1] = 0; end\n  always @(posedge clk)' : 'always_comb'} begin ${guard} begin m[0] = a; m[1] = b; ${call} end p ${ff ? '<' : ''}= m[0]; q ${ff ? '<' : ''}= m[1]; end
endmodule
` }];
const vhdl = (params, body, call, { type = 'unsigned(3 downto 0)', to = x => x, of = x => x } = {}) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (a, b : in unsigned(3 downto 0); p, q : out unsigned(3 downto 0)); end;
architecture r of t is type arr is array (0 to 1) of ${type}; begin
  process (all) variable m : arr; procedure k(${params}) is begin ${body} end;
  begin m(0) := ${to('a')}; m(1) := ${to('b')}; ${call}; p <= ${of('m(0)')}; q <= ${of('m(1)')}; end process;
end;
` }];
// the arrays made registers, which Yosys says: m, and the copies
const LIST = (...names) => ['m', ...names].map(n => `Warning: Replacing memory \\${n} with list of registers.`);
const check = async (sources, warnings, clock) => {
  const r = await diffSynth({ name: 't', sources, top: 't', clock, sim: { cycles: 120, clock }, seed: 3 });
  assert.equal(r.status, 'pass', r.reason);
  assert.deepEqual([...new Set(r.warnings.map(w => w.replace(/ See .*/, '').replace(/ from process .*/, '')))].sort(), warnings.sort());
};
const reads = `task automatic k(inout ${X}); x[0] = x[0] + 1; x[1] = m[0]; endtask`;
const INT = { array: 'int m [0:1];' };
// [name, the design, its copies]
const FORMS = [
  ['two arguments given the same array', sv(`task automatic k(inout ${X}, inout logic [3:0] y [0:1]); x[0] = x[0] + 1; y[1] = y[0]; endtask`, 'k(m, m);'), ['p0_k0_v0', 'p0_k0_v1']],
  ['the array read by its name', sv(reads), ['p0_k0_v0']],
  ['the array written by its name', sv(`task automatic k(inout ${X}); m[0] = x[0] + 1; x[1] = x[0]; endtask`), ['p0_k0_v0']],
  ['an output, the array read by its name', sv(`task automatic k(output ${X}); x[0] = 3; x[1] = m[0]; endtask`), ['p0_k0_v0']],
  ['two outputs, the last one stays', sv(`task automatic k(output ${X}, output logic [3:0] y [0:1]); x[0] = a; x[1] = b; y[0] = b; y[1] = 5; endtask`, 'k(m, m);'), ['p0_k0_v0', 'p0_k0_v1']],
  ['written by its name in a task that the body calls', sv(`task automatic j; m[0] = 7; endtask task automatic k(inout ${X}); j; x[1] = x[0]; endtask`), ['p0_k0_v0']],
  ['called twice', sv(reads, 'k(m); k(m);'), ['p0_k0_v0', 'p0_k1_v0']],
  ['a static task', sv(reads.replace('automatic ', '')), ['p0_k0_v0']],
  ['a part of the array', sv(reads.replace('m[0]', 'm[1]'), 'm[2] = a; k(m[1:2]); m[1] = m[2];', { array: 'logic [3:0] m [0:2];' }), ['p0_k0_v0']],
  ['an output of int, read before it is written: 0', sv('task automatic k(output int x [0:1]); x[1] = x[0]; x[0] = a; endtask', 'k(m);', INT), ['p0_k0_v0']],
  ['an output of int, one element not always written', sv('task automatic k(output int x [0:1]); if (a[0]) x[1] = 3; x[0] = a; endtask', 'k(m);', INT), ['p0_k0_v0']],
  ['in VHDL, the array read by its name', vhdl('variable x : inout arr', 'x(0) := x(0) + 1; x(1) := m(0);', 'k(m)'), ['p0_k0_v0']],
  ['in VHDL, two arguments', vhdl('variable x, y : inout arr', 'x(0) := x(0) + 1; y(1) := y(0);', 'k(m, m)'), ['p0_k0_v0', 'p0_k0_v1']],
  ['in VHDL, an out of integers read before it is written', vhdl('variable x : out arr', 'x(1) := x(0); x(0) := to_integer(a);', 'k(m)', { type: 'integer range 0 to 15', to: x => `to_integer(${x})`, of: x => `to_unsigned(${x}, 4)` }), ['p0_k0_v0']],
];
for (const [name, sources, copies] of FORMS) test(`#11899 ${name}`, () => check(sources, LIST(...copies).map(w => w.replace('\\m ', `\\${sources[0].lang === 'vhdl' ? 'p0_v0' : 'm'} `))));

test('#11899 in a clocked process', () => check(sv(reads, 'k(m);', { ff: true, guard: 'if (a[0])' }), LIST('p0_k0_v0'), 'clk'));
test('#11899 where the array keeps its value: one latch for each element, none of the copy', () =>
  check(sv(reads, 'k(m);', { guard: 'if (a[0])' }), [...LIST('p0_k1_v0', 'p0k_k0_v0', 'm_now'), ...[0, 1].map(k => `Warning: Latch inferred for signal \`\\t.\\m[${k}]'`)]));

test('#11899 a vector output of int read before it is written starts at 0', () =>
  check(sv('int n, e; task automatic k(output int x, output int y); y = x; x = a; endtask', 'n = 5; e = a; k(n, e); m[0] = e + n;'), LIST()));

test('#11899 an array reached by its argument alone is that array, as before', () => {
  for (const task of [`task automatic k(inout ${X}); x[0] = x[0] + 1; x[1] = x[0]; endtask`, `task automatic k(output ${X}); x[0] = a; x[1] = x[0] + 1; endtask`])
    assert.doesNotMatch(toVerilog(designOf(sv(task), 't')).text, /p0_k/);
});

// a row of an array of arrays: n[1], or n[a[0]]
const row = (params, body, call = 'k(n[1]);', type = 'logic [3:0]') => [{ path: 't.sv', lang: 'verilog', text: `module t(input logic [3:0] a, b, output logic [3:0] p, q, r, s, u);
  ${type} n [0:1][0:1];
  task automatic k(${params}); ${body} endtask
  always_comb begin p = 0; n[0][0] = a; n[0][1] = b; n[1][0] = a ^ b; n[1][1] = b + 1; ${call} q = n[0][0]; r = n[0][1]; s = n[1][0]; u = n[1][1]; end
endmodule
` }];
const ROWS = [
  ['read by its name too', row(`inout ${X}`, 'x[0] = x[0] + 1; x[1] = n[1][0];')],
  ['only read', row(`inout ${X}`, 'p = x[0] + n[1][1];')],
  ['only read, on a condition of its own array', row(`inout ${X}`, 'if (n[1][0] > 3) p = x[1];')],
  ['the other row read by its name', row(`inout ${X}`, 'x[0] = x[0] + n[0][1]; x[1] = n[0][0];')],
  ['the other row written by its name', row(`inout ${X}`, 'x[0] = x[0] + 1; n[0][0] = x[1];')],
  ['two arguments, two rows', row(`inout ${X}, inout logic [3:0] y [0:1]`, 'x[0] = x[0] + 1; y[1] = x[1];', 'k(n[0], n[1]);')],
  ['two arguments, the same row', row(`inout ${X}, inout logic [3:0] y [0:1]`, 'x[0] = x[0] + 1; y[1] = y[0];', 'k(n[1], n[1]);')],
  ['an output', row(`output ${X}`, 'x[0] = a; x[1] = n[1][0];')],
  ['a row that an input chooses', row(`inout ${X}`, 'x[0] = x[0] + 1; x[1] = n[1][0];', 'k(n[a[0]]);')],
  ['an output of int, read before it is written', row('output int x [0:1]', 'x[1] = x[0]; x[0] = a;', 'k(n[1]);', 'int')],
  ['alone', row(`inout ${X}`, 'x[0] = x[0] + 1; x[1] = x[0];')],
];
for (const [name, sources] of ROWS) test(`#11899 a row of an array of arrays: ${name}`, async () => {
  const r = await diffSynth({ name: 't', sources, top: 't', sim: { cycles: 120 }, seed: 3 });
  assert.equal(r.status, 'pass', r.reason);
  assert.deepEqual(r.warnings.filter(w => !/^Warning: Replacing memory \\\w+ with list of registers\./.test(w)), []);
});
test('#11899 a row of rows is copied too', async () => {
  const text = `module t(input logic [3:0] a, b, output logic [3:0] p, q);
  logic [3:0] n [0:1][0:1][0:1];
  task automatic k(inout logic [3:0] x [0:1][0:1]); x[0][0] = x[0][0] + 1; x[1][1] = n[1][0][0]; endtask
  always_comb begin n[1][0][0] = a; n[1][0][1] = b; n[1][1][0] = a ^ b; n[1][1][1] = 3; k(n[1]); p = n[1][0][0]; q = n[1][1][1]; end
endmodule
`, r = await diffSynth({ name: 't', sources: [{ path: 't.sv', lang: 'verilog', text }], top: 't', sim: { cycles: 120 }, seed: 3 });
  assert.equal(r.status, 'pass', r.reason);
});
