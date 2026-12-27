// One `integer i` for the loops of several always blocks (#11183): no net driven twice, each block with a variable of its own in
// the hardware, as XST builds it; the error stays where anything else reads it. The simulation (one variable for all, the reference)
// against the netlist of the Silinx toolchain and against the flat Verilog given to Yosys, with no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designChecks } from '../core/lint.js';
import { compile, elaborate } from '../core/compile.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { toVerilog } from '../core/synth-verilog.js';
import { ownVariables } from '../core/bound-walk.js';
import { designOf, diffCycles, randomInputs, rng } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const v = (body, decl = 'integer i;') => [{ path: 't.v', lang: 'verilog', text: `module t(input clk, input [3:0] a, c, output reg [3:0] b, d);\n${decl}\n${body}\nendmodule\n` }];
const CK = 'always @(posedge clk)', UP = 'for (i = 0; i < 4; i = i + 1)';

// [name, files]: XST 14.7 builds the first four with no message
const BUILT = [
  ['two clocked blocks', v(`${CK} ${UP} b[i] <= a[i];\n${CK} ${UP} d[i] <= ~c[i];`)],
  ['two combinational blocks', v(`always @* ${UP} b[i] = ~a[i];\nalways @* ${UP} d[i] = ~c[i];`)],
  ['one of each, other bounds, one counting down', v(`${CK} for (i = 1; i < 4; i = i + 1) b[i] <= a[i - 1];\nalways @* for (i = 3; i >= 0; i = i - 1) d[i] = ~c[3 - i];\n${CK} b[0] <= c[1];`)],
  ['read after its own loop', v(`${CK} begin ${UP} b[i] <= a[i]; b[0] <= i[2]; end\n${CK} for (i = 0; i < 3; i = i + 1) d[i] <= ~c[i];\n${CK} d[3] <= a[0];`)],
  ['a reg', v(`${CK} ${UP} b[i] <= a[i];\n${CK} ${UP} d[i] <= ~c[i];`, 'reg [2:0] i;')],
  ['a value on every path, no loop', v(`${CK} begin if (a[0]) x = a; else x = c; b <= x + 1; end\n${CK} begin case (c[1:0]) 0: x = a; 1: x = ~a; default: x = 3; endcase d <= x ^ c; end`, 'reg [3:0] x;')],
  ['three blocks, a loop in a loop, under a condition', v(`${CK} if (c[0]) ${UP} b[i] <= a[i];\nalways @* begin d = 0; ${UP} for (j = 0; j <= i; j = j + 1) d[i] = d[i] ^ a[j]; end\n${CK} for (j = 0; j < 4; j = j + 1) ${UP} m[i] <= a[j];`, 'integer i, j; reg [3:0] m;'), true],
  ['an initial block, a delayed <=', v(`initial ${UP} b[i] = i;\n${CK} ${UP} if (c[i]) b[i] <= #1 a[i];\n${CK} ${UP} d[i] <= #1 ~c[i];`)],
];
// what keeps the error: [name, files, the lines]
const REFUSED = [
  ['read by an assignment', v(`${CK} ${UP} b[i] <= a[i];\n${CK} ${UP} d[i] <= ~c[i];\nassign n = i[2:0];`, 'integer i; wire [2:0] n;'), [3, 4]],
  ['read by a block that does not assign it', v(`${CK} ${UP} b[i] <= a[i];\n${CK} for (i = 0; i < 3; i = i + 1) d[i] <= ~c[i];\n${CK} d[3] <= i[0];`), [3, 4]],
  ['read before its loop', v(`${CK} begin b[0] <= i[0]; for (i = 1; i < 4; i = i + 1) b[i] <= a[i]; end\n${CK} ${UP} d[i] <= ~c[i];`), [3, 4]],
  ['given on some paths only', v(`${CK} begin if (a[0]) x = a; b <= x; end\n${CK} begin x = c; d <= x; end`, 'reg [3:0] x;'), [3, 4]],
  ['a value on every path, but each waits for it (they wake each other)', v(`always @* begin x = a; b = x; end\nalways @* begin x = c; d = x; end`, 'reg [3:0] x;'), [3, 4]],
  ['a case without every value', v(`${CK} begin case (a[1:0]) 0: x = a; 1: x = c; endcase b <= x; end\n${CK} begin x = c; d <= x; end`, 'reg [3:0] x;'), [3, 4]],
  ['a part of it', v(`${CK} begin x[1:0] = a[1:0]; b <= x; end\n${CK} begin x = c; d <= x; end`, 'reg [3:0] x;'), [3, 4]],
  ['by <=', v(`${CK} begin x <= a; b <= x; end\n${CK} begin x <= c; d <= x; end`, 'reg [3:0] x;'), [3, 4]],
  ['an output of the module', v(`always @* begin b = a; d = b + 1; end\nalways @* begin b = c; end`), [3, 4]],
];

const own = (files) => { const d = designOf(files, 't'); return [...ownVariables(d.procs, new Set(d.top.ports.map((p) => p.sig))).keys()].map((s) => s.name); };
const checks = (files) => { const lib = compile(files); return designChecks(lib, elaborate(lib, 't'), { sources: files }).map((x) => `${x.line} ${x.check}: ${x.message}`); };

// (what the design checks say of them: nothing of drivers)
const blocking = (sig) => [3, 4].map((line) => `${line} blocking: Blocking assignment (=) to <${sig}> in a clocked always block; use a non-blocking assignment (<=).`);
const CHECKS = {
  'two combinational blocks': ['1 unused-input: Input <clk> is never used.'],
  'a reg': blocking('i'), 'a value on every path, no loop': blocking('x'),
  'three blocks, a loop in a loop, under a condition': ['1 unused-input: Input <c<3:1>> is never used.', '2 unused-signal: Signal <m> is assigned but never used. This unconnected signal will be trimmed during the optimization process.'],
};

test('#11183 blocks that share their loops\' variable: no error and no warning of the build and of the design checks', () => {
  for (const [name, files] of BUILT) {
    const f = flowFrontEnd(files, 't');
    assert.deepEqual([f.errors, f.warnings ?? []], [[], []], name);
    assert.deepEqual(checks(files), CHECKS[name] ?? [], name);
    assert.ok(own(files).length, name);
  }
});

test('#11183 what else reads it, or a path that does not give it first: Multi-source, as before', () => {
  for (const [name, files, [x, y]] of REFUSED) {
    const sig = /reg \[3:0\] x;/.test(files[0].text) ? 'x' : /an output/.test(name) ? 'b' : 'i';
    assert.deepEqual(flowFrontEnd(files, 't').errors, [`t.v:${y} Multi-source in Unit <t> on signal <${sig}>; this signal is connected to multiple drivers (lines ${x} and ${y}).`], name);
    assert.deepEqual(own(files), [], name);
  }
});

// b and d of the simulation and of the flat Verilog given to Yosys, simulated too
function flatDiffers(files) {
  const { text, warnings } = toVerilog(designOf(files, 't')), r = rng(7), wrong = [];
  assert.deepEqual(warnings, []);
  const sims = [files, [{ path: 'f.sv', lang: 'verilog', text }]].map((f) => { const d = designOf(f, 't'); return { sim: new Simulator(d, {}), port: new Map(d.top.ports.map((p) => [p.name, p.sig])) }; });
  let known = 0;
  for (let k = 0; k < 200; k++) {
    const set = { clk: k & 1, ...(k & 1 ? {} : { a: Math.floor(r() * 16), c: Math.floor(r() * 16) }) };
    const out = sims.map(({ sim, port }) => {
      for (const [n, x] of Object.entries(set)) sim.force(port.get(n), V.fromInt(BigInt(x), port.get(n).t.w, false));
      sim.run((k + 1) * 10000);
      return ['b', 'd'].map((n) => port.get(n).val);
    });
    for (const j of [0, 1]) { if (out[0][j].x) continue; known++; if (out[0][j].v !== out[1][j].v || out[1][j].x) wrong.push(`${k} ${'bd'[j]}: ${out[0][j].v} ${out[1][j].v}`); }
  }
  assert.ok(known > 100);
  return wrong;
}

test('#11183 the flat Verilog given to Yosys does as the source, each block with a variable of its own', () => {
  for (const [name, files] of BUILT) assert.deepEqual(flatDiffers(files), [], name);
  const { text } = toVerilog(designOf(BUILT[0][1], 't'));
  assert.deepEqual(text.match(/^ +logic signed .*/gm), ['  logic signed [31:0] i_1;', '  logic signed [31:0] i;']);
});

test('#11183 simulated against their netlist, with no warnings', { timeout: 600000 }, async () => {
  for (const [name, sources] of BUILT) {
    const r = await diffSynth({ name, sources, top: 't', sim: { cycles: 100 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings], ['pass', null, []], `${name}: ${r.reason ?? ''}`);
    assert.ok(!r.idle, name);
  }
});

test('#11183 the compiled simulation gives what the event simulation gives', { timeout: 600000 }, async () => {
  for (const [name, sources] of BUILT) assert.deepEqual((await diffCycles(sources, 't', { cycles: 100, inputs: randomInputs(sources, 't', { seed: 3 }) })).mismatches, [], name);
});
