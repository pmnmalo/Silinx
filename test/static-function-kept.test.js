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
  'kept in a loop in a loop, counted by its variable': [module('function [1:0] f; input [1:0] g; integer i, j; for (i = 0; i < 2; i = i + 1) for (j = 0; j <= i; j = j + 1) if (g[j]) f = {g[i], 1\'b1}; endfunction', `${ALL} {y, z} = f({a, b});`), 1, 0, ['p0_v1']],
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

// (what main built of such a call, as of one of a function that keeps nothing: the same as of an automatic function's)
const LEFT = (fn, how, line) => `function ${fn}: it keeps a value from one call to the next, but the circuit made of this call does not, so the board can differ from the simulation: ${how} (line ${line})`;
const BEFORE = 'call it in a statement before, its result in a variable, and use the variable here', PATHS = 'give it a value on every path';
const NEXT = 'function integer f; input integer n; reg q; begin if (n >= 0) q = 1; f = n + q; end endfunction', MORE = 'function f; input integer n; case (n) 0, 1, 2: f = 1; 3: f = 0; endcase endfunction';
const MOVES = 'y = y ^ b; if (i == 1) i = 2;';
const PLACES = {
  'in a case item': [F, 'case (b) f(a, d): y = b; default: y = e; endcase', [LEFT('f', BEFORE, 4)]],
  'in a case item of lines of their own: the case\'s line': [F, "\ncase (b)\n1'b0: y = d;\nf(a, d): y = b;\ndefault: y = e;\nendcase", [LEFT('f', BEFORE, 5)]],
  'in a case item, called by an automatic one': [`${F} function automatic h; input g, x; h = f(g, x) ^ b; endfunction`, 'case (b) h(a, d): y = b; default: y = e; endcase', [LEFT('f', PATHS, 4)]],
  'in a loop\'s condition': [MORE, `for (i = 0; f(i); i = i + 1) begin ${MOVES} end`, [LEFT('f', PATHS, 4)]],
  'in a loop\'s step': [NEXT, `for (i = 0; i < 4; i = f(i)) begin ${MOVES} end`, [LEFT('f', PATHS, 4)]],
  'in a loop\'s body, giving the loop\'s variable': [NEXT, 'for (i = 0; i < 4; i = i + 1) begin y = y ^ b; i = f(i) - 1; end', [LEFT('f', PATHS, 4)]],
  'in a loop\'s body, giving it through another variable': [`${NEXT} integer k;`, 'for (i = 0; i < 4; i = i + 1) begin y = y ^ b; k = f(i); i = k - 1; end', [LEFT('f', PATHS, 4)]],
  'in a loop\'s body, the condition that its variable changes under': [MORE, 'for (i = 0; i < 4; i = i + 1) begin y = y ^ b; if (f(i)) i = 2; end', [LEFT('f', PATHS, 4)]],
  'in the index of a task\'s output': [`${F} reg [1:0] r; task automatic p; output o; o = d; endtask`, 'r = 0; p(r[f(a, d)]); y = ^r;', [LEFT('f', BEFORE, 4)]],
  'of a function of known arguments that counts a loop by one of them': ['function [3:0] f; input [3:0] n; integer k; for (k = 0; k < n; k = k + 1) f = k; endfunction', 'for (i = 1; i < 4; i = i + 1) y = y ^ (f(i) == 1 & b);', [LEFT('f', PATHS, 4)]],
  'of a function of known arguments that steps a loop by a function': [`${NEXT.replace(' f;', ' h;').replace('f = ', 'h = ')} function [3:0] f; input [3:0] n; integer k; for (k = 0; k < 4; k = h(k)) if (n[k]) f = k; endfunction`, 'for (i = 1; i < 4; i = i + 1) y = y ^ (f(i) == 1 & b);', [LEFT('f', PATHS, 4)]],
  'that calls itself': ["function f; input g, x; if (g) f = f(1'b0, x) ^ x; endfunction", 'y = f(a, d);', [LEFT('f', PATHS, 4)]],
};
const placed = (decls, body) => module(`${decls}\ninteger i;`, `${ALL} begin z = e; y = 0; ${body} end`);
const noneKept = decls => decls.replace(/\bfunction (?!automatic)/g, 'function automatic ');
for (const [name, [decls, body, said]] of Object.entries(PLACES)) {
  test(`#12099 a static function's call ${name}: built, keeping nothing, with a warning that says so`, { timeout: 120000 }, async () => {
    const write = text => toVerilog(designOf(source(text), 't')), own = write(placed(decls, body)), none = write(placed(noneKept(decls), body));
    assert.deepEqual([own.warnings, none.warnings], [said, []]);
    assert.equal(own.text, none.text);
    const [r, same] = [await run(placed(decls, body)), await run(placed(noneKept(decls), body))];
    assert.ok(['pass', 'mismatch'].includes(r.status), r.reason);   // (a mismatch: what the warning says)
    assert.deepEqual([r.cells, r.warnings, same.warnings], [same.cells, said, []]);
  });
}

test('#12099 the ways round that the warnings say: the circuit is the simulation\'s, with no such warning', { timeout: 120000 }, async () => {
  for (const [decls, body, latches, warnings] of [
    [`${F} reg v;`, 'v = f(a, d); case (b) v: y = b; default: y = e; endcase', 1, ['p0_v1']],
    [`${F} reg v; reg [1:0] r; task automatic p; output o; o = d; endtask`, 'r = 0; v = f(a, d); p(r[v]); y = r[0];', 1, ['p0_v1']],
    [F.replace('begin', 'begin f = 0;'), 'case (b) f(a, d): y = b; default: y = e; endcase', 0, []],
    [MORE.replace('endcase', 'default: f = 0; endcase'), `for (i = 0; f(i); i = i + 1) begin ${MOVES} end`, 0, []],
    [NEXT.replace('begin', 'begin q = 0;'), `for (i = 0; i < 4; i = f(i)) begin ${MOVES} end`, 0, []],
  ]) {
    const r = await run(placed(decls, body));
    assert.deepEqual([r.status, r.reason ?? null, r.cells.LDCE ?? 0, r.warnings.map(latch)], ['pass', null, latches, warnings], body);
  }
});

test('#12099 a call in a case item beside one that has its latch: each as it is, the warning of the first alone', { timeout: 120000 }, async () => {
  const r = await run(module(F, `${ALL} begin z = f(a, d); case (b) f(a, d): y = b; default: y = e; endcase end`));
  assert.deepEqual([r.cells.LDCE, r.warnings.map(latch).sort()], [1, [LEFT('f', BEFORE, 3), 'p0_v1'].sort()]);
});

test('#12099 the processes with no such function are left as they are', () => {
  for (const name of Object.keys(FORMS).filter(k => /: none kept$|: its value$/.test(k))) {
    const { procs } = designOf(source(FORMS[name][0]), 't'), no = () => assert.fail('nothing to say');
    ownStatics(procs, no, no).forEach((p, k) => assert.equal(p, procs[k]));
    assert.equal(functionsAsTasks(procs[0], () => [], no), procs[0]);
  }
});
