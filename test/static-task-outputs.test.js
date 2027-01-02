// A static Verilog task's output argument keeps its value from one call to the next, as its variables (IEEE 1364-2005, 10.2.3; #12149): one that the
// task may read before it assigns it is one register, or latch, for all the calls of a block. Through Yosys to the netlist, against the simulator,
// with the exact warnings. Each form gives its outputs a known value at some cycle: one that stays unknown would compare with nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';

const module = (body, task, decls = '') => `module t(input logic clk, input logic [3:0] a, b, output logic [3:0] p, q);
  ${decls}
  ${task}
  ${body}
endmodule
`;
const source = text => [{ path: 't.sv', lang: 'verilog', text }];
const CLK = 'always @(posedge clk) ', WORDS = 'logic [3:0] m [0:1];', PAIR = 'output logic [3:0] x, output logic [3:0] y';
const ARRAY = 'task k(output logic [3:0] x [0:1]); x[1] = x[0]; x[0] = a; endtask', VECTORS = `task k(${PAIR}); y = x; x = a; endtask`;
const NEXT = 'task k(output logic [3:0] s); s = b[0] ? a : s + 1; endtask', READ = 'begin k(m); p <= m[0]; q <= m[1]; end';
const memory = w => /^Warning: Replacing memory \\(\w+) with list of registers/.exec(w)?.[1] ?? /Latch inferred for signal `\\t\.\\(\S+)' from/.exec(w)?.[1] ?? w;

// name: [the text, the arrays made registers and the latches that Yosys says]
const FORMS = {
  'a whole array, its actual changed between the calls': [module(`${CLK}begin m[0] = 5; m[1] = a; ${READ} end`, ARRAY, WORDS), ['m', 'p0_v0']],
  'vectors, their actuals changed between the calls': [module(`${CLK}begin m = 5; n = a; k(m, n); p <= m; q <= n; end`, VECTORS, 'logic [3:0] m, n;'), []],
  'two calls with other actuals': [module(`${CLK}begin k(p, q); if (b[0]) k(q, p); end`, VECTORS), []],
  'parts of a vector': [module(`${CLK}begin k(p[1:0], q[3:2]); k(p[3:2], q[1:0]); end`, 'task k(output [1:0] x, output [1:0] y); begin y = x; x = a[1:0]; end endtask'), []],
  'a row of an array of arrays': [module(`${CLK}begin k(m[1]); p <= m[1][0]; q <= m[1][1]; end`, ARRAY, 'logic [3:0] m [0:1][0:1];'), ['m', 'p0_v0']],
  'an array of the opposite direction': [module(`${CLK}${READ}`, ARRAY, 'logic [3:0] m [1:0];'), ['m', 'p0_v0']],
  'a row of the opposite direction': [module(`${CLK}begin k(m[1]); p <= m[1][0]; q <= m[1][1]; end`, ARRAY, 'logic [3:0] m [0:1][1:0];'), ['m', 'p0_v0']],
  'assigned on one path, then read': [module(`${CLK}k(p, q);`, `task k(${PAIR}); if (b[0]) x = a; y = x; endtask`), []],
  'assigned on one path, then read, in a combinational block': [module('logic [3:0] u; always_comb begin u = a ^ b; k(p, q); end', `task k(${PAIR}); if (b[0]) x = a; y = x; endtask`), ['p0_v0']],
  'before a return': [module(`${CLK}k(p, q);`, `task k(${PAIR}); y = x; if (b[0]) return; x = a; endtask`), []],
  'the actual assigned after the call': [module(`${CLK}begin k(p); q <= p; p = b; end`, NEXT), []],
  'one variable given to both: the last has it': [module(`${CLK}begin k(p, p); q <= p; end`, VECTORS), []],
  'one variable given to an output and an inout': [module(`${CLK}begin k(p, p); q <= p; end`, 'task k(output logic [3:0] x, inout logic [3:0] y); y = b == 3 ? 0 : x ^ y ^ a; x = b; endtask'), []],
  'in a task that a task calls': [module(`${CLK}o(p, q);`, `${VECTORS}\n  task o(${PAIR}); if (b[0]) x = a; y = x; k(y, x); x = x ^ b; endtask`), []],
  'in a loop': [module(`${CLK}for (int i = 0; i < 3; i++) k(p, q);`, `task k(${PAIR}); y = x; x = a + (b[0] ? 0 : y); endtask`), []],
  'an automatic task\'s: nothing kept': [module(`${CLK}k(p, q);`, 'task automatic k(output logic [3:0] x, output logic [3:0] y); x = a; y = x; endtask'), []],
  'given before it is read: none kept': [module('logic [3:0] u; always_comb begin u = a; k(p, q); end', `task k(${PAIR}); x = a; y = x; endtask`), []],
};
for (const [name, [text, warnings]] of Object.entries(FORMS)) {
  test(`#12149 a static task's output, ${name}: the circuit is the simulation's`, { timeout: 120000 }, async () => {
    const clock = text.includes('posedge') ? 'clk' : undefined;
    const r = await diffSynth({ name: 't', sources: source(text), top: 't', clock, sim: { cycles: 120, clock }, seed: 5 });
    assert.deepEqual([r.status, r.reason ?? null, r.warnings.map(memory).sort()], ['pass', null, warnings]);
  });
}

test('#12149 two blocks that call the task: each has its own output in the circuit, and a warning names it, not an output that keeps nothing', () => {
  const said = (task, calls) => toVerilog(designOf(source(module(calls, task)), 't')).warnings;
  const two = `${CLK}k(p);\n  ${CLK}k(q);`;
  assert.deepEqual(said(NEXT, two), ["task k: its output 's' keeps its value from one call to the next, and more than one always block calls it: in the circuit each block has its own (line 3)"]);
  assert.deepEqual(said('task k(output logic [3:0] s); s = a; endtask', two), []);
  assert.deepEqual(said(VECTORS, `logic [3:0] u, v; ${CLK}k(p, u);\n  ${CLK}k(q, v);`).map(w => /its output '(.)'/.exec(w)[1]), ['x']);
});
