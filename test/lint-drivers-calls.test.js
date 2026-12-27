// A signal that two processes assign through tasks, functions or procedures (#11324): Multi-source, as one that they assign themselves,
// at the lines of the calls. What a task has of its own is no conflict, nor is the loops' variable that each block gives its value first
// (#11183), in a task or a function too: each has its own in the hardware, the netlist against the simulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designChecks } from '../core/lint.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { compile, elaborate } from '../core/compile.js';
import { diffSynth } from './diff-synth.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const CK = 'always @(posedge clk)', ONE = 'task one; input [3:0] v; b <= v; endtask\n';
const F = 'integer i;\nfunction [3:0] k; input [3:0] v; for (i = 0; i < 4; i = i + 1) k[i] = v[3-i]; endfunction\n';
const v = (body) => [{ path: 't.v', lang: 'verilog', text: `module t (input clk, input [3:0] a, c, output reg [3:0] b, d);\n${body}\nendmodule\n` }];
const h = (body) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (clk : in std_logic; a, c : in std_logic_vector(3 downto 0); b, d : out std_logic_vector(3 downto 0)); end;
architecture r of t is
procedure p(signal q : out std_logic_vector(3 downto 0); v : in std_logic_vector(3 downto 0)) is variable m : std_logic_vector(3 downto 0); begin m := not v; q <= m; end;
${body}
end;\n` }];
const drivers = (files) => { const lib = compile(files); return designChecks(lib, elaborate(lib, 't'), { sources: files }); };

// [name, files, the signal, the lines]
const REFUSED = [
  ['one task, two blocks', v(`${ONE}${CK} one(a);\n${CK} one(c);\n${CK} d <= a;`), 'b', [3, 4]],
  ['a task and an assignment', v(`${ONE}${CK} one(a);\n${CK} b <= c;`), 'b', [3, 4]],
  ['a task called by a task', v(`${ONE}task two; input [3:0] v; one(v); endtask\n${CK} two(a);\n${CK} one(c);`), 'b', [4, 5]],
  ['an output argument', v(`task o; output [3:0] q; input [3:0] v; q = v; endtask\n${CK} o(b, a);\n${CK} o(b, c);`), 'b', [3, 4]],
  ['a function that assigns it', v(`function [3:0] f; input [3:0] v; begin b = v; f = v; end endfunction\n${CK} d = f(a);\n${CK} b = c;`), 'b', [3, 4]],
  ['a task that calls itself', v(`task automatic r; input [3:0] v; begin b <= v; if (v[0]) r(v >> 1); end endtask\n${CK} r(a);\n${CK} r(c);`), 'b', [3, 4]],
  ['a procedure\'s signal, two processes', h(`begin\nprocess (clk) begin if rising_edge(clk) then p(b, a); end if; end process;\nprocess (clk) begin if rising_edge(clk) then\np(b, c); end if; end process;\nd <= a;`), 'b', [6, 8]],
  ['two concurrent calls of a procedure', h('begin\np(b, a);\np(b, c);\nd <= a;'), 'b', [6, 7]],
  ['the variable read after the function changes it', v(`${F}${CK} begin i = 1; b = k(a); b[0] = i[2]; end\n${CK} d <= k(c);`), 'i', [4, 5]],
  ['a loop in a task, its variable read by another block first', v(`integer i;\n${CK} begin if (a[2]) i = 1; b[i] <= c[2]; end\ntask k; input [3:0] v; for (i = 0; i < 4; i = i + 1) d[i] <= v[i]; endtask\n${CK} k(c);`), 'i', [3, 5]],
];
test('#11324 two processes that assign a signal by a task, a function or a procedure: Multi-source, at the calls', () => {
  for (const [name, files, sig, [x, y]] of REFUSED) {
    const message = `Multi-source in Unit <t> on signal <${sig}>; this signal is connected to multiple drivers (lines ${x} and ${y}).`;
    assert.deepEqual(drivers(files).filter((d) => d.check === 'multi-driver').map((d) => `${d.line} ${d.severity} ${d.message}`), [`${y} error ${message}`], name);
    assert.deepEqual(flowFrontEnd(files, 't').errors, [`${files[0].path}:${y} ${message}`], name);
  }
});

// (a pad's 'bz anywhere: the check of the netlist's nets driven twice, #10415, does not look at such a design)
const PAD = "assign p = c[0] ? a[0] : 1'bz;", io = (body) => [{ ...v(body)[0], text: v(`${PAD}\n${body}`)[0].text.replace('d);', 'd, inout p);') }];
const SHARED = `integer i;\ntask k; input [3:0] v; for (i = 0; i < 4; i = i + 1) b[i] <= v[i]; endtask\n${CK} k(a);\n${CK} for (i = 0; i < 4; i = i + 1) d[i] <= ~c[i];`;
const IO = [
  ['two tasks', io(`task x; b <= a; endtask\ntask y; b <= c; endtask\n${CK} if (c[0]) x;\n${CK} if (!c[0]) y;\n${CK} d <= a;`), [5, 6]],
  ['a task that gives a constant', io(`task x; b <= a; endtask\ntask y; b <= 4'd5; endtask\n${CK} if (c[0]) x;\n${CK} if (!c[0]) y;\n${CK} d <= a;`), [5, 6]],
];
test('#11324 the whole build, a tri-state pad in the design or none: two tasks stop it, no file written; a loop\'s variable in a task and in a block does not', { timeout: 900000 }, async () => {
  const TARGETS = [{ family: 'ice40', device: 'hx1k', pkg: 'tq144', part: 'ice40hx1k-tq144' }, { family: 'spartan3e', device: 'xc3s100e', pkg: 'cp132', part: 'xc3s100e-4-cp132' }];
  for (const target of TARGETS) {
    const run = async (files) => {
      const written = new Map(), log = [];
      const r = await runOpenFlow({ top: 't', ...target, steps: ['synth'], synthEffort: 'normal' },
        { sources: () => files, ucf: () => '', yosys: yosysNode, log: (l) => log.push(l), write: (p, x) => { written.set(p, x); return p; }, read: () => null, save: () => {}, frontEnd: () => flowFrontEnd(files, 't') });
      return { r, written, log };
    };
    for (const [name, files, [x, y]] of IO) {
      const { r, written, log } = await run(files);
      assert.deepEqual([r.ok, r.error, log.filter((l) => /multi-source/i.test(l)).length, [...written.keys()]], [false, 'the design has errors', 1, []], `${target.family}, ${name}: ${log}`);
      assert.match(log.join('\n'), new RegExp(`t\\.v:${y} Multi-source in Unit <t> on signal <b>; .*\\(lines ${x} and ${y}\\)`));
    }
    for (const [name, files] of [['no pad', v(SHARED)], ['a pad', io(SHARED)]]) {
      const { r, written, log } = await run(files);
      assert.equal(r.ok, true, `${target.family}, ${name}: ${r.error}`);
      const cells = Object.values(JSON.parse(written.get('open/t.json')).modules.t.cells).map((c) => c.type);
      assert.equal(cells.filter((c) => /^(SB_DFF|FD)/.test(c)).length, 8, `${target.family}, ${name}: ${cells}`);
      assert.deepEqual(log.filter((l) => /warning/i.test(l)), [], `${target.family}, ${name}`);
    }
  }
});

const LOOP = "t.v:3 function assigns signal 'i'";
const BUILT = [
  ['two calls from one block', v(`${ONE}${CK} begin one(a); if (c[0]) one(c); d <= a; end`)],
  ['a task\'s own variable and arguments', v(`task k; input [3:0] v; output [3:0] q; reg [3:0] m; begin m = v + 1; q = m; end endtask\n${CK} k(a, b);\n${CK} k(c, d);`)],
  ['an automatic task', v(`task automatic k; input [3:0] v; output [3:0] q; integer i; for (i = 0; i < 4; i = i + 1) q[i] = v[3-i]; endtask\n${CK} k(a, b);\n${CK} k(c, d);`)],
  ['two halves', v(`task lo; input [1:0] v; b[1:0] <= v; endtask\ntask hi; input [1:0] v; b[3:2] <= v; endtask\n${CK} lo(a[1:0]);\n${CK} hi(c[1:0]);\n${CK} d <= a;`)],
  ['an initial block\'s task', v(`task z; b = 0; endtask\ninitial z;\n${CK} b <= a;\n${CK} d <= a;`)],
  ['a procedure, each process its signal', h(`begin\nprocess (clk) begin if rising_edge(clk) then p(b, a); if c(0) = '1' then p(b, c); end if; end if; end process;\nprocess (clk) begin if rising_edge(clk) then p(d, c); end if; end process;`)],
  ['the module\'s loop variable, in a task', v(`integer i;\ntask k; input [3:0] v; output [3:0] q; for (i = 0; i < 4; i = i + 1) q[i] = v[3-i]; endtask\n${CK} k(a, b);\n${CK} k(c, d);`)],
  ['in a function', v(`${F}${CK} b <= k(a);\n${CK} d <= k(c);`), [LOOP, LOOP]],
  ['in a function and in the blocks\' own loops', v(`${F}${CK} for (i = 0; i < 4; i = i + 1) b[i] <= c[i];\n${CK} begin for (i = 0; i < 3; i = i + 1) d[i] = a[i]; d = d ^ k(c); end`), [LOOP, LOOP]],
  ['in a function that a task calls', v(`${F}task w; input [3:0] v; output [3:0] q; q = k(v); endtask\n${CK} w(a, b);\n${CK} begin w(c, d); for (i = 0; i < 2; i = i + 1) d[i] = a[i]; end`), [LOOP, LOOP]],
];
test('#11324 what is no conflict: no error, and the netlist does as the simulation, with no other warning', { timeout: 600000 }, async () => {
  for (const [name, files, warnings = []] of BUILT) {
    assert.deepEqual(drivers(files).filter((d) => d.check === 'multi-driver'), [], name);
    const r = await diffSynth({ name, sources: files, top: 't', sim: { cycles: 60 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, warnings, false], `${name}: ${r.reason ?? ''}`);
  }
});
