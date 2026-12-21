// Open synthesis (packages/silinx-fpga/src/synth-open.js), as test/synth-open.test.js (#9257: split from it, each file
// within a test file's 15 minutes): the primitives' and the vectors' synthesis, shift registers, wide multiplexers, ABC9 and
// the efforts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesizeOpen, design, cell, FSM_PROBE, COUNTER, CHAIN } from './synth-open-lib.mjs';
import { synthEffort, abc9RemapCommands, muxfRemapCommands, muxTrees, MUXF_MAP, MUXF_MAP_FILE, MUX_COUNT_FILE, criticalDelay, keepDepth, sliceCount, DEPTH_ABC3, PREMAP_FILE, DEPTH_RULE, logicLevels, deepDesign, DEEP_RULE, DEPTH_SOPB, SOPB_RULE } from '../packages/silinx-fpga/src/synth-open.js';
import { compile, elaborate } from '../core/compile.js';
import { compareNetlist } from './diff-synth.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { netlistSim } from '../packages/silinx-fpga/test/fpga-sim.js';

test('Yosys netlist: ports that differ only in case stay apart (a / A) (#83)', { timeout: 120000 }, async () => {
  const d = elaborate(compile([{ path: 'c.v', text: 'module c(input a, input A, output y, output Y); assign y = a & A; assign Y = a | A; endmodule' }]), 'c');
  const r = await synthesizeOpen(d, { run: yosysNode });
  const nl = readYosysJson(r.files['c.json'], { top: 'c' });
  assert.deepEqual(nl.ports.map(p => p.name).sort(), ['A', 'Y', 'a', 'y']);
  const sim = netlistSim(nl);
  sim.step({ a: 1, A: 0 });
  assert.deepEqual([sim.out().y, sim.out().Y], [0, 1]);
});

// Regression (#98): per-bit clocks of a for-generate reach Yosys as bits (it failed: "posedge … not
// 1 bit wide"); one flip-flop with an asynchronous clear per bit
test('Yosys: clocks and resets that are bits of a vector synthesize, one FDCE per bit (#98)', { timeout: 120000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all;
entity g is port (clks, rs, d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of g is begin
  gen : for k in 0 to 3 generate
    process (clks(k), rs(k)) begin if rs(k) = '1' then q(k) <= '0'; elsif rising_edge(clks(k)) then q(k) <= d(k); end if; end process;
  end generate;
end;`;
  const r = await synthesizeOpen(elaborate(compile([{ path: 'g.vhd', text }]), 'g'), { run: yosysNode });
  assert.equal(r.cells.FDCE, 4);
});

test('shift registers read at a variable tap (#5) as SRL16E: a vector, past 16 stages (SRL16E per 16, falling edge), with an enable, a shift-chain array; a RAM stays a RAM; the netlists simulate like the designs', { timeout: 600000 }, async () => {
  const v = (text, top = 't') => elaborate(compile([{ path: 't.v', lang: 'verilog', text }]), top);
  const cases = [
    ['vector', `module t(input clk, input d, input [3:0] k, output q); reg [15:0] r = 0; always @(posedge clk) r <= {r[14:0], d}; assign q = r[k]; endmodule`,
      { BUFG: 1, IBUF: 6, OBUF: 1, SRL16E: 1 }, []],
    ['40 stages, falling edge', `module t(input clk, input d, input [5:0] k, output q); reg [39:0] r = 40'h12345; always @(negedge clk) r <= {r[38:0], d}; assign q = r[k]; endmodule`,
      { BUFG: 1, IBUF: 8, LUT3: 2, OBUF: 1, SRL16E_1: 5 }, []],
    ['enable, 32 stages', `module t(input clk, input ce, input d, input [4:0] k, output q); reg [31:0] r = 0; always @(posedge clk) if (ce) r <= {r[30:0], d}; assign q = r[k]; endmodule`,
      { BUFG: 1, IBUF: 8, LUT3: 1, OBUF: 1, SRL16E: 3 }, []],
    ['array', `module t(input clk, input [7:0] d, input [3:0] k, output [7:0] q); reg [7:0] m [0:15]; integer i; always @(posedge clk) begin for (i = 15; i > 0; i = i - 1) m[i] <= m[i-1]; m[0] <= d; end assign q = m[k]; endmodule`,
      { BUFG: 1, IBUF: 13, OBUF: 8, SRL16E: 8 }, []],   // (Yosys's "Replacing memory \\m with list of registers": on purpose here, left out)
    ['a RAM (written at an address)', `module t(input clk, input we, input [7:0] d, input [3:0] a, input [3:0] k, output [7:0] q); reg [7:0] m [0:15]; always @(posedge clk) if (we) m[a] <= d; assign q = m[k]; endmodule`,
      { BUFG: 1, IBUF: 18, OBUF: 8, RAM16X1D: 8 }, []],
  ];
  for (const [what, text, cells, warnings] of cases) {
    const design = v(text);
    const r = await synthesizeOpen(design, { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(Object.fromEntries(Object.entries(r.cells).sort()), cells, what);
    assert.deepEqual(r.warnings, warnings, what);
    const d = compareNetlist(design, r, { name: what, sim: { cycles: 400 } });
    assert.equal(d.status, 'pass', `${what}: ${d.report || d.reason}`);
  }
});

// Regression (#631): each run's JSON has the top module alone (#86), selected by its attribute: a top left with
// nothing in it (read_verilog makes it a black box, which write_json -selected leaves out) and an escaped
// identifier (select -module does not take \\1dff) are written too, at both efforts
test('#631 the netlist has its top: an empty one, and an escaped name, at Normal and High', { timeout: 300000 }, async () => {
  for (const effort of ['normal', 'high']) {
    const empty = elaborate(compile([{ path: 'e.v', lang: 'verilog', text: 'module empty_top(output o1, output o2);\nendmodule' }]), 'empty_top');
    const r = await synthesizeOpen(empty, { family: 'spartan3e', run: yosysNode, effort });
    assert.deepEqual(Object.keys(JSON.parse(r.files['empty_top.json']).modules), ['empty_top'], effort);
    assert.equal(r.util.cells, 0);
    const esc = elaborate(compile([{ path: 'x.v', lang: 'verilog', text: 'module \\1dff (input clk, input d, output reg q);\n  always @(posedge clk) q <= d;\nendmodule' }]), '1dff');
    const s = await synthesizeOpen(esc, { family: 'spartan3e', run: yosysNode, effort });
    // (Yosys 0.71 writes \1dff as "1dff" in its JSON, #5605)
    assert.deepEqual(Object.keys(JSON.parse(s.files[`${s.top}.json`]).modules), [s.top.replace(/^\\/, '')], effort);
    assert.equal(s.cells.FDRE ?? s.cells.FD ?? s.cells.FDE, 1, JSON.stringify(s.cells));
    assert.deepEqual(s.warnings, [], effort);
  }
});

test('a shift register on the falling edge alone (SRL16E_1) gets its clock through a BUFG (#219)', { timeout: 120000 }, async () => {
  const design = elaborate(compile([{ path: 't.v', lang: 'verilog', text: 'module t(input clk, input d, output q); reg [7:0] r = 0; always @(negedge clk) r <= {r[6:0], d}; assign q = r[7]; endmodule' }]), 't');
  const r = await synthesizeOpen(design, { family: 'spartan3e', run: yosysNode });
  // (its last stage a flip-flop on the falling edge, #502)
  assert.deepEqual(Object.fromEntries(Object.entries(r.cells).sort()), { BUFG: 1, FDRE_1: 1, IBUF: 2, OBUF: 1, SRL16E_1: 1 });
});

// #502: a fixed-length shift register's last stage is a flip-flop (an SRL16E's clock-to-out, Treg, is 3.76 ns
// on the -4, a flip-flop's 0.59), the stages before it SRL16Es, their initial values kept
test('#502 a fixed-length shift register: its last stage a flip-flop, the stages before it SRL16Es (3, 16, 17, 33 stages; initial values, enable, falling edge, two taps); the netlists simulate like the designs', { timeout: 300000 }, async () => {
  const v = (text) => elaborate(compile([{ path: 't.v', lang: 'verilog', text }]), 't');
  const cases = [
    ['three stages', "module t(input clk, input d, output q); reg [2:0] r = 3'b101; always @(posedge clk) r <= {r[1:0], d}; assign q = r[2]; endmodule",
      { BUFG: 1, FDRE: 1, IBUF: 2, OBUF: 1, SRL16E: 1 }],
    ['16 stages, enable', "module t(input clk, input ce, input d, output q); reg [15:0] r = 16'hA5C3; always @(posedge clk) if (ce) r <= {r[14:0], d}; assign q = r[15]; endmodule",
      { BUFG: 1, FDRE: 1, IBUF: 3, OBUF: 1, SRL16E: 1 }],
    ['17 stages, falling edge', "module t(input clk, input d, output q); reg [16:0] r = 17'h1F0F1; always @(negedge clk) r <= {r[15:0], d}; assign q = r[16]; endmodule",
      { BUFG: 1, FDRE_1: 1, IBUF: 2, OBUF: 1, SRL16E_1: 1 }],
    ['33 stages, enable', "module t(input clk, input ce, input d, output q); reg [32:0] r = 33'h1_2345_6789; always @(posedge clk) if (ce) r <= {r[31:0], d}; assign q = r[32]; endmodule",
      { BUFG: 1, FDRE: 1, IBUF: 3, OBUF: 1, SRL16E: 2 }],
    ['two taps', 'module t(input clk, input d, output q, p); reg [9:0] r = 0; always @(posedge clk) r <= {r[8:0], d}; assign q = r[9]; assign p = r[4]; endmodule',
      { BUFG: 1, FDRE: 2, IBUF: 2, OBUF: 2, SRL16E: 2 }],
  ];
  for (const [what, text, cells] of cases) {
    const design = v(text);
    const r = await synthesizeOpen(design, { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(Object.fromEntries(Object.entries(r.cells).sort()), cells, what);
    assert.deepEqual(r.warnings, [], what);
    const d = compareNetlist(design, r, { name: what, sim: { cycles: 400 } });
    assert.equal(d.status, 'pass', `${what}: ${d.report || d.reason}`);
  }
});

// #511: the wide multiplexers onto MUXF5 / MUXF6 / MUXF7, from the netlist before the LUT mapping, when the usual run
// counted some trees of 8 or 16 inputs; kept by DEPTH_RULE
test('#511 wide multiplexers: the script (muxcover, Silinx\'s map, ABC onto LUT4s alone for the rest), the count of the trees', () => {
  assert.equal(muxfRemapCommands('top', 'spartan3e'), `read_rtlil ${PREMAP_FILE}; muxcover -mux8 -mux16 -nodecode -nopartial; techmap -map ${MUXF_MAP_FILE}; abc -luts 1,1,1,1; clean; `
    + 'techmap -map +/xilinx/ff_map.v; techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; xilinx_dffopt -lut4; opt_lut_ins -tech xilinx; '
    + 'synth_xilinx -family xc3se -ise -flatten -top top -run finalize:');
  assert.equal(muxfRemapCommands('m', 'spartan3'), muxfRemapCommands('m', 'spartan3e').replace('xc3se', 'xc3s'));
  // (the first select into 2:1 multiplexers, ABC's; the others the F-multiplexers)
  assert.match(MUXF_MAP, /module \\\$_MUX16_ [^]*MUXF7 f7 \(\.I0\(a\), \.I1\(b\), \.S\(V\)/);
  assert.match(MUXF_MAP, /module \\\$_MUX4_ [^]*\\\$_MUX_ l0 \(\.A\(A\), \.B\(B\), \.S\(S\)[^]*MUXF5 f5 \(\.I0\(a\), \.I1\(b\), \.S\(T\)/);
  assert.equal(muxTrees({ [MUX_COUNT_FILE]: '18 objects.\n' }), 18);
  assert.equal(muxTrees({ [MUX_COUNT_FILE]: new TextEncoder().encode('0 objects.\n') }), 0);
  assert.equal(muxTrees({}), 0);
  assert.equal(muxTrees(undefined), 0);
});

// a register file of 1-bit registers, written at one address and read at another (iwls05-spi's data[bit_pos])
const regFile = (n, top = `rf${n}`) => { const a = Math.log2(n); return `module ${top}(input clk, input we, input din, input [${a - 1}:0] ws, rs, output reg y);
  reg [${n - 1}:0] r; reg [${a - 1}:0] a;
  always @(posedge clk) begin a <= rs; if (we) r[ws] <= din; y <= r[a]; end
endmodule
`; };
const RF_VHDL = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity rfv is port (clk, we, din : in std_logic; ws, rs : in unsigned(4 downto 0); y : out std_logic); end rfv;
architecture rtl of rfv is
  signal r : std_logic_vector(31 downto 0);
  signal a : unsigned(4 downto 0);
begin
  process (clk) begin
    if rising_edge(clk) then
      a <= rs;
      if we = '1' then r(to_integer(ws)) <= din; end if;
      y <= r(to_integer(a));
    end if;
  end process;
end rtl;
`;
test('#511 wide multiplexers onto MUXF5 / MUXF6 / MUXF7, at Normal and High: faster and smaller, kept; the same function (Verilog and VHDL)', { timeout: 600000 }, async () => {
  const cases = [
    ['32:1, Verilog', elaborate(compile([{ path: 'rf32.v', lang: 'verilog', text: regFile(32) }]), 'rf32'), 2, { MUXF5: 8, MUXF6: 4, MUXF7: 2 }],
    ['128:1, Verilog', elaborate(compile([{ path: 'rf128.v', lang: 'verilog', text: regFile(128) }]), 'rf128'), 9, { MUXF5: 34, MUXF6: 17, MUXF7: 8 }],
    ['32:1, VHDL', design(RF_VHDL, 'rfv'), 2, { MUXF5: 8, MUXF6: 4, MUXF7: 2 }],
  ];
  for (const [what, d, trees, muxes] of cases) {
    const top = d.top.name;
    const count = () => { const f = (...a) => { if (!FSM_PROBE.test(a[0].join(' '))) f.n++; return yosysNode(...a); }; f.n = 0; return f; };
    const normal = count();
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: normal, effort: 'normal' });
    // (the usual run and the one with the trees)
    assert.equal(normal.n, 2, what);
    const usual = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort: 'normal', depth: false });
    assert.deepEqual([r.depth.muxf.trees, r.depth.muxf.kept, r.depth.tried], [trees, true, false], `${what}: ${JSON.stringify(r.depth)}`);
    assert.deepEqual(Object.fromEntries(Object.entries(r.cells).filter(([k]) => /^MUXF/.test(k)).sort()), muxes, what);
    assert.equal(usual.util.muxes, 0, what);
    const ns = [criticalDelay(usual.files[`${top}.json`], top), criticalDelay(r.files[`${top}.json`], top)];
    assert.ok(ns[1] < ns[0] * 0.85, `${what}: ${ns[1]} ns against ${ns[0]}`);
    assert.ok(r.util.luts < usual.util.luts, `${what}: ${r.util.luts} LUTs against ${usual.util.luts}`);
    assert.deepEqual(r.warnings, [], what);
    assert.deepEqual(usual.warnings, [], what);
    const c = compareNetlist(d, r, { name: `muxf-${top}`, seed: top, sim: { cycles: 600 } });
    assert.equal(c.status, 'pass', `${what}: ${c.report || c.reason}`);
    // High: the same netlist kept before its other mappings
    const hi = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
    assert.deepEqual([hi.depth.muxf.kept, hi.util.luts, hi.util.muxes], [true, r.util.luts, r.util.muxes], what);
    assert.deepEqual(hi.warnings, [], what);
  }
});
test('#511 wide multiplexers: not kept when they take more slices than the rule allows (registers straight from the inputs: the F-multiplexers\' slices have no room for them); a design without them is one run at Normal', { timeout: 300000 }, async () => {
  const text = `module wide(input clk, input [127:0] d, input [6:0] s, output reg y);
  reg [127:0] rd; reg [6:0] rs;
  always @(posedge clk) begin rd <= d; rs <= s; y <= rd[rs]; end
endmodule
`;
  const d = elaborate(compile([{ path: 'wide.v', lang: 'verilog', text }]), 'wide');
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  const json = r.files['wide.json'];
  const sl = sliceCount(json, 'wide');
  assert.equal(r.depth.muxf.kept, false, JSON.stringify(r.depth));
  assert.equal(r.util.muxes, 0);
  // (faster and with fewer LUTs, but more slices than it gains in speed)
  assert.ok(r.depth.muxf.ns < criticalDelay(json, 'wide') && r.depth.muxf.luts < r.util.luts, JSON.stringify(r.depth));
  assert.ok(r.depth.muxf.slices > sl * (1 + Math.max(DEPTH_RULE.luts, 1 - r.depth.muxf.ns / criticalDelay(json, 'wide'))), `${r.depth.muxf.slices} slices against ${sl}`);
  assert.equal(keepDepth([criticalDelay(json, 'wide'), r.depth.muxf.ns], [r.util.luts, r.depth.muxf.luts], DEPTH_RULE, [sl, r.depth.muxf.slices]), false);
  assert.deepEqual(r.warnings, []);
  const c = compareNetlist(d, r, { name: 'muxf-wide', seed: 'wide', sim: { cycles: 300 } });
  assert.equal(c.status, 'pass', c.report || c.reason);
  // the counter: no tree, the usual run alone (and the mappings for speed from it, #652, #653, and the wider one, #54), no muxf in r.depth
  const count = () => { const f = (...a) => { if (!FSM_PROBE.test(a[0].join(' '))) f.n++; return yosysNode(...a); }; f.n = 0; return f; };
  const one = count();
  const n = await synthesizeOpen(design(COUNTER, 'counter'), { family: 'spartan3e', run: one, effort: 'normal' });
  assert.deepEqual([one.n - !!n.depth.speed - !!n.depth.fold - !!n.depth.wide, n.depth.muxf], [1, undefined]);
  assert.deepEqual(n.warnings, []);
});

// #377: ABC9 onto LUT4s alone, one more candidate of effort High (research/synth-quality/README.md, "ABC9")
test('ABC9 candidate (#377): its script, from the netlist before the LUT mapping, the cells\' models and Silinx\'s SRL16E_1 read first', () => {
  assert.equal(abc9RemapCommands('top', 'spartan3e'), 'read_verilog -lib -specify +/xilinx/cells_sim.v; read_verilog -lib +/xilinx/cells_xtra.v; '
    + `read_verilog -lib silinx_srl_cells.v; read_rtlil -nooverwrite ${PREMAP_FILE}; `
    // (the clock nets' names kept through ABC9, #496)
    + 'select -set silinx_clocks t:* %ci1:+[C]:+[CLK]:+[CLKA]:+[CLKB]:+[WCLK]:+[CLKIN] w:* %i; setattr -set keep 1 @silinx_clocks; '
    + 'synth_xilinx -family xc3se -ise -flatten -top top -abc9 -nowidelut -run map_luts:; setattr -unset keep @silinx_clocks');
});

test('ABC9 candidate (#377): kept when better (the gates example: 1 LUT instead of 2), equal to the RTL; abc9: false leaves it out; with 4 Yosys at once the same', { timeout: 300000 }, async () => {
  const fs = await import('node:fs');
  const text = fs.readFileSync(new URL('../examples/gates-fpga/src/gates.vhd', import.meta.url), 'utf8');
  const d = elaborate(compile([{ path: 'gates.vhd', lang: 'vhdl', text }]), 'gates');
  const r = await synthesizeOpen(d, { run: yosysNode });
  assert.deepEqual([r.depth.abc9.kept, r.depth.abc9.luts, r.util.luts], [true, 1, 1], JSON.stringify(r.depth));
  assert.deepEqual(r.warnings, []);
  const c = compareNetlist(d, r, { name: 'gates', seed: 'gates', sim: { cycles: 64 } });
  assert.equal(c.status, 'pass', c.report || c.reason);
  // without the candidate: the usual mapping's 2 LUTs, no abc9 in r.depth
  const off = await synthesizeOpen(d, { run: yosysNode, abc9: false });
  assert.deepEqual([off.depth.abc9, off.util.luts], [undefined, 2]);
  // started with the first mappings when run() has 4 Yosys at a time (#277): the same choice
  const run4 = Object.assign((...a) => yosysNode(...a), { parallel: 4 });
  const r4 = await synthesizeOpen(d, { run: run4 });
  assert.deepEqual([r4.depth.abc9.kept, r4.util.luts], [true, 1]);
});

test('ABC9 candidate (#377): a falling-edge shift register (SRL16E_1, a black box of Silinx\'s) maps, not a failed optional mapping', { timeout: 120000 }, async () => {
  const d = elaborate(compile([{ path: 't.v', lang: 'verilog', text: 'module t(input clk, input d, output q); reg [7:0] r = 0; always @(negedge clk) r <= {r[6:0], d}; assign q = r[7]; endmodule' }]), 't');
  const r = await synthesizeOpen(d, { run: yosysNode });
  assert.equal(r.depth.failed, undefined, r.depth.failed);
  assert.ok(r.depth.abc9, JSON.stringify(r.depth));
  assert.deepEqual(r.warnings, []);
  assert.equal(r.cells.SRL16E_1, 1);
});

// #282: the synthesis's Optimization Effort: Normal (the projects' default) one Yosys run, the usual mapping
// (a design written as gates: its adders' chains too, #377, test/carry-chain.test.js), and since #652 / #653 the
// mappings for speed from its netlist before the LUT mapping (the speedup's, the enables folded: one or two
// remaps, 0.3 to 1 s more); High every mapping, the fastest kept (the default of synthesizeOpen, for the quality
// comparisons)
test('#282 Optimization Effort: Normal synthesizes once (no depth-oriented mapping, no carry chains; the mappings for speed and the wider one from that run, #652, #54), High as before; the project\'s property', { timeout: 180000 }, async () => {
  assert.equal(synthEffort(undefined), 'normal');
  assert.equal(synthEffort({ optLevel: 1 }), 'normal');
  assert.equal(synthEffort({ optLevel: 2 }), 'high');
  assert.equal(synthEffort({ optLevel: '2' }), 'high');
  const chain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text: CHAIN }]), 'chain');
  const count = () => { const f = (...a) => { if (!FSM_PROBE.test(a[0].join(' '))) f.n++; return yosysNode(...a); }; f.n = 0; return f; };
  const normal = count(), high = count();
  const n = await synthesizeOpen(chain, { family: 'spartan3e', run: normal, effort: 'normal' });
  const hi = await synthesizeOpen(chain, { family: 'spartan3e', run: high });
  // (the speedup's remap; the enables folded too when the critical path ends on a clock enable; the wider mapping, #54, not kept)
  assert.ok(n.depth.speed, JSON.stringify(n.depth));
  assert.equal(n.depth.wide.kept, false, JSON.stringify(n.depth));
  assert.equal(normal.n, 3 + !!n.depth.fold);
  assert.ok(high.n > 4, String(high.n));
  assert.deepEqual([n.depth.tried, n.chains.length], [false, 0]);
  // (its 9 levels of logic: not limited by its depth, #468)
  assert.deepEqual([n.depth.levels, n.depth.auto], [9, false]);
  assert.deepEqual(n.warnings, []);
  // the usual mapping: slower than High's on this comparator chain; the speedup's mapping kept, as fast as High's or
  // faster (#652); the same function
  const usualNs = (await synthesizeOpen(chain, { family: 'spartan3e', run: yosysNode, effort: 'normal', speed: false })).files['chain.json'];
  assert.ok(criticalDelay(usualNs, 'chain') > criticalDelay(hi.files['chain.json'], 'chain'));
  assert.equal(n.depth.speed.kept, true, JSON.stringify(n.depth));
  assert.ok(criticalDelay(n.files['chain.json'], 'chain') <= criticalDelay(hi.files['chain.json'], 'chain'), JSON.stringify([n.depth, hi.depth]));
  const d = compareNetlist(chain, n, { name: 'effort-normal-chain', sim: { cycles: 200 } });
  assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
});

// #468: at Normal, a design limited by its logic depth (DEEP_RULE: more than 16 levels, 1500 LUTs at most since #611)
// gets High's mappings too, kept when DEEP_RULE.gain faster than Normal's own netlist (#611, #652); the others keep the one run
test('#611 Optimization Effort Normal: High\'s mappings not a given part faster than Normal\'s own netlist are dropped, that one kept', { timeout: 180000 }, async () => {
  const text = CHAIN.replace(/23/g, '47').replace('i < 24', 'i < 48');
  const deepChain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text }]), 'chain');
  // (a rule asking for 99 % less: refused; the netlist, its cells and warnings Normal's own, as with depth: false)
  const n = await synthesizeOpen(deepChain, { family: 'spartan3e', run: yosysNode, effort: 'normal', deepRule: { ...DEEP_RULE, gain: 0.99 } });
  const one = await synthesizeOpen(deepChain, { family: 'spartan3e', run: yosysNode, effort: 'normal', depth: false });
  assert.deepEqual([n.depth.levels, n.depth.auto, n.depth.normal.kept], [17, true, true]);
  assert.ok(n.depth.high.ns < n.depth.normal.ns * 0.6, JSON.stringify(n.depth));
  assert.equal(n.files['chain.json'], one.files['chain.json']);
  assert.deepEqual(n.cells, one.cells);
  assert.deepEqual(n.warnings, []);
  // a design of more LUTs than DEEP_RULE.maxLuts: High's mappings not tried (the SOP balancing alone, #654: refused here,
  // not 99 % faster; without the critical path's remaps, #652, Normal's own netlist)
  const big = await synthesizeOpen(deepChain, { family: 'spartan3e', run: yosysNode, effort: 'normal', deepRule: { ...DEEP_RULE, maxLuts: 10, gain: 0.99 }, speed: false });
  assert.deepEqual([big.depth.levels, big.depth.auto, big.depth.tried, big.depth.sopb.kept], [17, false, false, false]);
  assert.equal(big.files['chain.json'], one.files['chain.json']);
  assert.deepEqual(big.warnings, []);
});

// ------------------------------------------------------------------ the GIA's SOP balancing (#654)
test('#654 logic depth: the GIA\'s SOP balancing (DEPTH_SOPB), a deep design\'s candidate at both efforts; a comparator chain of 48 bits keeps it (6.5 ns estimated against DEPTH_ABC3\'s 8.3 and the usual 20.3), equal to the RTL; a shallow design does not make it', { timeout: 300000 }, async () => {
  assert.equal(DEPTH_SOPB, 'strash; &get -n; &sopb; &if -g -K 6; &synch2; &sopb; &if -g -K 6; &synch2; &if -K 4; &put; mfs2');
  assert.deepEqual(SOPB_RULE, { levels: 16, maxLuts: 20000 });
  const text = CHAIN.replace(/23/g, '47').replace('i < 24', 'i < 48');
  const deepChain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text }]), 'chain');
  for (const effort of ['high', 'normal']) {
    const r = await synthesizeOpen(deepChain, { family: 'spartan3e', run: yosysNode, effort });
    const dp = JSON.stringify(r.depth);
    assert.equal(r.depth.sopb.kept, true, dp);
    // (faster than every other candidate, the usual mapping's slices)
    assert.ok(r.depth.sopb.ns <= r.depth.third.ns * 0.85 && r.depth.sopb.ns <= r.depth.ns[0] * 0.4, dp);
    assert.ok(r.depth.sopb.slices <= r.depth.slices[0], dp);
    assert.deepEqual([r.util.luts, criticalDelay(r.files['chain.json'], 'chain'), logicLevels(r.files['chain.json'], 'chain') <= 6], [r.depth.sopb.luts, r.depth.sopb.ns, true]);
    assert.deepEqual(r.warnings, []);
    const d = compareNetlist(deepChain, r, { name: `sopb-chain-${effort}`, sim: { cycles: 300 } });
    assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
  }
  // at Normal, too large for High's mappings (DEEP_RULE.maxLuts): the SOP balancing alone, kept (69 % faster: more than
  // DEEP_RULE.gain), equal to the RTL
  const big = await synthesizeOpen(deepChain, { family: 'spartan3e', run: yosysNode, effort: 'normal', deepRule: { ...DEEP_RULE, maxLuts: 10 } });
  assert.deepEqual([big.depth.auto, big.depth.tried, big.depth.wide.kept, big.depth.sopb.kept], [false, false, false, true], JSON.stringify(big.depth));
  assert.equal(criticalDelay(big.files['chain.json'], 'chain'), big.depth.sopb.ns);
  assert.deepEqual(big.warnings, []);
  const d = compareNetlist(deepChain, big, { name: 'sopb-chain-big', sim: { cycles: 300 } });
  assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
  // a design of 16 levels or fewer: not made (the counter; the 24-bit chain, 9 levels)
  for (const [name, dsg] of [['counter', design(COUNTER, 'counter')], ['chain', elaborate(compile([{ path: 'chain.v', lang: 'verilog', text: CHAIN }]), 'chain')]]) {
    const r = await synthesizeOpen(dsg, { family: 'spartan3e', run: yosysNode });
    assert.equal(r.depth.sopb, undefined, name);
  }
});

test('#654 the SOP balancing failing (Yosys crashed): the netlist chosen before kept, with a warning', { timeout: 300000 }, async () => {
  const text = CHAIN.replace(/23/g, '47').replace('i < 24', 'i < 48');
  const deepChain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text }]), 'chain');
  const crashed = Object.assign(new Error('Yosys failed: RangeError: out of memory'), { crash: true });
  const run = async (args, files, onLine) => { if (files['silinx_depth.abc'] === DEPTH_SOPB) throw crashed; return yosysNode(args, files, onLine); };
  const r = await synthesizeOpen(deepChain, { family: 'spartan3e', run, effort: 'normal', deepRule: { ...DEEP_RULE, maxLuts: 10 } });
  assert.deepEqual(r.warnings, ['Warning: the mapping balanced as sums of products failed (Yosys failed: RangeError: out of memory): the netlist chosen before is kept']);
  assert.deepEqual(r.depth.sopb, { kept: false, failed: 'Yosys failed: RangeError: out of memory' });
  const one = await synthesizeOpen(deepChain, { family: 'spartan3e', run: yosysNode, effort: 'normal', depth: false });
  assert.equal(r.files['chain.json'], one.files['chain.json']);
});
test('#468 logicLevels: the LUTs and MUXF5s on the deepest path between sequential cells; deepDesign', () => {
  // a netlist by hand: FF -> LUT -> LUT -> MUXF5 (with a LUT on I1) -> MUXF6 -> FF; a carry chain of 3
  // MUXCYs after a LUT; an input -> INV -> output
  let bit = 2;
  const cells = {}, b = () => bit++;
  const cell = (name, type, ins, outs) => { cells[name] = { type, port_directions: { ...Object.fromEntries(Object.keys(ins).map(p => [p, 'input'])), ...Object.fromEntries(Object.keys(outs).map(p => [p, 'output'])) }, connections: { ...ins, ...outs } }; };
  const q = b(), l1 = b(), l2 = b(), l3 = b(), f5 = b(), f6 = b(), c0 = b(), c1 = b(), c2 = b(), s = b(), i = b(), o = b();
  cell('ff', 'FDRE', { D: [f6], C: [b()] }, { Q: [q] });
  cell('a', 'LUT2', { I0: [q], I1: [q] }, { O: [l1] });
  cell('b2', 'LUT1', { I0: [l1] }, { O: [l2] });
  cell('c', 'LUT1', { I0: [q] }, { O: [l3] });
  cell('m5', 'MUXF5', { I0: [l2], I1: [l3], S: [q] }, { O: [f5] });
  cell('m6', 'MUXF6', { I0: [f5], I1: [f5], S: [q] }, { O: [f6] });
  cell('sl', 'LUT2', { I0: [q], I1: [q] }, { O: [s] });
  cell('k0', 'MUXCY', { CI: ['0'], DI: [q], S: [s] }, { O: [c0] });
  cell('k1', 'MUXCY', { CI: [c0], DI: [q], S: [s] }, { O: [c1] });
  cell('k2', 'MUXCY', { CI: [c1], DI: [q], S: [s] }, { O: [c2] });
  cell('ff2', 'FDRE', { D: [c2], C: [b()] }, { Q: [b()] });
  cell('n', 'INV', { I: [i] }, { O: [o] });
  const json = { modules: { t: { ports: {}, cells, netnames: {} } } };
  // (a, b2, m5: the LUTs then the MUXF5, the MUXF6 none; the carry chain: its LUT alone)
  assert.equal(logicLevels(json, 't'), 3);
  assert.equal(deepDesign(json, 't'), false);
  assert.equal(deepDesign(json, 't', { levels: 2 }), true);
  // (#652: kept at Normal when 10 % faster, ITC'99 b05 and b14 23 and 13 % faster by the estimate, 13 and 5 % by trce)
  assert.deepEqual(DEEP_RULE, { levels: 16, maxLuts: 1500, gain: 0.1 });
  // a chain of 20 LUTs: deep; of 6000 LUTs in parallel besides: too large for the depth mappings
  const chain = (n, extra) => {
    const cs = {};
    let prev = 2;
    cs.f = { type: 'FDRE', port_directions: { D: 'input', Q: 'output' }, connections: { D: [100 + n], Q: [2] } };
    for (let k = 0; k < n; k++) cs[`l${k}`] = { type: 'LUT1', port_directions: { I0: 'input', O: 'output' }, connections: { I0: [prev], O: [prev = 101 + k] } };
    for (let k = 0; k < extra; k++) cs[`x${k}`] = { type: 'LUT1', port_directions: { I0: 'input', O: 'output' }, connections: { I0: [2], O: [100000 + k] } };
    return { modules: { t: { ports: {}, cells: cs, netnames: {} } } };
  };
  assert.equal(logicLevels(chain(20, 0), 't'), 20);
  assert.equal(deepDesign(chain(16, 0), 't'), false);
  assert.equal(deepDesign(chain(17, 0), 't'), true);
  // (#611: 1500 LUTs at most, ITC'99 b20 to b22 and the EPFL voter and sin, of 2000 to 3300, as fast with High's mappings)
  assert.equal(deepDesign(chain(17, DEEP_RULE.maxLuts - 17), 't'), true);
  assert.equal(deepDesign(chain(17, DEEP_RULE.maxLuts - 16), 't'), false);
  assert.equal(deepDesign(chain(17, DEEP_RULE.maxLuts - 16), 't', { levels: 16 }), true);
});
test('#468 Optimization Effort Normal: a comparator chain of 17 levels gets the mappings for speed, faster; the same function', { timeout: 180000 }, async () => {
  const text = CHAIN.replace(/23/g, '47').replace('i < 24', 'i < 48');
  const deepChain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text }]), 'chain');
  const count = () => { const f = (...a) => { if (!FSM_PROBE.test(a[0].join(' '))) f.n++; return yosysNode(...a); }; f.n = 0; return f; };
  const auto = count(), alone = count();
  const n = await synthesizeOpen(deepChain, { family: 'spartan3e', run: auto, effort: 'normal' });
  // (depth: false, the usual mapping alone: Normal before #468)
  const one = await synthesizeOpen(deepChain, { family: 'spartan3e', run: alone, effort: 'normal', depth: false });
  assert.equal(alone.n, 1);
  assert.ok(auto.n > 1, String(auto.n));
  assert.deepEqual([n.depth.levels, n.depth.auto, n.depth.tried, n.depth.kept], [17, true, true, true]);
  // (#611: High's mappings DEEP_RULE.gain faster than Normal's own netlist at least, kept)
  assert.equal(n.depth.normal.kept, false);
  assert.equal(n.depth.normal.luts, one.util.luts);
  assert.ok(criticalDelay(n.files['chain.json'], 'chain') <= n.depth.normal.ns * 0.75, JSON.stringify(n.depth.normal));
  assert.deepEqual(one.depth.levels, undefined);
  assert.deepEqual(n.warnings, []);
  assert.deepEqual(one.warnings, []);
  const [nsAuto, nsOne] = [criticalDelay(n.files['chain.json'], 'chain'), criticalDelay(one.files['chain.json'], 'chain')];
  assert.ok(nsAuto < nsOne * 0.6, `${nsAuto} ns against ${nsOne}`);
  const d = compareNetlist(deepChain, n, { name: 'effort-normal-deep-chain', sim: { cycles: 200 } });
  assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
});
