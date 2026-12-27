// A signal whose bits two processes assign in loops (#11336): Multi-source when the turns of the two have a bit in common, as when they
// assign it whole, a tri-state in the design or none; two parts are no conflict, the netlist against the simulation. And the variable of
// the module that a function's loop uses, called in an always @* (#11183): each block has its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designChecks } from '../core/lint.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { compile, elaborate } from '../core/compile.js';
import { MAX_TURNS, rangesOf, shareBit, targetsOf } from '../core/lint-loops.js';
import { Simulator } from '../core/simulator.js';
import { diffSynth } from './diff-synth.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const CK = 'always @(posedge clk)';
const v = (body, pad = false) => [{ path: 't.v', lang: 'verilog', text: `module t(input clk, ${pad ? 'inout p, ' : ''}input [3:0] a, c, output reg [3:0] q, r);
integer i, j; reg [3:0] m [0:3]; ${pad ? "assign p = c[0] ? a[0] : 1'bz;" : ''}
${body}
endmodule
` }];
const h = (body) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; entity t is port (clk : in std_logic; a, c : in std_logic_vector(3 downto 0); q, r : out std_logic_vector(3 downto 0)); end;
architecture x of t is begin
${body}
end;
` }];
const L = (i, lo, hi, s = 'a') => `${CK} for (${i} = ${lo}; ${i} < ${hi}; ${i} = ${i} + 1) q[${i}] <= ${s}[${i}];`;
const P = (lo, hi, s) => `process (clk) begin if rising_edge(clk) then for i in ${lo} to ${hi} loop q(i) <= ${s}(i); end loop; end if; end process;`;
const N = (when) => `process (clk) begin if rising_edge(clk) then for i in q'range loop next when ${when}; q(i) <= a(i); end loop; end if; end process;`;
const TASK = 'task k(input [3:0] v); for (i = 0; i < 4; i = i + 1) q[i] <= v[i]; endtask ';
const BASE = 'task k(input integer b, input [3:0] v); for (i = 0; i < 2; i = i + 1) q[b + i] <= v[i]; endtask ';
const R = `${CK} r <= a ^ c;`;

// [name, the two blocks, at lines 3 and 4 of a Verilog source, and what follows; the signal]
const REFUSED = [
  ['one i', `${L('i', 0, 4)}\n${L('i', 0, 4, 'c')}\n${R}`],
  ['i and j', `${L('i', 0, 4)}\n${L('j', 0, 4, 'c')}\n${R}`],
  ['a variable of each block', `${CK} begin : x integer k; for (k = 0; k < 4; k = k + 1) q[k] <= a[k]; end\n${CK} begin : y integer k; for (k = 0; k < 4; k = k + 1) q[k] <= c[k]; end\n${R}`],
  ['one bit in common', `${L('i', 0, 3)}\n${L('i', 2, 4, 'c')}\n${R}`],
  ['a loop and a bit', `${L('i', 0, 4)}\n${CK} q[2] <= c[2];\n${R}`],
  ['a loop of slices and a bit', `${CK} for (i = 0; i < 2; i = i + 1) q[2*i +: 2] <= a[2*i +: 2];\n${CK} q[1] <= c[1];\n${R}`],
  ['a task, called by two blocks', `${TASK}${CK} k(a);\n${CK} k(c);\n${R}`],
  ['a task and a loop, one i', `${TASK}${CK} k(a);\n${L('i', 0, 4, 'c')}\n${R}`],
  ['a task and a loop, i and j', `${TASK}${CK} k(a);\n${L('j', 0, 4, 'c')}\n${R}`],
  ['under a condition of the circuit', `${CK} for (i = 0; i < 4; i = i + 1) if (a[i]) q[i] <= c[i];\n${L('j', 3, 4, 'c')}\n${R}`],
  ['the words of a memory', `${CK} for (i = 0; i < 4; i = i + 1) m[i] <= a;\n${CK} for (j = 0; j < 4; j = j + 1) m[j] <= c;\n${CK} q <= m[a[1:0]];\n${R}`, 'm[0]'],
];
const BUILT = [
  ['two halves, one i', `${L('i', 0, 2)}\n${L('i', 2, 4, 'c')}\n${R}`],
  ['two halves, i and j', `${L('i', 0, 2)}\n${L('j', 2, 4, 'c')}\n${R}`],
  ['two halves by a condition of the loop', `${CK} for (i = 0; i < 4; i = i + 1) if (i < 2) q[i] <= a[i];\n${CK} for (i = 0; i < 4; i = i + 1) if (i >= 2) q[i] <= c[i];\n${R}`],
  ['by a case of it', `${CK} for (i = 0; i < 4; i = i + 1) case (i) 0, 3: q[i] <= a[i]; default: ; endcase\n${L('i', 1, 3, 'c')}\n${R}`],
  ['the even bits and the odd ones', `${CK} for (i = 0; i < 4; i = i + 2) q[i] <= a[i];\n${CK} for (i = 0; i < 2; i = i + 1) q[2*i + 1] <= c[i];\n${R}`],
  ['at an index worked out by a function', `function integer g(input integer n); g = n + 2; endfunction ${CK} for (i = 0; i < 2; i = i + 1) q[i] <= a[i];\n${CK} for (j = 0; j < 2; j = j + 1) q[g(j)] <= c[j];\n${R}`],
  ['a loop in a loop', `${CK} for (i = 0; i < 2; i = i + 1) for (j = 0; j < 1; j = j + 1) q[i + 2*j] <= a[i];\n${CK} for (i = 1; i < 2; i = i + 1) for (j = 0; j < 2; j = j + 1) q[2*i + j] <= c[j];\n${R}`],
];
// an index that is not a loop's: the Silinx toolchain drives the whole vector, so its build refuses the two; Check Syntax says nothing
const WHOLE = [
  ['a variable index in each', `${CK} q[{1'b0, a[0]}] <= a[0];\n${CK} q[{1'b1, c[0]}] <= c[0];\n${R}`],
  ["a task's argument, constant or not", `${BASE}${CK} k(0, a);\n${CK} k(2, c);\n${R}`],
  ["a variable's constant value, and a loop", `${CK} begin i = 1; q[i] <= a[i]; end\n${L('j', 2, 4, 'c')}\n${R}`],
];
const check = (files) => { const lib = compile(files); return designChecks(lib, elaborate(lib, 't'), { sources: files }).filter((d) => d.check === 'multi-driver').map((d) => `${d.line} ${d.severity} ${d.message}`); };
const multi = (sig, x, y) => `Multi-source in Unit <t> on signal <${sig}>; this signal is connected to multiple drivers (lines ${x} and ${y}).`;

test('#11336 two loops with a bit in common: Multi-source with their lines, a tri-state in the design or none', () => {
  for (const pad of [false, true]) for (const [name, body, sig = 'q'] of REFUSED) {
    assert.deepEqual(check(v(body, pad)), [`4 error ${multi(sig, 3, 4)}`], name);
    assert.deepEqual(flowFrontEnd(v(body, pad), 't').errors, [`t.v:4 ${multi(sig, 3, 4)}`], name);
  }
  for (const [x, y] of [[P(0, 3, 'a'), P(3, 3, 'c')], [N('i < 2'), P(2, 2, 'c')], [N('i mod 2 = 1'), 'process (clk) begin if rising_edge(clk) then for i in 1 downto 0 loop q(2*i) <= c(i); end loop; end if; end process;']]) {
    assert.deepEqual(check(h(`${x}\n${y}\nr <= a;`)), [`4 error ${multi('q', 3, 4)}`], x);
    assert.deepEqual(flowFrontEnd(h(`${x}\n${y}\nr <= a;`), 't').errors, [`t.vhd:4 ${multi('q', 3, 4)}`], x);
  }
});

test('#11336 at an index that is not a loop\'s: refused by the build alone, which has no such circuit', () => {
  for (const pad of [false, true]) for (const [name, body] of WHOLE) {
    assert.deepEqual(check(v(body, pad)), [], name);
    assert.deepEqual(flowFrontEnd(v(body, pad), 't').errors, [`t.v:4 ${multi('q', 3, 4)}`], name);
  }
  // (a block with no clock: its index drives what it assigns, and the other's bits are built beside)
  const comb = v(`always @* begin q[1:0] = 0; q[a[0]] = c[0]; end\nalways @* q[3:2] = c[1:0];\n${R}`, true);
  assert.deepEqual([check(comb), flowFrontEnd(comb, 't').errors], [[], []]);
  // (a turn left by a next or an exit is a flag there, #11343)
  for (const first of [N('i >= 2'), N('i >= 2').replace('next', 'exit')]) {
    const files = h(`${first}\n${P(2, 3, 'c')}\nr <= a;`);
    assert.deepEqual([check(files), flowFrontEnd(files, 't').errors], [[], [`t.vhd:4 ${multi('q', 3, 4)}`]], first);
    assert.deepEqual(flowFrontEnd(h(`${first}\nr <= a;`), 't').errors, [], first);
  }
  // (a memory with two ports of writing, at an address of each, is one)
  assert.deepEqual(flowFrontEnd(v(`${CK} begin if (a[3]) m[a[1:0]] <= a; q <= m[a[1:0]]; end\n${CK} begin if (c[3]) m[c[1:0]] <= c; r <= m[c[1:0]]; end`, true), 't').errors, []);
});

test('#11336 two loops with no bit in common: no error; the netlist does as the simulation, no warning', { timeout: 600000 }, async () => {
  for (const [name, files] of [...BUILT.map(([n, body]) => [n, v(body)]), ['VHDL', h(`${P(0, 1, 'a')}\n${P(2, 3, 'c')}\nr <= a xor c;`)]]) {
    assert.deepEqual(check(files), [], name);
    const r = await diffSynth({ name, sources: files, top: 't', sim: { cycles: 60 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, [], false], `${name}: ${r.reason ?? ''}`);
  }
  for (const [name, body] of BUILT) assert.deepEqual(check(v(body, true)), [], name);
});

test('#11336 the whole build beside a tri-state: two loops stop it and no file is written; two halves are built', { timeout: 600000 }, async () => {
  const build = async (files) => {
    const written = new Map(), log = [];
    const r = await runOpenFlow({ top: 't', family: 'ice40', device: 'hx1k', pkg: 'tq144', part: 'ice40hx1k-tq144', steps: ['synth'], synthEffort: 'normal' },
      { sources: () => files, ucf: () => '', yosys: yosysNode, log: (l) => log.push(l), write: (p, x) => { written.set(p, x); return p; }, read: () => null, save: () => {}, frontEnd: () => flowFrontEnd(files, 't') });
    return { r, written, log };
  };
  for (const [name, body, sig = 'q'] of [REFUSED[0], REFUSED[1], REFUSED[8], REFUSED.at(-1), ...WHOLE]) {
    const { r, written, log } = await build(v(body, true));
    assert.deepEqual([r.ok, r.error, [...written.keys()], log.filter((l) => /multi-source/i.test(l)).map((l) => l.trim())], [false, 'the design has errors', [], [`t.v:4 ${multi(sig, 3, 4)}`]], name);
  }
  for (const [name, body] of [BUILT[0], BUILT[1], BUILT[5]]) {
    const { r, written, log } = await build(v(body, true));
    assert.deepEqual([r.ok, log.filter((l) => /warning/i.test(l))], [true, []], name);
    assert.equal(Object.values(JSON.parse(written.get('open/t.json')).modules.t.cells).filter((c) => /^SB_DFF/.test(c.type)).length, 8, name);
  }
});

const turns = (body) => {
  const p = elaborate(compile(v(body)), 't').procs.find((x) => x.kind === 'process');
  return targetsOf(p)?.map(({ target: t, line }) => `${line} ${t.base ? `${t.base.name}[${t.index.k === 'c' ? t.index.val.v : '?'}]` : t.name}`) ?? null;
};
test('#11336 the turns of a loop; not known, no error: the synthesis has no such loop', () => {
  const q = (...n) => n.map((x) => `3 q[${x}]`);
  assert.deepEqual(turns(L('i', 1, 3)), q(1, 2));
  assert.deepEqual(turns(`${CK} begin : b for (i = 0; i < 4; i = i + 1) begin if (i == 2) disable b; q[i] <= a[i]; end end`), q(0, 1));
  assert.deepEqual(turns(`${CK} begin if (a[0]) i = 1; else i = 2; q[i] <= c[0]; end`), ['3 i', '3 i', '3 q[?]']);
  assert.equal(turns(`${CK} begin i = 1; repeat (2) begin q[i] <= a[i]; i = i + 1; end end`), null);
  assert.equal(turns(`${CK} begin i = 3; while (i > 1) begin q[i] <= a[i]; i = i - 1; end end`), null);
  assert.equal(turns(`${CK} for (i = 0; i < a; i = i + 1) q[i] <= a[i];`), null);
  assert.equal(turns(`${CK} for (i = 0; i < 100000; i = i + 1) q[i & 3] <= a[0];`), null);
  assert.deepEqual(check(v(`${CK} for (i = 0; i < a; i = i + 1) q[i] <= a[i];\n${L('j', 2, 4, 'c')}`)), []);
});

const F = 'function [3:0] f(input [3:0] v); begin f = 0; for (i = 0; i < 4; i = i + 1) f[i] = v[3-i]; end endfunction\n';
const FUNCTIONS = [
  ['two always @*', `${F}always @* q = f(a);\nalways @* r = f(c);`],
  ['an always @* and a clocked loop', `${F}always @* q = f(a);\n${CK} for (i = 0; i < 4; i = i + 1) r[i] <= c[i];`],
  ['with a loop of its own', `${F}always @* begin q = f(a); for (i = 0; i < 2; i = i + 1) q[i] = q[i] ^ c[i]; end\nalways @* r = f(c);`],
  ['by another function', `${F}function [3:0] g(input [3:0] v); g = ~f(v); endfunction\nalways @* q = g(a);\nalways @* r = f(c);`],
];
test('#11183 a function that loops on the module\'s variable, called in an always @*: built, the netlist as the simulation', { timeout: 600000 }, async () => {
  for (const [name, body] of FUNCTIONS) {
    for (const pad of [false, true]) assert.deepEqual(check(v(body, pad)), [], name);
    const r = await diffSynth({ name, sources: v(body), top: 't', sim: { cycles: 60 } });
    assert.deepEqual([r.status, r.mismatch ?? null, [...new Set(r.warnings)]], ['pass', null, ["t.v:3 function assigns signal 'i'"]], `${name}: ${r.reason ?? ''}`);
  }
  // (a function that reads the variable before it gives it a value: waited for, and one variable for both)
  const read = v(`function [3:0] f(input [3:0] v); begin f = v + i; for (i = 0; i < 4; i = i + 1) f[i] = v[3-i]; end endfunction\nalways @* q = f(a);\nalways @* r = f(c);`);
  assert.deepEqual(check(read), [`5 error ${multi('i', 4, 5)}`]);
});

test('#11183 two always @* that call it do not wake each other in the simulation (Icarus Verilog\'s values and turns)', () => {
  const text = `module t; reg [3:0] a, c; reg [3:0] q, r; integer i, n1, n2;
${F}always @* begin q = f(a); n1 = n1 + 1; end
always @* begin r = f(c); n2 = n2 + 1; end
initial begin n1 = 0; n2 = 0; #1 a = 1; #1 c = 2; #1 i = 9; #1 a = 4; #1 $display("%b %b %0d %0d", q, r, n1, n2); $finish; end
endmodule
`;
  const sim = new Simulator(elaborate(compile([{ path: 't.v', text }]), 't'));
  sim.run(100000);
  assert.deepEqual(sim.log.map((x) => x.message ?? x.text ?? x), ['0010 0100 3 2', 'simulation finished ($finish) at 5 ns']);
});

const processes = (body) => elaborate(compile(v(body)), 't').procs.filter((x) => x.kind === 'process');
test('#11336 the statements followed: each turn once, a limit for the whole design, past it nothing said', () => {
  const [p] = processes(L('i', 0, 4)), used = (n) => { const budget = { left: n }; return [targetsOf(p, { budget })?.length ?? null, n - budget.left]; };
  const [, all] = used(100);
  assert.deepEqual([used(100), used(all), used(all - 1)], [[4, all], [4, all], [null, all]]);
  assert.ok(all <= 2 * 4 + 2, `${all} statements`);
  // (two loops of one bit in common, each of n turns: Check Syntax stops first, the build goes on)
  const wide = (n) => [{ path: 't.v', lang: 'verilog', text: `module t(input clk, input [${n - 1}:0] a, output reg [${n - 1}:0] q); integer i, j;\n\n${L('i', 0, n)}\n${L('j', n - 1, n)}\nendmodule` }];
  assert.deepEqual(check(wide(1000)), [`4 error ${multi('q', 3, 4)}`]);
  assert.deepEqual([check(wide(MAX_TURNS.check)), flowFrontEnd(wide(MAX_TURNS.check), 't').errors], [[], [`t.v:4 ${multi('q', 3, 4)}`]]);
});

test('#11336 the bits of two loops compared: the work grows with the bits, not with their square', () => {
  let reads = 0;
  const seen = (r) => ({ ...r, words: new Map([...r.words].map(([at, x]) => [at, { ...x, all: x.all.map((y) => new Proxy(y, { get: (o, k) => { reads++; return o[k]; } })) }])) });
  const bits = (n, from, step) => Array.from({ length: n }, (_, k) => ({ path: [], lo: from + k * step, w: 1 }));
  const words = (n, from) => Array.from({ length: n }, (_, k) => ({ path: [from + k], lo: 0, w: 8 }));
  const work = (a, b) => { reads = 0; const hit = shareBit(seen(rangesOf(a)), seen(rangesOf(b))); return [hit, reads]; };
  assert.deepEqual(rangesOf(bits(5000, 0, 1).reverse()).words.get('').all, [[0, 5000]]);   // (a half: one range)
  assert.deepEqual(rangesOf(bits(3, 0, 2)).words.get('').all, [[0, 1], [2, 3], [4, 5]]);
  assert.equal(work(bits(5000, 0, 1), bits(5000, 5000, 1))[0], false);
  for (const n of [1000, 10000]) {
    const [hit, r] = work(bits(n, 0, 2), bits(n, 1, 2));   // (the even bits and the odd ones: n ranges each)
    assert.equal(hit, false);
    assert.ok(r <= 12 * n, `${r} reads for ${n} ranges`);
    assert.deepEqual(work(words(n, 0), words(n, n)), [false, 0]);
  }
  assert.equal(work(words(10, 0), words(10, 9))[0], true);
  assert.equal(work(bits(10, 0, 2), [{ path: [], lo: 7, w: 2 }])[0], true);
  for (const [x, y] of [[[], [3]], [[3], []], [[3, 1], [3]], [[2], [3]]]) assert.equal(work([{ path: x, lo: 0, w: 8 }], [{ path: y, lo: 0, w: 8 }])[0], x[0] !== 2);
});
