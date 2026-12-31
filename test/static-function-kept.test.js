// A static Verilog function's own variables and its result keep their value from one call to the next (IEEE 1364-2005, 10.4.1; #12099): what a call may
// leave as it was is one latch, or one register, for all the calls of a block. Through Yosys to the netlist, against the simulator, with the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { functionsAsTasks } from '../packages/silinx-hdl/src/synth-static-calls.js';
import { ownStatics } from '../packages/silinx-hdl/src/synth-static.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const module = (decls, body) => `module t (input clk, a, b, d, e, output reg y, z);\n${decls}\n${body}\nendmodule\n`;
const source = text => [{ path: 't.sv', lang: 'verilog', text }];
const latch = w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1].trim() ?? w.trim();
const run = text => diffSynth({ name: 't', sources: source(text), top: 't', sim: { cycles: 300, ...(/posedge/.test(text) && { clock: 'clk' }) }, seed: 1 });
const ALL = 'always @(a, b, d, e)', CLOCKED = 'always @(posedge clk)';
const F = 'function f; input g, x; begin if (g) f = x; end endfunction', OWN = 'function f; input g, x; reg q; begin if (g) q = x; f = q; end endfunction';

const CASE = rest => `function [1:0] f; input [1:0] s; case (s) 2'd0: f = 1; 2'd1: f = 2; ${rest} endcase endfunction wire [1:0] r;`, NET = 'assign r = f({a, b}); always @* {y, z} = r;';

// name: [the text, its latches (LDCE), its registers (FDRE), its warnings]
const FORMS = {
  'its own variable': [module(OWN, `${ALL} begin y = f(a, d); z = b; end`), 1, 0, ['p0_v1']],
  'its result': [module(F, `${ALL} begin y = f(a, d); z = b; end`), 1, 0, ['p0_v1']],
  'a signed result of three bits': [module('reg signed [3:0] r; function signed [2:0] f; input g; input signed [1:0] x; begin if (g) f = x; end endfunction', `${ALL} begin r = f(a, {d, e}); y = r[3]; z = r[0] ^ b; end`), 2, 0, ['p0_v1']],
  'before a return': [module('function f; input g, x; reg q; begin if (g) begin q = x; return ~x; end f = q; end endfunction', `${ALL} begin y = f(a, d); z = b; end`), 1, 0, ['p0_v1']],
  'its own variable, clocked': [module(OWN, `${CLOCKED} begin y <= f(a, d); z <= b; end`), 0, 2, []],
  'its result, clocked': [module(F, `${CLOCKED} begin y <= f(a, d); z <= b; end`), 0, 2, []],
  'two calls of a clocked expression: one register': [module(F, `${CLOCKED} begin z <= e; y <= f(a, d) ^ f(b, e); end`), 0, 3, []],
  'in a condition': [module(F, `${ALL} begin z = e; y = 0; if (f(a, d)) y = b; end`), 1, 0, ['p0_v1']],
  'in an else if': [module(F, `${ALL} begin z = e; if (b) y = 0; else if (f(a, d)) y = 1; else y = e; end`), 1, 0, ['p0_v1']],
  'in a case\'s expression': [module(F, `${ALL} begin z = e; case (f(a, d)) 1'b1: y = b; default: y = ~b; endcase end`), 1, 0, ['p0_v1']],
  'called only where && needs it': [module(F, `${ALL} begin z = e; y = b && f(a, d); end`), 1, 0, ['p0_v1']],
  'called only on a side of ?:': [module(F, `${ALL} begin z = e; y = b ? f(a, d) : e; end`), 1, 0, ['p0_v1']],
  'in an index, clocked': [module(`${F} reg [1:0] r;`, `${CLOCKED} begin r[f(a, d)] <= b; y <= r[0]; z <= r[1]; end`), 0, 5, []],
  'in a task\'s argument': [module(`${F} task automatic p; input x; begin y = x ^ b; end endtask`, `${ALL} begin p(f(a, d)); z = b; end`), 1, 0, ['p0_v1']],
  'in a task': [module(`${F} task automatic p; begin y = f(a, d); end endtask`, `${ALL} begin p; z = b; end`), 1, 0, ['p0_v0']],
  'in an automatic function': [module(`${F} function automatic h; input g, x; h = f(g, x) ^ b; endfunction`, `${ALL} begin y = h(a, d); z = b; end`), 1, 0, ['p0_v1']],
  'in a continuous assignment': [module(`${F} wire w; assign w = f(a, d);`, 'always @* begin y = w; z = b; end'), 1, 0, ['p0_v1']],
  'whose case has no default, in a continuous assignment': [module(CASE("2'd2: f = 0;"), NET), 2, 0, ['p0_v1']],
  'whose case has a default, in a continuous assignment: none kept': [module(CASE("2'd2: f = 0; default: f = 3;"), NET), 0, 0, []],
  'whose case has every value and no default, in a continuous assignment: none kept': [module(CASE("2'd2: f = 0; 2'd3: f = 3;"), NET), 0, 0, []],
  'whose case has every value and no default, in a block: none kept': [module(CASE("2'd2: f = 0; 2'd3: f = 3;"), `${ALL} {y, z} = f({a, b});`), 0, 0, []],
  'whose case has every value of an enumeration of all its bits\' values: none kept': [module('typedef enum logic [1:0] {P, Q, R, S} kind; function [1:0] f; input kind s; case (s) P: f = 1; Q: f = 2; R: f = 0; S: f = 3; endcase endfunction wire [1:0] r;', NET.replace('{a, b}', "kind'({a, b})")), 0, 0, []],
  'given a value first, then a case of some values: none kept': [module(CASE("").replace('case (s)', 'begin f = 3; case (s)').replace('endcase', 'endcase end'), NET), 0, 0, []],
  'an automatic function: none kept': [module(F.replace('function', 'function automatic'), `${ALL} begin y = f(a, d); z = b; end`), 0, 0, []],
  'given on every path: none kept': [module('function f; input g, x; begin if (g) f = x; else f = ~x; end endfunction', `${ALL} begin y = f(a, d); z = f(b, e); end`), 0, 0, []],
  'given by a loop: none kept': [module('function [1:0] f; input [1:0] g; integer i; begin for (i = 0; i < 2; i = i + 1) f[i] = g[1 - i]; end endfunction', `${ALL} {y, z} = f({a, b});`), 0, 0, []],
  'called with constants alone: its value': [module('function [3:0] f; input [3:0] n; begin f = 0; while (n > 1) begin n = n >> 1; f = f + 1; end end endfunction function g; input x; begin if (x) g = 1; end endfunction', `${ALL} begin y = a & g(1); z = b ^ (f(8) == 3); end`), 0, 0, []],
};
for (const [name, [text, latches, registers, warnings]] of Object.entries(FORMS)) {
  test(`#12099 a static function, ${name}: the circuit is the simulation's`, { timeout: 120000 }, async () => {
    const r = await run(text);
    assert.deepEqual([r.status, r.reason ?? null, r.cells.LDCE ?? 0, r.cells.FDRE ?? 0, r.warnings.map(latch).sort()], ['pass', null, latches, registers, warnings]);
  });
}

test('#12099 a function that two blocks, or two assignments, call: each has its own, said once', () => {
  const said = (what, line) => [`function f: its ${what} keeps its value from one call to the next, and more than one always block or continuous assignment calls it: in the circuit each has its own (line ${line})`];
  const nets = `wire w, v; assign w = f(a, d), v = f(b, e); always @* begin y = w; z = v; end`;
  assert.deepEqual(toVerilog(designOf(source(module(F, nets)), 't')).warnings, said('result', 2));
  for (const [text, what] of [[F, 'result'], [OWN, "variable 'q'"]]) {
    assert.deepEqual(toVerilog(designOf(source(module(text, `${ALL} y = f(a, d);\n${ALL} z = f(b, e);`)), 't')).warnings, said(what, 2));
  }
});

test('#12099 where no statement can come before the call: an error at its line', () => {
  const error = { message: 'function f: it keeps a value from one call to the next, which cannot be synthesized here: assign its result to a variable first, or give it a value on every path (line 3)' };
  for (const body of ["case (b) f(a, d): y = b; default: y = e; endcase", 'for (i = 0; i < 2 && f(a, d); i = i + 1) y = ~y;']) {
    assert.throws(() => toVerilog(designOf(source(module(`${F} integer i;`, `${ALL} begin z = e; y = 0; ${body} end`)), 't')), error);
  }
});

test('#12099 the processes with no such function are left as they are', () => {
  for (const name of Object.keys(FORMS).filter(k => /: none kept$|: its value$/.test(k))) {
    const { procs } = designOf(source(FORMS[name][0]), 't'), no = () => assert.fail('nothing to say');
    ownStatics(procs, no, no).forEach((p, k) => assert.equal(p, procs[k]));
    assert.equal(functionsAsTasks(procs[0], () => [], no), procs[0]);
  }
});
