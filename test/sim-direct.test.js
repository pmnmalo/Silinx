// The plain connections run directly (#9262, packages/silinx-hdl/src/sim-direct.js): a process that copies a signal, a
// constant bit or a constant slice to another runs without the interpreter. A run with it is the run without it ({ direct:
// false }), the processes on plain numbers (test/sim-fast.test.js) left out of both, its whole event trace compared (sim-trace-lib.mjs: every process run, write, change and message, each at its
// time, delta and stamp): on small designs of each case (X, Z and weak values, several drivers, signs, indexes out of range,
// forced and released signals, runs in steps, a restart, the delta limit), on every example's test bench, and on the
// netlists of the ECP5, Gowin, iCE40, GateMate, Nexus and 7-series; with a debugger and with coverage; and which processes it takes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { dutGenerics } from '../core/sim-model.js';
import { withParameters } from '../core/netlist-verilog.js';
import { Simulator } from '../core/simulator.js';
import { simDebugger, stopText } from '../packages/silinx-hdl/src/sim-debug.js';
import { directOf, interpretAll } from '../packages/silinx-hdl/src/sim-direct.js';
import { simCoverage } from '../packages/silinx-hdl/src/sim-coverage.js';
import * as V from '../core/values.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { EXAMPLES, example } from './examples-lib.mjs';
import { traceSim } from './sim-trace-lib.mjs';

const designOf = (sources, top) => {
  const lib = compile([...primitiveSources(sources), ...sources]), d = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...d.diags].filter((x) => x.severity === 'error').map((x) => x.message), [], top);
  return d;
};
const directs = (sim) => sim.rts.filter((r) => r.direct).length;

/** `drive(sim)` run both ways on the design: the same trace, statistics, log and final values; { sim (the direct run's), trace }. */
function both(sources, top, drive, { atLeast = 1, opts = {} } = {}) {
  const [a, b] = [false, true].map((direct) => {
    const sim = new Simulator(designOf(sources, top), { ...opts, direct, numbers: false });
    const trace = traceSim(sim, { keep: 20000 });
    drive(sim);
    return { sim, trace, hash: trace.hash() };
  });
  assert.equal(directs(a.sim), 0, 'all by the interpreter');
  assert.ok(directs(b.sim) >= atLeast, `${directs(b.sim)} connections run directly, not ${atLeast} or more`);
  assert.deepEqual(b.trace.lines, a.trace.lines, top);
  assert.deepEqual([b.trace.count, b.hash, b.sim.stats, b.sim.now], [a.trace.count, a.hash, a.sim.stats, a.sim.now], top);
  assert.deepEqual(b.sim.log, a.sim.log);
  return b;
}
const v = (text, path = 't.v') => [{ path, lang: 'verilog', text }];
const sigOf = (sim, name) => sim.design.signals.find((s) => s.name === name && s.t.kind === 'logic');

const PARTS = `module leaf(input a, output y); assign y = a; endmodule
module inv(input a, output y); assign y = ~a; endmodule
module nib(input [3:0] a, output [3:0] y); assign y = a; endmodule
module sgn(input signed [3:0] a, output signed [7:0] y); assign y = a; endmodule
`;

test('#9262 bits, slices and whole signals, ascending and descending ranges, X and Z, two drivers of a net: the same trace', () => {
  const { sim } = both(v(`${PARTS}module tb;
  reg [7:0] d = 8'b1x0z_0110; reg [0:7] e = 8'h35; wire [7:0] q; wire [0:7] r; wire [3:0] n, m; wire [7:0] s; wire t; reg en = 0;
  leaf a0(.a(d[0]), .y(q[7])); leaf a1(.a(d[4]), .y(q[6])); leaf a2(.a(d[6]), .y(q[5])); leaf a3(.a(e[0]), .y(r[7])); leaf a4(.a(e[7]), .y(r[0]));
  nib b0(.a(d[7:4]), .y(n)); nib b1(.a(e[2:5]), .y(m)); nib b2(.a(n), .y(q[3:0])); sgn c0(.a(d[3:0]), .y(s));
  leaf d0(.a(d[1]), .y(t)); leaf d1(.a(d[2]), .y(t)); assign q[4] = en ? d[3] : 1'bz; assign q[4] = en ? 1'bz : d[5];
  always @(q) $display("%0t q=%b", $time, q); always @(t) $display("%0t t=%b s=%0d", $time, t, s);
  integer i; initial begin for (i = 0; i < 20; i = i + 1) begin #5 d = i == 4 ? 8'b1x0z_0110 : i == 5 ? 8'h5a : d * 7 + i; e = e + 8'h1d; if (i == 18) d[2] = 1'bx; if (i == 19) d[5] = 1'bz; en = i[1]; end #5 $finish; end
endmodule`), 'tb', (s) => s.run(1e9), { atLeast: 20 });
  assert.deepEqual([!!sim.finished, sim.log.length > 20], [true, true], `${sim.log.length} lines`);
});

test('#11117 a buf runs directly too, a z on its input an x: a bit, a slice, a whole signal, and one of a net that nothing drives', () => {
  const { sim } = both(v(`module tb; reg [3:0] d = 4'b0000; wire [3:0] q, n; wire a, b, u;
  buf b0(q[0], d[0]); buf b1(q[1], d[1]); buf b2(a, b); buf b3(b, d[3]); buf b4(u, n[2]);
  initial begin #1 d = 4'b1x10; #1 d = 4'bz0z1; #1 d = 4'bx1xz; #1 $display("%b %b", q, u); end always @(q or a or b) $display("%0t %b %b %b", $time, q, a, b); endmodule`), 'tb', (s) => s.run(1e9), { atLeast: 5 });
  const lines = sim.log.map((l) => l.text);
  assert.equal(lines.at(-1), 'zzxx x');
  assert.ok(lines.includes('2 zzx1 x x'), lines.join('; '));
});

test('#9262 std_logic with weak values and several drivers, \'event and the order of the reports: the same trace', () => {
  const vhd = `library ieee; use ieee.std_logic_1164.all;
entity buf1 is port (a : in std_logic; y : out std_logic); end buf1;
architecture r of buf1 is begin process (a) begin y <= a; if a'event then report "buf " & std_logic'image(a); end if; end process; end r;
library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture t of tb is signal d : std_logic_vector(7 downto 0) := "HL01XZW-"; signal q : std_logic_vector(0 to 7); signal bus1 : std_logic;
begin
  g : for i in 0 to 7 generate u : entity work.buf1 port map (a => d(i), y => q(i)); end generate;
  u1 : entity work.buf1 port map (a => d(0), y => bus1); u2 : entity work.buf1 port map (a => d(7), y => bus1); bus1 <= 'H';
  process (q, bus1) begin if bus1'event then report "bus " & std_logic'image(bus1); end if; end process;
  process begin wait for 5 ns; d <= "01HLZXW0"; wait for 5 ns; d <= "ZZZZZZZZ"; wait for 5 ns; d <= "10101010"; wait for 0 ns; d <= "HHHHLLLL"; wait; end process;
end t;`;
  const { sim } = both([{ path: 't.vhd', lang: 'vhdl', text: vhd }], 'tb', (s) => s.run(1e8), { atLeast: 10 });
  assert.ok(sim.log.length > 10);
});

const COUNT = `${PARTS}module tb; reg clk = 0; reg [3:0] c = 0; wire [3:0] q; always #5 clk = ~clk; always @(posedge clk) c <= c + 1;
  leaf a(.a(c[0]), .y(q[0])); leaf b(.a(c[1]), .y(q[1])); nib n(.a({2'b0, c[3:2]}), .y()); leaf e(.a(c[2]), .y(q[2])); leaf f(.a(c[3]), .y(q[3]));
  always @(q) $display("%0t %b", $time, q); endmodule`;

test('#9262 forced and released signals, a run in steps, a stop at every event, a restart: the same trace', () => {
  both(v(COUNT), 'tb', (s) => {
    s.run(33000);
    const q = sigOf(s, 'q'), c = sigOf(s, 'c');
    s.force(c, V.fromBits('1x0z')); s.run(47000); s.force(q, V.fromBits('zzzz')); s.run(61000); s.release(c); s.run(80000); s.release(q);
    for (let t = 80000; t < 120000; t += 777) s.run(t);
    for (let i = 0; i < 25; i++) s.run(Infinity, { maxSteps: 1 });
    s.reset(); s.run(90000);
  }, { atLeast: 8 });
});

test('#9262 a combinational loop through connections: the delta limit\'s error, at the same delta', () => {
  const vhd = `library ieee; use ieee.std_logic_1164.all;
entity buf1 is port (a : in std_logic; y : out std_logic); end buf1;
architecture r of buf1 is begin y <= a; end r;
library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture t of tb is signal w : std_logic_vector(1 downto 0); signal r : std_logic := '0';
begin w(1) <= (not w(0)) and r; u : entity work.buf1 port map (a => w(1), y => w(0)); r <= '1' after 5 ns; end t;`;
  const { sim } = both([{ path: 't.vhd', lang: 'vhdl', text: vhd }], 'tb', (s) => s.run(1e6), { opts: { maxDeltas: 200 } });
  assert.deepEqual(sim.log.map((e) => [e.kind, e.text]), [['error', 'delta cycle limit (200) exceeded at 5 ns: combinational loop?'],
    ['note', 'simulation finished ($error) at 5 ns']]);
});

test('#9262 a debugger: a breakpoint on a connection stops at it, its steps and the runs between them the same; without breakpoints directly again', () => {
  const stops = [];
  both(v(`module tb; reg [1:0] d = 0; wire [1:0] y; wire z;
  assign y[0] = d[1];
  assign y[1] = d[0];
  assign z = y[0];
  always #5 d = d + 1;
endmodule`), 'tb', (s) => {
    const dbg = simDebugger(s), at = [];
    const note = () => at.push(s.stopped && stopText(s.stopped));
    s.run(12000);
    assert.deepEqual(dbg.setBreakpoints([{ file: 't.v', line: 4 }]).warnings, []);
    s.run(40000); note(); assert.equal(dbg.resume({ mode: 'into' }), null); s.run(40000); note(); dbg.resume({ mode: 'over' }); s.run(40000); note(); dbg.resume({ mode: 'out' }); s.run(40000); note();
    dbg.setBreakpoints([]); dbg.resume({}); s.run(70000);   // (no breakpoint while stopped inside a connection: on from its statement)
    dbg.pause(); s.run(90000); note(); dbg.resume({}); s.run(120000); note();
    stops.push(at);
  }, { atLeast: 3 });
  assert.deepEqual(stops[1], stops[0]);
  assert.match(stops[0][0], /stopped at t\.v:4 \(breakpoint\)/);
  assert.equal(stops[0].at(-1), null);
});

test('#9262 the coverage counted the same', () => {
  const [a, b] = [false, true].map((direct) => {
    const s = new Simulator(designOf(v(COUNT), 'tb'), { direct }), cov = simCoverage(s);
    s.run(200000);
    return cov.result();
  });
  assert.deepEqual(b, a);
  assert.ok(a.instances.some((i) => i.module === 'leaf' && i.statements.items.some((s) => s.count > 1)));
});

test('#9262 which processes run directly: plain copies alone; the switches', () => {
  const d = designOf(v(`${PARTS}module tb; reg [3:0] a = 1; reg [1:0] i = 0; wire [3:0] y; wire p, o, w; assign #3 w = a[0];
  assign p = a[i];
  assign y = a + 1;
  assign o = a[7];
  leaf l(.a(a[2]), .y()); initial #1 a = 2; endmodule`), 'tb');
  const of = (line) => d.procs.filter((p) => p.loc?.line === line && p.mode === 'comb').map((p) => !!directOf(p));
  assert.deepEqual([of(6), of(7)], [[false], [false]], 'an index that varies, an expression');
  assert.deepEqual(of(8), [true], 'a constant bit out of range, read as the interpreter does: X');
  assert.ok(of(9).includes(true));
  assert.ok(d.procs.filter((p) => p.body?.delay).every((p) => !directOf(p)), 'a delay');
  const was = process.env.SILINX_SIM_INTERPRET;
  try {
    for (const [val, all] of [['1', true], ['0', false], ['', false], [undefined, false]]) {
      if (val === undefined) delete process.env.SILINX_SIM_INTERPRET; else process.env.SILINX_SIM_INTERPRET = val;
      assert.equal(interpretAll(), all, `SILINX_SIM_INTERPRET=${val}`);
      const s = new Simulator(d); s.run(5000);
      assert.equal(directs(s) === 0, all);
    }
    globalThis.SILINX_SIM_INTERPRET = true;
    assert.equal(interpretAll(), true);
  } finally { delete globalThis.SILINX_SIM_INTERPRET; if (was === undefined) delete process.env.SILINX_SIM_INTERPRET; else process.env.SILINX_SIM_INTERPRET = was; }
});

// a test bench's run until `most` entries of the trace: enough of each design, not its whole run
const until = (most) => (s) => { for (let t = 1e6; !s.finished && s.stats.procRuns < most && t < 1e11; t *= 1.5) s.run(t); };
const pick = (l) => l.map(({ path, lang, text }) => ({ path, lang, text }));

for (const name of EXAMPLES) {
  test(`#9262 example ${name}: its test bench's trace the same`, { timeout: 120000 }, () => {
    const ex = example(name);
    both(pick([...ex.design, ...ex.sim]), ex.project.simTop, until(60000), { atLeast: 0 });
  });
}

const FAMILIES = [['ECP5', 'ecp5', 'ECP5'], ['Gowin', 'gowin', 'GOWIN'], ['iCE40', 'ice40', 'ICE40'], ['GateMate', 'gatemate', 'GATEMATE'], ['Nexus', 'nexus', 'CROSSLINKNX'], ['7-series', 'xc7', 'XC7']];
for (const [family, file, key] of FAMILIES) {
  test(`#9262 stopwatch-fpga's and uart-fpga's ${family} netlists: their test benches' trace the same`, { timeout: 300000 }, async () => {
    const backend = (await import(`../packages/silinx-fpga/src/open-flow-${file}.js`))[key];
    for (const name of ['stopwatch-fpga', 'uart-fpga']) {
      const ex = example(name), top = ex.project.top, design = pick(ex.design), sim = pick(ex.sim), all = [...design, ...sim];
      const g = dutGenerics(designOf(all, ex.project.simTop), top), fe = flowFrontEnd(design, top, { generics: g.generics });
      assert.deepEqual(fe.errors, []);
      const r = await backend.synth(fe.input(), { run: yosysNode });
      const netlist = { path: `${top}_synthesis.v`, lang: 'verilog', text: withParameters(r.files[`${r.top}_yosys.v`], g.generics) };
      both([netlist, ...sim], ex.project.simTop, until(150000), { atLeast: 50 });
    }
  });
}
