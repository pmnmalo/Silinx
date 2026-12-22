// Open synthesis (packages/silinx-fpga/src/synth-open.js): Silinx's front end + Yosys compiled to WebAssembly (YoWASP),
// here in Node (in the browser the same module runs in a Web Worker: test/ui/synth-open.test.js). Its script, its netlist and
// the mappings for depth here; the primitives' and the vectors' synthesis, shift registers, wide multiplexers, ABC9 and the
// efforts in test/synth-open-2.test.js (#9257: each file within a test file's 15 minutes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { synthesizeOpen, design, cell, FSM_PROBE, COUNTER, CHAIN } from './synth-open-lib.mjs';
import { yosysScript, yosysFiles, synthCommands, remapCommands, LUT6_MAP, LUT6_MAP_FILE, criticalDelay, keepDepth, keepSecond, keepChains, sliceCount, cellCounts, utilization, lineStream, YOSYS_FAMILY, QUIET, DEPTH_ABC, DEPTH_ABC2, DEPTH_ABC3, DEPTH_ABC2_LUT4, MFS, DEPTH_ABC_FILE, PREMAP_FILE, DEPTH_RULE, WIDE_RULE, LUT_LIB, LUT_LIB_FILE, abcInline, logicLevels, DEPTH_SOPB, pathEnds, criticalEnables, foldRemapCommands, speedRemapCommands, FOLD_CE_MAP, FOLD_CE_MAP_FILE, FOLD_CE_FILE, SPEED_ABC, SPEED_RULE, TOP_ONLY, memorySteps } from '../packages/silinx-fpga/src/synth-open.js';
import { compareNetlist } from './diff-synth.js';
import { dspSteps } from '../packages/silinx-fpga/src/synth-dsp.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { NET } from '../packages/silinx-fpga/src/synth-open-path.js';
// a connection's estimated delay (#6682): out of a flip-flop, out of logic of fo loads
const QN = NET.ff, LN = fo => NET.base + NET.perLog2 * Math.log2(fo);
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { netlistSim } from '../packages/silinx-fpga/test/fpga-sim.js';
import { toVerilog } from '../core/synth-verilog.js';

test('the Yosys script and the device families', () => {
  // 4-input-LUT families: synth_xilinx with its LUT mapping replaced (ABC onto LUT4s alone, #54; the
  // mapping on LUTs of up to 6 inputs at their cost in LUT4s tried after it, remapCommands; not LUTs of
  // up to 8 inputs split into LUT4s and MUXF5 … MUXF8)
  // (shift registers read at a variable tap: xilinx_srl -variable on the word-level $shiftx before the
  // fine step, #5; fixed ones: xilinx_srl on the bit-level flip-flops before map_ffs, mapped to SRL16E /
  // SRL16E_1 by Silinx's own map file; srl: false keeps them in flip-flops)
  assert.equal(yosysScript('top', 'spartan3e'),
    'read_verilog -lib silinx_srl_cells.v; read_verilog -sv top_syn.v; synth_xilinx -family xc3se -ise -flatten -top top -run :fine; '
    + 'memory_map; xilinx_srl -variable -minlen 3; techmap -map silinx_srl_map.v; synth_xilinx -family xc3se -ise -flatten -top top -run fine:map_ffs; '
    + 'xilinx_srl -fixed -minlen 3; techmap -map silinx_srl_map.v; synth_xilinx -family xc3se -ise -flatten -top top -run map_ffs:map_luts; opt_expr -mux_undef -noclkinv; '
    + 'abc -luts 1,1,1,1; clean; techmap -map +/xilinx/ff_map.v; techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; '
    + 'xilinx_dffopt -lut4; opt_lut_ins -tech xilinx; synth_xilinx -family xc3se -ise -flatten -top top -run finalize:; '
    + 'delete t:$scopeinfo; setattr -mod -unset blackbox =A:top; select =A:top; write_json -selected top.json; select -clear; write_verilog -noattr top_yosys.v; tee -q -o top_stat.txt stat');
  assert.equal(synthCommands('m', 'spartan3'), synthCommands('m', 'spartan3e').replaceAll('xc3se', 'xc3s'));
  assert.match(synthCommands('m', 'spartan3e', { srl: false }), /^synth_xilinx -family xc3se -ise -flatten -top m -run :map_luts; /);
  assert.doesNotMatch(yosysScript('m', 'spartan3e', { srl: false }), /xilinx_srl|silinx_srl/);
  // 6-input-LUT families: synth_xilinx as it is, the Spartan-6's memory step on its block-RAM rule without the 9K halves (#2130)
  assert.equal(synthCommands('m', 'virtex5'), 'synth_xilinx -family xc5v -ise -flatten -top m');
  assert.equal(synthCommands('m', 'spartan6'), `${dspSteps('synth_xilinx -family xc6s -ise -flatten -top m', 'xc6s', 'map_memory')}; `   // (the registers its DSPs cannot take, #9416: test/synth-dsp.test.js)
    + 'setattr -set clkbuf_driver 1 =BSCAN_SPARTAN6/w:DRCK; '   // (a BSCAN's DRCK a clock buffer's driver, the capture core's clock: #3766)
    + 'memory_libmap -lib +/xilinx/lutrams_xc5v.txt -lib silinx_brams_xc6s.txt -D IS_SPARTAN6 -logic-cost-rom 0.015625; '
    + 'techmap -map +/xilinx/lutrams_xc5v_map.v; techmap -map +/xilinx/brams_xc3sda_map.v; synth_xilinx -family xc6s -ise -flatten -top m -run map_ffram:');
  assert.match(yosysScript('m', 'spartan6'), /-family xc6s /);
  assert.ok(yosysFiles('m', '')['silinx_brams_xc6s.txt'].includes('option "MODE" "FULL"'));
  assert.throws(() => yosysScript('m', 'cyclone'), /no Yosys mapping for the device family 'cyclone'/);
  for (const f of ['spartan3', 'spartan3e', 'spartan3a', 'spartan3adsp', 'spartan6', 'virtex4', 'virtex5', 'virtex6', 'artix7', 'kintex7', 'zynq']) assert.ok(YOSYS_FAMILY[f], f);
});

// #86: synth_xilinx reads Yosys's whole Xilinx cell library (430 black boxes); the netlist's JSON has the top module
// alone (it had them all: 9 MB for blinky, about 0.9 s to write in every Yosys run), its netlist the same
test('the netlist\'s JSON has the top module alone, not the cell library\'s black boxes (#86), at both efforts', { timeout: 300000 }, async () => {
  for (const effort of ['normal', 'high']) {
    const r = await synthesizeOpen(design(COUNTER, 'counter'), { run: yosysNode, effort });
    const json = r.files['counter.json'];
    assert.deepEqual(Object.keys(JSON.parse(json).modules), ['counter'], effort);
    assert.ok(json.length < 100000, `${effort}: ${json.length} bytes`);
    assert.deepEqual(r.warnings, [], effort);
    // its readers take the top module: the netlist, its cells (4 flip-flops, the counter's LUTs and carry chain)
    const nl = readYosysJson(json);
    assert.equal(nl.cells.filter(c => /^FD/.test(c.type)).length, 4, effort);
    assert.equal(r.util.flipFlops, 4, effort);
    // the Verilog netlist and the statistics: the top module alone, as before
    assert.equal((r.files['counter_yosys.v'].match(/^module /gm) || []).length, 1, effort);
    assert.match(r.files['counter_stat.txt'], /=== counter ===/, effort);
  }
});

test('cell counts and utilization of a netlist', () => {
  const json = { modules: { top: { attributes: { top: 1 }, cells: { a: { type: 'LUT4' }, b: { type: 'LUT2' }, c: { type: 'FDCE' }, d: { type: 'MUXF5' }, e: { type: 'IBUF' }, f: { type: 'OBUF' }, g: { type: 'BUFG' }, h: { type: 'XORCY' }, i: { type: 'RAMB16_S9' }, j: { type: 'LDCE' } } } } };
  const c = cellCounts(JSON.stringify(json), 'top');
  assert.deepEqual(c, { LUT4: 1, LUT2: 1, FDCE: 1, MUXF5: 1, IBUF: 1, OBUF: 1, BUFG: 1, XORCY: 1, RAMB16_S9: 1, LDCE: 1 });
  const u = utilization(c);
  assert.deepEqual([u.luts, u.flipFlops, u.latches, u.muxes, u.carry, u.blockRam, u.clockBuffers, u.ios, u.cells], [2, 1, 1, 1, 1, 1, 1, 2, 10]);
});

test('Yosys output split into lines, across chunks', () => {
  const lines = [];
  const feed = lineStream(l => lines.push(l));
  const enc = s => new TextEncoder().encode(s);
  feed(enc('Warning: a\nWar')); feed(null); feed(enc('ning: b\r\nend')); feed.end();
  assert.deepEqual(lines, ['Warning: a', 'Warning: b', 'end']);
});

test('Yosys 0.70\'s coloured log: the lines without the ANSI escapes, also split across chunks', () => {
  const lines = [];
  const feed = lineStream(l => lines.push(l));
  const enc = s => new TextEncoder().encode(s);
  feed(enc('\x1b[0m\x1b[93mWarning: \x1b[0m\x1b[1m\x1b[34mLatch inferred\n\x1b[1m\x1b[36m1. \x1b[0m\x1b'));
  feed(enc('[1m\x1b[37mExecuting\n\x1b[0m\nERROR: \x1b[91mno')); feed.end();
  assert.deepEqual(lines, ['Warning: Latch inferred', '1. Executing', '', 'ERROR: no']);
});

test('a counter synthesized by Yosys (WebAssembly) counts like the design', { timeout: 120000 }, async () => {
  const lines = [];
  const r = await synthesizeOpen(design(COUNTER, 'counter'), { family: 'spartan3e', run: yosysNode, onLine: l => lines.push(l) });
  assert.equal(r.top, 'counter');
  assert.deepEqual(Object.keys(r.files), ['counter_syn.v', 'counter.json', 'counter_yosys.v', 'counter_stat.txt']);
  assert.match(r.files['counter_yosys.v'], /module counter/);
  assert.match(r.files['counter_stat.txt'], /cells/);
  assert.equal(r.util.flipFlops, 4);
  assert.equal(r.util.clockBuffers, 1);
  assert.equal(r.util.ios, 3 + 4);   // rst, en, q (the clock goes through its BUFG)
  // the netlist, simulated cell by cell: reset, then count only when enabled
  const sim = netlistSim(readYosysJson(r.files['counter.json']));
  const q = () => { const o = sim.out(); return [0, 1, 2, 3].reduce((n, i) => n | (o[`q<${i}>`] << i), 0); };
  const cycle = (v) => { sim.step({ ...v, clk: 0 }); sim.step({ ...v, clk: 1 }); };
  cycle({ rst: 1, en: 0 });
  assert.equal(q(), 0);
  for (let k = 1; k <= 18; k++) { cycle({ rst: 0, en: 1 }); assert.equal(q(), k % 16, `count ${k}`); }
  cycle({ rst: 0, en: 0 }); cycle({ rst: 0, en: 0 });
  assert.equal(q(), 2);
});

test('Spartan-3E: Yosys\'s "Shift register inference not yet supported" (printed on every run) is not a warning of the design', { timeout: 120000 }, async () => {
  // Yosys does print it
  const raw = [];
  await yosysNode(['-q', '-p', yosysScript('counter', 'spartan3e')], yosysFiles('counter', (await import('../core/synth-verilog.js')).toVerilog(design(COUNTER, 'counter')).text), l => raw.push(l));
  assert.ok(raw.some(l => /Shift register inference not yet supported for family xc3se/.test(l)), raw.join('\n'));
  // the open synthesis leaves it out of its log, its onLine and its warnings
  const lines = [];
  const r = await synthesizeOpen(design(COUNTER, 'counter'), { family: 'spartan3e', run: yosysNode, onLine: l => lines.push(l) });
  for (const l of [...lines, ...r.log, ...r.warnings]) assert.doesNotMatch(String(l), /Shift register inference/);
  assert.deepEqual(r.warnings, []);
  // other Yosys warnings still count
  const run = async (args, files, onLine) => { onLine('Warning: Shift register inference not yet supported for family xc3se.'); onLine('Warning: wire q is used but has no driver.'); return yosysNode(args, files); };
  const r2 = await synthesizeOpen(design(COUNTER, 'counter'), { family: 'spartan3e', run });
  assert.deepEqual(r2.warnings, ['Warning: wire q is used but has no driver.']);
});

test('a design Yosys cannot map is reported with its messages', { timeout: 120000 }, async () => {
  // a run() that fails like Yosys does on an error
  const run = async (args, files, onLine) => { onLine('ERROR: Module `foo\' referenced in module `top\' is not part of the design.'); throw Object.assign(new Error('Yosys failed (exit code 1)'), { code: 1 }); };
  const lines = [];
  await assert.rejects(synthesizeOpen(design(COUNTER, 'counter'), { run, onLine: l => lines.push(l) }), /Yosys failed \(exit code 1\)/);
  assert.match(lines[0], /^ERROR: Module/);
  // and the real one, on a script error
  await assert.rejects(yosysNode(['-q', '-p', 'read_verilog nofile.v'], {}), /Yosys failed \(exit code 1\)/);
});

test('instantiated FD / FDCE / LD primitives and initialized variables: synthesized by Yosys, they behave as in VHDL', { timeout: 120000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; library unisim; use unisim.vcomponents.all;
entity t is port (clk, d, ce, clr, g : in std_logic; a : in unsigned(3 downto 0); q, q2, q3, t1 : out std_logic; s : out unsigned(3 downto 0)); end t;
architecture rtl of t is
  procedure addk(x : in unsigned(3 downto 0); signal y : out unsigned(3 downto 0)) is
    variable k : unsigned(3 downto 0) := "0011";
  begin k := k + x; y <= k; end procedure;
begin
  u1: FD port map (C => clk, D => d, Q => q);
  u2: FDCE port map (C => clk, CE => ce, CLR => clr, D => d, Q => q2);
  u3: LD port map (G => g, D => d, Q => q3);
  process (clk) variable v : std_logic := '1'; begin if rising_edge(clk) then v := not v; t1 <= v; end if; end process;
  process (clk) begin if rising_edge(clk) then addk(a, s); end if; end process;
end rtl;
`;
  const srcs = [{ path: 't.vhd', lang: 'vhdl', text }];
  const r = await synthesizeOpen(elaborate(compile([...primitiveSources(srcs), ...srcs]), 't'), { run: yosysNode });
  assert.equal(r.cells.FDCE, 1);
  assert.equal(r.cells.LDCE, 1);
  const sim = netlistSim(readYosysJson(r.files['t.json']));
  const cycle = (v) => { sim.step({ ...v, clk: 0 }); sim.step({ ...v, clk: 1 }); return sim.out(); };
  const sOf = (o) => [0, 1, 2, 3].reduce((n, i) => n | (o[`s<${i}>`] << i), 0);
  const ins = (d, a) => ({ d, ce: 1, clr: 0, g: 0, ...Object.fromEntries([0, 1, 2, 3].map((i) => [`a<${i}>`, (a >> i) & 1])) });
  const t1 = [];
  for (const [d, a] of [[1, 5], [0, 7], [1, 1], [1, 12]]) {
    const o = cycle(ins(d, a));
    assert.equal(o.q, d, 'FD');
    assert.equal(o.q2, d, 'FDCE');
    assert.equal(sOf(o), (a + 3) & 15, 'the procedure\'s k starts at 3 on every call');
    t1.push(o.t1);
  }
  assert.deepEqual(t1, [0, 1, 0, 1], 'v starts at 1');
  // the latch follows D while G is high, holds while it is low
  sim.step({ ...ins(1, 0), clk: 0, g: 1 }); assert.equal(sim.out().q3, 1);
  sim.step({ ...ins(0, 0), clk: 0, g: 0 }); assert.equal(sim.out().q3, 1);
  sim.step({ ...ins(0, 0), clk: 0, g: 1 }); assert.equal(sim.out().q3, 0);
});

test('Yosys messages that say nothing about the design: its block-RAM mapping\'s port resizing (the Spartan-3E\'s and the Spartan-6\'s)', () => {
  const quiet = l => QUIET.some(re => re.test(l));
  assert.ok(quiet('Warning: Resizing cell port top.ram_wf.0.0.DI from 64 bits to 8 bits.'));
  assert.ok(quiet('Warning: Resizing cell port top.tdp.0.0.DOPB from 8 bits to 2 bits.'));
  assert.ok(quiet('Warning: Shift register inference not yet supported for family xc3se.'));
  // a resized port of the design's own cells still counts
  assert.ok(!quiet('Warning: Resizing cell port top.u_add.A from 16 bits to 8 bits.'));
  assert.ok(!quiet('Warning: Resizing cell port top.ram.0.0.ADDR from 14 bits to 10 bits.'));
  // the Spartan-6's (#2045): a RAMB8BWER's or RAMB16BWER's data ports, a RAMB8BWER's address of 14 bits to its 13
  for (const [p, a, b] of [['DIADI', 64, 16], ['DOBDO', 64, 32], ['DIPADIP', 8, 2], ['DOPBDOP', 8, 4], ['ADDRAWRADDR', 14, 13], ['ADDRBRDADDR', 14, 13]]) {
    assert.ok(quiet(`Warning: Resizing cell port stopwatch.laps_ram.0.0.${p} from ${a} bits to ${b} bits.`), p);
  }
  assert.ok(!quiet('Warning: Resizing cell port top.ram.0.0.ADDRAWRADDR from 15 bits to 13 bits.'));
  assert.ok(!quiet('Warning: Resizing cell port top.u.DIADI from 64 bits to 16 bits.'));
});

// Regression (#14): VHDL's to_integer(u) as a bit index was a 32-bit signed index for Yosys (32-bit
// index logic: nandland's SPI master 74 LUTs in VHDL against 46 in Verilog), and a constant signal
// as an asynchronous reset value was a signal: the same receiver in VHDL and in Verilog now gives the
// same cells
test('VHDL bit indexes by to_integer(unsigned) and constant reset-value signals: the same cells as the Verilog design (#14)', { timeout: 120000 }, async () => {
  const VHD = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity rx is generic (MODE : integer := 0); port (clk, rst_l, en, din : in std_logic; q : out std_logic_vector(7 downto 0); bit_o : out std_logic; sck : out std_logic); end;
architecture rtl of rx is
  signal cpol : std_logic;
  signal cnt : unsigned(2 downto 0);
  signal sh : std_logic_vector(7 downto 0);
  signal ck : std_logic;
begin
  cpol <= '1' when MODE = 2 or MODE = 3 else '0';
  process (clk, rst_l) begin
    if rst_l = '0' then cnt <= "111"; sh <= (others => '0'); ck <= cpol;
    elsif rising_edge(clk) then
      if en = '1' then sh(to_integer(cnt)) <= din; cnt <= cnt - 1; ck <= not ck; end if;
    end if;
  end process;
  q <= sh; bit_o <= sh(to_integer(cnt)); sck <= ck;
end;`;
  const VLG = `module rx(input clk, rst_l, en, din, output [7:0] q, output bit_o, output sck);
  reg [2:0] cnt; reg [7:0] sh; reg ck;
  always @(posedge clk or negedge rst_l)
    if (!rst_l) begin cnt <= 3'd7; sh <= 8'd0; ck <= 1'b0; end
    else if (en) begin sh[cnt] <= din; cnt <= cnt - 3'd1; ck <= ~ck; end
  assign q = sh; assign bit_o = sh[cnt]; assign sck = ck;
endmodule`;
  const cellsOf = async (text, p) => {
    const d = elaborate(compile([{ path: p, text }]), 'rx');
    // (without the ABC9 candidate, kept on both for its fewer slices, #377: its mappings of the two differ by 2 LUTs)
    const r = await synthesizeOpen(d, { run: yosysNode, abc9: false });
    return { cells: Object.fromEntries(Object.entries(r.cells).sort()), text: toVerilog(d).text };
  };
  const a = await cellsOf(VHD, 'rx.vhd'), b = await cellsOf(VLG, 'rx.v');
  assert.deepEqual(a.cells, b.cells);
  assert.match(a.text, /^ {8}sh\[cnt\] <= din;$/m, 'the 3-bit counter itself is the index');
  assert.match(a.text, /^ {6}ck <= 1'h0;$/m, 'the reset value is the constant');
});

// Regression (#514): an integer signal or variable of a range narrower than 32 bits was a 32-bit signed index,
// for which Yosys built a 32-bit carry chain to check a write's position (itc99-b12's critical path: 22 levels)
test('#514 VHDL bit indexes by integers of a range (natural range 3 downto 0, 2 to 5, -2 to 5; a signal, a variable): their own bits, the same cells as the Verilog design; the netlists simulate like the designs', { timeout: 300000 }, async () => {
  const VHD = `library ieee; use ieee.std_logic_1164.all;
entity idx is port (clk, rst : in std_logic; d : in natural range 3 downto 0; nl : out bit_vector(3 downto 0)); end idx;
architecture rtl of idx is
  signal i : natural range 3 downto 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      i <= d;
      if rst = '1' then nl <= (others => '0'); else nl(i) <= '1'; end if;
    end if;
  end process;
end rtl;
`;
  const VLG = `module idx(input clk, input rst, input [1:0] d, output reg [3:0] nl);
  reg [1:0] i = 2'd3;
  always @(posedge clk) begin i <= d; if (rst) nl <= 4'd0; else nl[i] <= 1'b1; end
endmodule
`;
  const syn = async (text, p, top) => {
    const d = elaborate(compile([{ path: p, text }]), top);
    return { d, r: await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort: 'normal' }), text: toVerilog(d).text };
  };
  const a = await syn(VHD, 'idx.vhd', 'idx'), b = await syn(VLG, 'idx.v', 'idx');
  assert.match(a.text, /^ {6}nl\[i\] <= 1'h1;$/m, 'the 2-bit signal itself is the index');
  // (were 23 LUTs and 65 carry cells: a decoder of 4 LUTs; Yosys's own negation of the index, 2 bits, on the carry)
  assert.deepEqual([a.r.util.luts, a.r.util.carry], [4, 5]);
  assert.deepEqual(Object.fromEntries(Object.entries(a.r.cells).sort()), Object.fromEntries(Object.entries(b.r.cells).sort()));
  assert.deepEqual(a.r.warnings, []);
  const c = compareNetlist(a.d, a.r, { name: 'int-index', seed: 'idx', sim: { cycles: 400, ranges: { d: [0, 3] } } });
  assert.equal(c.status, 'pass', c.report || c.reason);
  // a variable, an ascending vector, a vector from 2, one from -2 indexed by an integer that goes below 0: the
  // position in the bits of the integer and of the vector, with sized literals (a size cast: Yosys's negation at 33 bits)
  const IX = `library ieee; use ieee.std_logic_1164.all;
entity ix is port (clk, en, din : in std_logic; d : in natural range 0 to 7; e : in integer range -2 to 5;
  q : out std_logic_vector(7 downto 0); r : out std_logic_vector(0 to 7); o : out std_logic_vector(5 downto 2); s : out std_logic_vector(5 downto -2); b, c : out std_logic); end;
architecture rtl of ix is
  signal i : natural range 0 to 7;
  signal j : natural range 2 to 5;
  signal sh : std_logic_vector(7 downto 0);
  signal ra : std_logic_vector(0 to 7);
  signal so : std_logic_vector(5 downto 2);
  signal ss : std_logic_vector(5 downto -2);
begin
  process (clk)
    variable k : natural range 7 downto 0;
  begin
    if rising_edge(clk) then
      i <= d;
      j <= 2 + d / 2;
      k := 7 - d;
      if en = '1' then
        sh(i) <= din;
        ra(k) <= din;
        so(j) <= din;
        ss(e) <= din;
      end if;
      c <= ra(k);
    end if;
  end process;
  q <= sh; r <= ra; o <= so; s <= ss; b <= sh(i);
end;
`;
  const x = await syn(IX, 'ix.vhd', 'ix');
  assert.match(x.text, /^ {6}sh\[i\] <= din;$/m);
  assert.match(x.text, /^ {6}ra\[\(3'd7 - p\w+\)\] <= din;$/m);
  assert.match(x.text, /^ {6}so\[\(j - 3'd2\)\] <= din;$/m);
  assert.match(x.text, /^ {6}ss\[\(e \+ 4'd2\)\] <= din;$/m);
  assert.match(x.text, /c <= 1'\(ra >> \(3'd7 - p\w+\)\);/);
  assert.doesNotMatch(x.text, /\[\(?\$signed/, 'no index as a 32-bit signed number');
  // (were 127 LUTs and 265 carry cells; its 8:1 reads on MUXF5 / MUXF6, #511: 66 LUTs without them; 60 with Yosys 0.70, #5634)
  assert.deepEqual([x.r.util.luts, x.r.util.carry, x.r.depth.muxf?.kept], [64, 35, true]);
  assert.deepEqual(x.r.warnings, []);
  const cx = compareNetlist(x.d, x.r, { name: 'int-index-ix', seed: 'ix', sim: { cycles: 600, ranges: { d: [0, 7], e: [-2, 5] } } });
  assert.equal(cx.status, 'pass', cx.report || cx.reason);
});

// Regression (#523): an element written with its own value on one side (x[i] <= c ? v : x[i]) read the element, a
// multiplexer of the whole vector (iwls05-spi's 128:1, on its critical path), only to write the same bit back: now
// the conditional write if (c) x[i] <= v; not after another write to the vector in the process (x[i] keeps that
// value there), nor through a call
test('#523 an element written back with its own value (x[i] <= c ? v : x[i], VHDL\'s when / else and if / else): a conditional write without reading the vector, in Verilog and in VHDL; the netlists simulate like the designs', { timeout: 300000 }, async () => {
  const VLG = `module rb(input clk, c, v, clr, input [2:0] i, j, output reg [7:0] q, r, s, t);
  function [2:0] f(input [2:0] a); f = a ^ 3'd5; endfunction
  always @(posedge clk) begin
    q[i] <= c ? v : q[i];
    r[i + 3'd1] <= c ? r[i + 3'd1] : v;
    if (clr) s[j] <= 1'b0;
    s[i] <= c ? v : s[i];
    t[f(i)] <= c ? v : t[f(i)];
  end
endmodule`;
  const VHD = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity rb is port (clk, c, v, clr : in std_logic; i, j : in unsigned(2 downto 0); q, r, s, t : out std_logic_vector(7 downto 0)); end;
architecture rtl of rb is
  signal qq, rr, ss, tt : std_logic_vector(7 downto 0);
  function f(a : unsigned(2 downto 0)) return unsigned is begin return a xor "101"; end;
begin
  process (clk) begin
    if rising_edge(clk) then
      qq(to_integer(i)) <= v when c = '1' else qq(to_integer(i));
      if c = '1' then rr(to_integer(i + 1)) <= rr(to_integer(i + 1)); else rr(to_integer(i + 1)) <= v; end if;
      if clr = '1' then ss(to_integer(j)) <= '0'; end if;
      ss(to_integer(i)) <= v when c = '1' else ss(to_integer(i));
      tt(to_integer(f(i))) <= v when c = '1' else tt(to_integer(f(i)));
    end if;
  end process;
  q <= qq; r <= rr; s <= ss; t <= tt;
end;`;
  const syn = async (text, p) => {
    const d = elaborate(compile([{ path: p, text }]), 'rb');
    return { d, r: await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort: 'normal' }), text: toVerilog(d).text };
  };
  const a = await syn(VLG, 'rb.v'), b = await syn(VHD, 'rb.vhd');
  assert.match(a.text, /^ {4}if \(c\) begin\n {6}q\[i\] <= v;\n {4}end\n/m);
  assert.match(a.text, /^ {4}if \(!\(c\)\) begin\n {6}r\[3'\(i \+ 3'h1\)\] <= v;\n {4}end\n/m);
  assert.match(b.text, /^ {4}if \(\(c == 1'h1\)\) begin\n {6}qq\[i\] <= v;\n {4}end\n/m);
  assert.match(b.text, /^ {4}if \(\(c == 1'h1\)\) begin\n {4}end else begin\n {6}rr\[3'\(i \+ 3'h1\)\] <= v;\n {4}end\n/m, 'rr(i + 1) <= rr(i + 1): nothing');
  // after a write to s (s[j] <= 0 when clr, then s[i] keeps it), and an index through a function: as written
  assert.match(a.text, /^ {4}s\[i\] <= \(c \? 1'\(v\) : 1'\(1'\(s >> i\)\)\);$/m);
  assert.match(a.text, /^ {4}t\[fn_f\(i\)\] <= \(c \? 1'\(v\) : 1'\(1'\(t >> fn_f\(i\)\)\)\);$/m);
  assert.match(b.text, /^ {4}ss\[i\] <= \(\(c == 1'h1\) \? 1'\(v\) : 1'\(1'\(ss >> i\)\)\);$/m);
  assert.match(b.text, /^ {4}tt\[fn_f\(i\)\] <= /m);
  // (were 82 and 80 LUTs, 12 MUXF5 / MUXF6 each: the 8:1 reads of q and r; 71 LUTs with Yosys 0.70, #5634)
  for (const x of [a, b]) {
    assert.deepEqual([x.r.util.luts, x.r.util.muxes], [73, 6]);
    assert.deepEqual(x.r.warnings, []);
    assert.deepEqual(x.d.diags, []);
    const c = compareNetlist(x.d, x.r, { name: 'read-back', seed: 'rb', sim: { cycles: 600 } });
    assert.equal(c.status, 'pass', c.report || c.reason);
  }
});

// ------------------------------------------------------------------ logic depth (#52, 15.10.3)
const netlistOf = cells => ({ modules: { t: { attributes: { top: 1 }, cells } } });

test('logic depth: the scripts (the design before the LUT mapping written, mapped again by the depth-oriented ABC script)', () => {
  // (and the wide multiplexer trees counted on a copy of it, #511; the memories left to logic counted, #54)
  const S = 'synth_xilinx -family xc3se -ise -flatten -top top';
  assert.equal(yosysScript('top', 'spartan3e', { premap: PREMAP_FILE }), yosysScript('top', 'spartan3e').replace(`${S} -run :fine;`, `${memorySteps(S, { count: true })};`).replace('abc -luts', 'write_rtlil silinx_premap.il; '
    + 'design -save silinx_premap; muxcover -mux8 -mux16 -nodecode -nopartial; tee -q -o silinx_muxes.txt select -count t:$_MUX8_ t:$_MUX16_; design -load silinx_premap; abc -luts'));
  assert.equal(remapCommands('top', 'spartan3e'), 'read_rtlil silinx_premap.il; abc -luts 1,1,1,1,2,4 -script silinx_depth.abc; clean; techmap -map +/xilinx/ff_map.v; '
    + 'techmap -map silinx_lut6_map.v t:$lut r:WIDTH=6 %i; techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; xilinx_dffopt -lut4; opt_lut_ins -tech xilinx; synth_xilinx -family xc3se -ise -flatten -top top -run finalize:');
  // (the usual mapping, onto LUT4s alone, has no 6-input function to split: no LUT6_MAP, #54)
  assert.ok(!synthCommands('top', 'spartan3e').includes(LUT6_MAP_FILE));
  // onto LUT4s alone (#370): no 6-input function to split either
  assert.equal(remapCommands('top', 'spartan3e', { luts: '1,1,1,1' }), 'read_rtlil silinx_premap.il; abc -luts 1,1,1,1 -script silinx_depth.abc; clean; techmap -map +/xilinx/ff_map.v; '
    + 'techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; xilinx_dffopt -lut4; opt_lut_ins -tech xilinx; synth_xilinx -family xc3se -ise -flatten -top top -run finalize:');
  assert.match(DEPTH_ABC, /if -g; .*if; mfs2$/);
  // 6-input-LUT families: synth_xilinx as it is (the Spartan-6's memory step its own, #2130), nothing written
  assert.equal(synthCommands('m', 'spartan6', { premap: PREMAP_FILE }), synthCommands('m', 'spartan6'));
  assert.ok(!synthCommands('m', 'spartan6').includes(PREMAP_FILE));
});

test('logic depth: the estimated critical path of a netlist (flip-flop to flip-flop; none inside a slice; the outputs when no flip-flop)', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  // FF -> LUT -> LUT -> FF: clock-to-out, two connections and LUTs, the setup through the last LUT
  const two = { f1: cell('FDRE', { C: 2, D: 3, CE: '1', R: '0' }, { Q: 10 }), l1: cell('LUT2', { I0: 10, I1: 10 }, { O: 11 }), l2: cell('LUT1', { I0: 11 }, { O: 12 }), f2: cell('FDRE', { C: 2, D: 12, CE: '1', R: '0' }, { Q: 13 }) };
  close(criticalDelay(netlistOf(two), 't'), 0.59 + QN + 0.70 + LN(1) + 0.70 + 0.13);
  // a LUT into its carry stage (inside the slice), the carry out to another slice's flip-flop (leaving the chain, #5698:
  // test/synth-carry-delay.test.js)
  const cy = { f1: cell('FDRE', { C: 2, D: 3, CE: '1', R: '0' }, { Q: 10 }), l1: cell('LUT2', { I0: 10, I1: 10 }, { O: 11 }), m: cell('MUXCY', { S: 11, DI: '0', CI: '1' }, { O: 12 }), f2: cell('FDRE', { C: 2, D: 12, CE: '1', R: '0' }, { Q: 13 }) };
  close(criticalDelay(netlistOf(cy), 't'), 0.59 + QN + 0.70 + 0.40 + 0.44 + LN(1) + 0.13);
  // the clock enable is an end too
  const ce = { f1: cell('FDRE', { C: 2, D: 3, CE: '1', R: '0' }, { Q: 10 }), l1: cell('LUT1', { I0: 10 }, { O: 11 }), f2: cell('FDRE', { C: 2, D: 3, CE: 11, R: '0' }, { Q: 13 }) };
  close(criticalDelay(netlistOf(ce), 't'), 0.59 + QN + 0.70 + LN(1) + 0.55);
  // no flip-flop: from the inputs to the outputs
  const comb = { i: cell('IBUF', { I: 2 }, { O: 3 }), l: cell('LUT1', { I0: 3 }, { O: 4 }), o: cell('OBUF', { I: 4 }, { O: 5 }) };
  close(criticalDelay(netlistOf(comb), 't'), LN(1) + 0.70 + LN(1));
  // a combinational loop does not hang it
  const loop = { f1: cell('FDRE', { C: 2, D: 3, CE: '1', R: '0' }, { Q: 10 }), a: cell('LUT2', { I0: 10, I1: 12 }, { O: 11 }), b: cell('LUT1', { I0: 11 }, { O: 12 }), f2: cell('FDRE', { C: 2, D: 12, CE: '1', R: '0' }, { Q: 13 }) };
  assert.ok(criticalDelay(netlistOf(loop), 't') > 0);
});

test('#653 the ends of the estimated paths: each flip-flop pin with its arrival and setup; the clock enables that end the critical path', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  // FF -> LUT -> CE of f2 (critical), the same LUT into f3's D (inside the slice)
  const cells = { f1: cell('FDRE', { C: 2, D: 3, CE: '1', R: '0' }, { Q: 10 }), l1: cell('LUT1', { I0: 10 }, { O: 11 }),
    f2: cell('FDRE', { C: 2, D: 3, CE: 11, R: '0' }, { Q: 13 }), f3: cell('FDCE', { C: 2, D: 11, CE: '1', CLR: '0' }, { Q: 14 }) };
  const { worst, ends } = pathEnds(netlistOf(cells), 't');
  close(worst, 0.59 + QN + 0.70 + LN(2) + 0.55);
  const by = Object.fromEntries(ends.map(e => [`${e.cell}.${e.port}`, e]));
  assert.deepEqual(Object.keys(by).sort(), ['f2.CE', 'f3.D'], 'the pins driven by logic (not the constants, not the inputs)');
  close(by['f3.D'].ns, 0.59 + QN + 0.70 + 0.13);
  assert.equal(by['f2.CE'].type, 'FDRE');
  assert.equal(criticalDelay(netlistOf(cells), 't'), worst);
  assert.deepEqual(criticalEnables(netlistOf(cells), 't'), ['f2']);
  // f3's D 0.87 ns from the worst, within the margin: not an enable; none when the critical path ends on a D
  assert.deepEqual(criticalEnables(netlistOf(cells), 't', 1), ['f2']);
  delete cells.f2;
  assert.deepEqual(criticalEnables(netlistOf(cells), 't', 1), []);
});

test('#652 #653 the mappings for speed: their scripts, from the design before the LUT mapping', () => {
  const tail = 'clean; techmap -map +/xilinx/ff_map.v; techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; xilinx_dffopt -lut4; opt_lut_ins -tech xilinx; synth_xilinx -family xc3se -ise -flatten -top top -run finalize:';
  const speed = '+strash;&get,-n;&fraig,-x;&put;scorr;dc2;dretime;strash;dch,-f;if;speedup;if;mfs2;lutpack,-S,1';
  assert.equal(speedRemapCommands('top', 'spartan3e'), `read_rtlil silinx_premap.il; abc -luts 1,1,1,1 -script ${speed}; ${tail}`);
  // (the usual mapping's own script, Yosys's for -luts, with ABC's speedup after the first mapping)
  assert.match(SPEED_ABC, /dch -f; if; speedup; if; mfs2; lutpack -S 1$/);
  const fold = 'read_rtlil silinx_premap.il; select -set silinx_fold -read silinx_fold_ce.txt; techmap -max_iter 1 -map silinx_fold_ce.v @silinx_fold; select -clear; opt_expr -mux_undef -noclkinv; ';
  assert.equal(foldRemapCommands('top', 'spartan3e'), `${fold}abc -luts 1,1,1,1; ${tail}`);
  assert.equal(foldRemapCommands('top', 'spartan3e', { script: SPEED_ABC }), `${fold}abc -luts 1,1,1,1 -script ${speed}; ${tail}`);
  assert.deepEqual([FOLD_CE_MAP_FILE, FOLD_CE_FILE], ['silinx_fold_ce.v', 'silinx_fold_ce.txt']);
  // every flip-flop with a clock enable that synth_xilinx makes on the 4-input-LUT families, both clock edges
  for (const t of ['FDRE', 'FDSE', 'FDCE', 'FDPE']) for (const n of [t, `${t}_1`]) assert.match(FOLD_CE_MAP, new RegExp(`^module ${n} \\(`, 'm'), n);
  assert.deepEqual(SPEED_RULE, { maxLuts: 1500, margin: 0.05 });
});

// the fold of FOLD_CE_MAP on every flip-flop of a design (each kind: synchronous reset and set, asynchronous clear and
// preset, both edges): the netlist simulates as the design, its flip-flops' CE tied high
test('#653 FOLD_CE_MAP: every kind of flip-flop with its clock enable folded into D simulates as the design', { timeout: 300000 }, async () => {
  const FF = `library ieee; use ieee.std_logic_1164.all;
entity ffs is port (clk, rst, e1, e2 : in std_logic; d : in std_logic_vector(4 downto 0); q : out std_logic_vector(4 downto 0)); end ffs;
architecture rtl of ffs is
  signal r : std_logic_vector(4 downto 0) := "00000";
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then r(0) <= '0'; elsif e1 = '1' and e2 = '0' then r(0) <= d(0); end if;
      if rst = '1' then r(1) <= '1'; elsif e1 = '0' or e2 = '1' then r(1) <= d(1); end if;
    end if;
  end process;
  process (clk, rst) begin
    if rst = '1' then r(2) <= '0'; r(3) <= '1';
    elsif rising_edge(clk) then if e1 = '1' then r(2) <= d(2); r(3) <= d(3) xor d(2); end if; end if;
  end process;
  process (clk) begin
    if falling_edge(clk) then if e2 = '1' and e1 = '1' then r(4) <= d(4); end if; end if;
  end process;
  q <= r;
end rtl;
`;
  const des = design(FF, 'ffs');
  const { text, top } = toVerilog(des);
  const out = await yosysNode(['-q', '-p', yosysScript(top, 'spartan3e', { premap: PREMAP_FILE })], yosysFiles(top, text));
  const usual = JSON.parse(out[`${top}.json`]).modules[top].cells;
  const ffs = Object.entries(usual).filter(([, c]) => /^FD/.test(c.type) && c.connections.CE.some(b => typeof b === 'number'));
  assert.deepEqual(ffs.map(([, c]) => c.type).sort(), ['FDCE', 'FDPE', 'FDRE', 'FDRE_1', 'FDSE'], 'every kind, an enable each');
  const outF = await yosysNode(['-q', '-p', `${foldRemapCommands(top, 'spartan3e')}; delete t:$scopeinfo; ${TOP_ONLY}; write_json -selected ${top}.json`],
    { [PREMAP_FILE]: out[PREMAP_FILE], [FOLD_CE_MAP_FILE]: FOLD_CE_MAP, [FOLD_CE_FILE]: ffs.map(([n]) => `${top}/${n}\n`).join('') });
  const json = outF[`${top}.json`];
  const folded = JSON.parse(json).modules[top].cells;
  for (const [n, c] of ffs) {
    assert.equal(folded[n]?.type, c.type, n);
    assert.deepEqual(folded[n].connections.CE, ['1'], `${n}: its enable in D`);
  }
  const syn = { top, files: { [`${top}.json`]: json }, cells: cellCounts(json, top) };
  const cmp = compareNetlist(des, syn, { name: 'fold-ce', seed: 'fold', sim: { cycles: 400 } });
  assert.equal(cmp.status, 'pass', cmp.report || cmp.reason);
});

// Regression (#653): a flip-flop whose enable, a LUT of two LUTs, ended the critical path on its CE (Tceck 0.55 ns after
// it): the enable's last LUT and the hold are one LUT before D now, at both efforts; the netlist simulates as the design
test('#653 an enable on the critical path folded into the D logic: one LUT before D instead of the CE\'s setup, kept by DEPTH_RULE, at both efforts', { timeout: 300000 }, async () => {
  const CE = `library ieee; use ieee.std_logic_1164.all;
entity ce is port (clk, d : in std_logic; a, b : in std_logic_vector(3 downto 0); q : out std_logic); end ce;
architecture rtl of ce is
  signal ra, rb : std_logic_vector(3 downto 0) := (others => '0');
  signal rd, r : std_logic := '0';
begin
  process (clk) begin
    if rising_edge(clk) then
      ra <= a; rb <= b; rd <= d;
      if ra = "1011" and rb = "0110" then r <= rd; end if;
    end if;
  end process;
  q <= r;
end rtl;
`;
  const des = design(CE, 'ce');
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  for (const effort of ['normal', 'high']) {
    const r = await synthesizeOpen(des, { run: yosysNode, effort });
    const json = r.files['ce.json'];
    // (it was 0.59 + 2 LUTs and their connections + one more + the CE's 0.55)
    close(criticalDelay(json, 'ce'), 0.59 + QN + 0.70 + LN(1) + 0.70 + 0.13);
    assert.deepEqual(criticalEnables(json, 'ce'), [], effort);
    assert.deepEqual({ ...r.depth.fold, ns: +r.depth.fold.ns.toFixed(2) }, { flipFlops: 1, ns: 3.44, luts: 3, slices: 5, kept: true }, effort);
    assert.equal(r.depth.speed.kept, false, effort);
    assert.deepEqual([r.util.luts, r.util.flipFlops], [3, 10], effort);
    assert.deepEqual(r.warnings, [], effort);
    const cmp = compareNetlist(des, r, { name: `fold-${effort}`, seed: 'ce', sim: { cycles: 600 } });
    assert.equal(cmp.status, 'pass', cmp.report || cmp.reason);
  }
  // speed: false, the netlist as before
  const before = await synthesizeOpen(des, { run: yosysNode, effort: 'normal', speed: false });
  close(criticalDelay(before.files['ce.json'], 'ce'), 0.59 + QN + 0.70 + LN(1) + 0.70 + LN(1) + 0.55);
  assert.equal(before.depth.fold, undefined);
});

test('logic depth: the depth-oriented netlist is kept when 3 % faster and not larger in proportion (10 % more LUTs at least)', () => {
  assert.equal(DEPTH_RULE.gain, 0.03);
  assert.ok(keepDepth([68.7, 32.6], [1090, 1168]), 'EPFL max: twice as fast, 7 % more LUTs');
  assert.ok(keepDepth([10.89, 8.65], [33, 37]), '21 % faster, 12 % more LUTs');
  assert.ok(!keepDepth([10, 9.8], [100, 101]), 'not 3 % faster, larger');
  assert.ok(keepDepth([10, 9.8], [100, 100]), 'a little faster, as large');
  assert.ok(!keepDepth([10, 9], [100, 112]), '10 % faster, 12 % more LUTs');
  assert.ok(keepDepth([10, 9], [100, 110]));
  assert.ok(keepDepth([10, 10], [100, 99]), 'as fast and smaller');
  assert.ok(!keepDepth([10, 10], [100, 100]) && !keepDepth([10, 10.3], [100, 80]), 'the same, or slower');
  // (#54) 5 % smaller at least and at most 2 % slower (#6751): the pong example's 12 % fewer LUTs, 0.6 % slower
  assert.deepEqual([DEPTH_RULE.area, DEPTH_RULE.slack], [0.05, 0.02]);
  assert.ok(keepDepth([12.32, 12.39], [311, 275]), 'the pong example');
  assert.ok(keepDepth([10, 10.1], [100, 95]) && !keepDepth([10, 10.1], [100, 96]), '5 % fewer LUTs');
  assert.ok(!keepDepth([10, 10.21], [100, 50]), 'more than 2 % slower');
  // (#6751: #370's arbiter, its LUT4s 1.6 % slower than the third balancing by the estimate with 30 % fewer slices, kept)
  assert.ok(keepDepth([8.80, 8.94], [192, 160], DEPTH_RULE, [114, 80]), 'the arbiter\'s LUT4s');
  assert.ok(!keepDepth([8.80, 8.94], [192, 160], { ...DEPTH_RULE, slack: 0.01 }, [114, 80]), 'not within 1 %');
  assert.ok(!keepDepth([2.82, 2.82], [0, 0]), 'no LUTs either way: nothing smaller');
});

test('logic depth: the mapping balanced once more is kept when better than the depth-oriented one, or faster and kept against the usual mapping (#52)', () => {
  assert.match(DEPTH_ABC2, /if -g; .*if -g; .*if; mfs2; strash; dch -f; if; mfs2$/);
  assert.ok(keepSecond([68.66, 32.63, 24.78], [1090, 1168, 1598]), 'EPFL max: 24 % faster than the first for 37 % more LUTs; 64 % faster than the usual one for 47 % more');
  assert.ok(keepSecond([17.27, 15.63, 15.31], [174, 181, 163]), 'a little faster and smaller than the first');
  assert.ok(!keepSecond([20, 10, 9.9], [100, 110, 112]), 'not 3 % faster than the first, larger');
  assert.ok(!keepSecond([20, 10, 9], [100, 110, 300]), 'faster, but three times the usual LUTs for twice its speed');
  assert.ok(!keepSecond([20, 10, 10.5], [100, 110, 100]), 'slower than the first');
});

// #377: the slices too, when known (sliceCount: nextpnr's packing estimated, slice-estimate.js, #2529): a netlist with 5 % fewer slices is
// smaller even with more LUTs; fewer LUTs, more slices is not; a faster one is not larger in slices either
// Regression (#742): the netlist with the carry chains against the one without them, both ways. The EPFL adder in the
// corpus's I/O wrapper: its chains' netlist 17.81 ns estimated, 171 LUTs, 194 slices; without them the SOP-balanced
// one (#654) 9.92 ns, 675 LUTs, 338 slices, kept before (the chains had to beat it, it never had to beat them), routed
// 12.98 -> 11.84 ns, 9 % faster for 4 times the LUTs
test('#742 the carry chains\' netlist against the one without them, both ways: the EPFL adder keeps its chains; a chain netlist driven twice never kept (#746)', () => {
  const chains = { ns: 17.81, luts: 171, slices: 194 }, sopb = { ns: 9.92, luts: 675, slices: 338 };
  assert.equal(keepChains(sopb, chains), true);
  // (as before: the chains kept only when better than the netlist without them, here not)
  assert.equal(keepDepth([sopb.ns, chains.ns], [sopb.luts, chains.luts], DEPTH_RULE, [sopb.slices, chains.slices]), false);
  // without them kept when better than the chains by the rule: faster with no more LUTs, or as fast and 5 % smaller
  assert.equal(keepChains({ ns: 10, luts: 160, slices: 190 }, chains), false);
  assert.equal(keepChains({ ns: 17.9, luts: 150, slices: 180 }, chains), false);
  // neither better: the chains
  assert.equal(keepChains({ ns: 17.81, luts: 171, slices: 194 }, chains), true);
  // the EPFL multiplier's chains' run warned that nets are driven twice (#746): never kept, whatever its numbers
  const twice = 'Warning: multiple conflicting drivers for top.\\n13325:';
  assert.equal(keepChains(sopb, chains, { linesC: [twice], linesN: [] }), false);
  // (unless the run without them warns the same: the design's own, not the rewrite's)
  assert.equal(keepChains(sopb, chains, { linesC: [twice], linesN: [twice] }), true);
});

// Regression (#746): the EPFL multiplier's chains' netlist, once driven once, estimated 111.32 ns, 5322 LUTs, 2768
// slices; without them 52.20 ns, 8729 LUTs, 4365 slices (routed 128.6 -> 63.9 ns): 2.1 times faster for 1.6 times the
// LUTs and slices, refused by DEPTH_RULE alone (its gain, 53 %, below the LUTs' growth, 64 %)
test('#746 the netlist without the chains kept when larger by no more times than it is faster: the EPFL multiplier\'s; the adder\'s not', () => {
  const chains = { ns: 111.32, luts: 5322, slices: 2768 }, none = { ns: 52.2, luts: 8729, slices: 4365 };
  assert.equal(keepDepth([chains.ns, none.ns], [chains.luts, none.luts], DEPTH_RULE, [chains.slices, none.slices]), false);
  assert.equal(keepChains(none, chains), false);
  // (the LUTs or the slices more times larger than it is faster: the chains)
  const k = chains.ns / none.ns;
  assert.equal(keepChains({ ...none, luts: Math.ceil(chains.luts * k) + 1 }, chains), true);
  assert.equal(keepChains({ ...none, slices: Math.ceil(chains.slices * k) + 1 }, chains), true);
  assert.equal(keepChains({ ...none, luts: Math.floor(chains.luts * k), slices: Math.floor(chains.slices * k) }, chains), false);
  // (slices unknown: the LUTs alone)
  assert.equal(keepChains({ ...none, slices: null }, { ...chains, slices: null }), false);
  // (not faster by the rule's gain: the chains, the netlist without them larger)
  assert.equal(keepChains({ ns: chains.ns * (1 - DEPTH_RULE.gain / 2), luts: chains.luts + 1, slices: chains.slices + 1 }, chains), true);
  // the EPFL adder's (above): 1.8 times faster for 3.9 times the LUTs, the chains kept
  assert.equal(keepChains({ ns: 9.92, luts: 675, slices: 338 }, { ns: 17.81, luts: 171, slices: 194 }), true);
});

test('#6963 the mapping with the wider functions: its slices bought by its speed beyond the estimate\'s resolution only (WIDE_RULE)', () => {
  assert.equal(WIDE_RULE.credit, DEPTH_RULE.slack);
  assert.deepEqual({ ...WIDE_RULE, credit: undefined }, { ...DEPTH_RULE, credit: undefined }, 'DEPTH_RULE\'s bounds otherwise');
  // spi-fpga-slave's (the corpus's flow): 9.4 % faster by the estimate, 7.7 % more slices; kept by DEPTH_RULE, it left the
  // critical LUTs' resynthesis nothing to do (routed 16 slices, 5.35 ns, against the usual netlist's 14, 4.66)
  assert.equal(keepDepth([6.203, 5.617], [21, 21], DEPTH_RULE, [13, 14]), true);
  assert.equal(keepDepth([6.203, 5.617], [21, 21], WIDE_RULE, [13, 14]), false);
  // itc99-b15's (in the I/O wrapper): 8.8 % faster by the estimate, 8.1 % more slices, routed 21.50 ns against 19.75
  assert.equal(keepDepth([19.982, 18.23], [1918, 1940], DEPTH_RULE, [1245, 1346]), true);
  assert.equal(keepDepth([19.982, 18.23], [1918, 1940], WIDE_RULE, [1245, 1346]), false);
  // 10 % faster: 8 % more slices at most (DEPTH_RULE: 10 %); 3 % faster (the gain): 1 % more at most (DEPTH_RULE: 3 %)
  assert.ok(keepDepth([10, 9], [100, 105], WIDE_RULE, [200, 215]) && !keepDepth([10, 9], [100, 105], WIDE_RULE, [200, 217]));
  assert.ok(keepDepth([10, 9], [100, 105], DEPTH_RULE, [200, 219]));
  assert.ok(keepDepth([10, 9.7], [100, 100], WIDE_RULE, [200, 202]) && !keepDepth([10, 9.7], [100, 100], WIDE_RULE, [200, 203]));
  assert.ok(keepDepth([10, 9.7], [100, 100], DEPTH_RULE, [200, 205]));
  // the rest as DEPTH_RULE's: smaller within the slack, no more slices and faster, the slices unknown
  assert.ok(keepDepth([10, 10.1], [100, 95], WIDE_RULE, [80, 80]) && !keepDepth([10, 10.21], [100, 50], WIDE_RULE, [80, 40]));
  assert.ok(keepDepth([8.07, 7.28], [130, 148], WIDE_RULE, [130, 125]));
  assert.ok(keepDepth([10, 9.6], [100, 108], WIDE_RULE) && !keepDepth([10, 9.8], [100, 101], WIDE_RULE));
});

test('#377 logic depth: the rule weighs the slices too, when known; sliceCount counts them as nextpnr packs them (#2529)', () => {
  assert.ok(keepDepth([10, 10.05], [100, 104], DEPTH_RULE, [80, 76]), '5 % fewer slices, more LUTs, as fast: smaller');
  assert.ok(!keepDepth([10, 10.05], [100, 104], DEPTH_RULE, [80, 77]), 'not 5 % fewer slices');
  assert.ok(!keepDepth([3.78, 3.78], [64, 81], DEPTH_RULE, [57, 52]), 'the adder fixture\'s ABC9 netlist: 9 % fewer slices, 27 % more LUTs');
  assert.ok(keepDepth([10, 10], [100, 110], DEPTH_RULE, [80, 76]) && !keepDepth([10, 10], [100, 111], DEPTH_RULE, [80, 76]), 'fewer slices, at most 10 % more LUTs');
  assert.ok(!keepDepth([10, 10.05], [100, 104]), 'without the slices: larger');
  assert.ok(!keepDepth([10, 10.05], [100, 90], DEPTH_RULE, [80, 81]), '10 % fewer LUTs, more slices: not smaller');
  assert.ok(keepDepth([10, 10.05], [100, 90], DEPTH_RULE, [80, 80]), '10 % fewer LUTs, as many slices');
  assert.ok(!keepDepth([10, 9], [100, 105], DEPTH_RULE, [80, 90]), '10 % faster, 12 % more slices');
  assert.ok(keepDepth([10, 9], [100, 105], DEPTH_RULE, [80, 88]), '10 % faster, 10 % more slices');
  assert.ok(!keepDepth([10, 10], [100, 100], DEPTH_RULE, [80, 80]) && keepDepth([10, 10], [100, 100], DEPTH_RULE, [80, 79]), 'the same; one slice fewer');
  assert.ok(!keepDepth([10, 10], [100, 99], DEPTH_RULE, [80, 81]), 'one LUT fewer, a slice more');
  assert.ok(!keepDepth([10, 10.21], [100, 50], DEPTH_RULE, [80, 40]), 'more than 2 % slower');
  // #54 (regression, #648): a faster netlist's slices no more in proportion than it is faster: femtorv32-quark's third
  // balancing with LUT6_MAP (3.7 % faster by the estimate, 8.8 % more slices than the second, slower once routed)
  assert.ok(!keepDepth([16.9, 16.28], [642, 680], DEPTH_RULE, [409, 445]), '3.7 % faster, 8.8 % more slices');
  assert.ok(!keepDepth([10, 9.6], [100, 105], DEPTH_RULE, [80, 84]) && keepDepth([10, 9.6], [100, 105], DEPTH_RULE, [80, 83]), '4 % faster: 4 % more slices at most');
  assert.ok(keepDepth([10, 9.6], [100, 108]), 'the slices unknown: the LUTs\' bound alone (10 %)');
  // #54: faster with no more slices, up to `luts` more LUTs again (verilog-uart's ABC9 netlist)
  assert.ok(keepDepth([8.07, 7.28], [130, 148], DEPTH_RULE, [130, 125]), '10 % faster, fewer slices, 14 % more LUTs');
  assert.ok(keepDepth([10, 9], [100, 120], DEPTH_RULE, [80, 80]) && !keepDepth([10, 9], [100, 121], DEPTH_RULE, [80, 80]), '10 % faster, as many slices: 20 % more LUTs at most');
  assert.ok(!keepDepth([10, 9], [100, 115], DEPTH_RULE, [80, 81]) && !keepDepth([10, 9], [100, 115]), 'more slices, or the slices unknown: 10 % more LUTs at most');
  // a slice count unknown (a netlist that does not pack): the LUTs alone
  assert.ok(keepDepth([10, 10.1], [100, 95], DEPTH_RULE, [null, 99]));
  assert.ok(keepSecond([20, 10, 9.9], [100, 110, 112], DEPTH_RULE, [80, 90, 85]), 'not 3 % faster than the first, but 5 % fewer slices');
  assert.ok(!keepSecond([20, 10, 9], [100, 110, 108], DEPTH_RULE, [80, 88, 130]), 'faster than the first, but 62 % more slices than the usual one for 55 % of speed');
  // sliceCount: two LUT4s into flip-flops of the same clock, in one slice; a netlist that cannot be read: null
  const ff = (d, q) => cell('FDRE', { C: 2, D: d, CE: '1', R: '0' }, { Q: q });
  const lut = (o, init) => ({ ...cell('LUT4', { I0: 3, I1: 4, I2: 5, I3: 6 }, { O: o }), parameters: { INIT: init } });
  const two = { a: lut(10, '1000000000000000'), b: lut(11, '0111111111111110'), f: ff(10, 12), g: ff(11, 13) };
  assert.equal(sliceCount(netlistOf(two), 't'), 1);
  assert.equal(sliceCount('{"modules":{}}', 't'), null);
});

// #370: a round-robin arbiter written as gates, as the EPFL arbiter (its grant i: request i and, from the position holding
// the priority round the ring, no request before it): each grant a ring-shaped priority chain, the chains of the
// outputs sharing nothing as written. Balanced (if -g) their trees overlap; mapped onto LUT4s alone (DEPTH_ABC2 on
// LUT4_ONLY) they take fewer LUTs and slices than with the wider functions (161 LUTs, 81 slices, 7.6 ns estimated,
// against the second balancing's 159, 99, 8.7)
const arbiter = n => {
  const grant = i => Array.from({ length: n }, (_, k) => {
    const j = (i - k + n) % n;
    return `(p[${j}]${Array.from({ length: k }, (_, m) => ` & ~r[${(j + m) % n}]`).join('')})`;
  }).join(' | ');
  return `module arb(input clk, input [${n - 1}:0] req, input [${n - 1}:0] pri, output reg [${n - 1}:0] g);
  reg [${n - 1}:0] r, p; wire [${n - 1}:0] gw;
  always @(posedge clk) begin r <= req; p <= pri; g <= gw; end
${Array.from({ length: n }, (_, i) => `  assign gw[${i}] = r[${i}] & (${grant(i)});`).join('\n')}
endmodule
`;
};
// (#6682's connections: the third balancing 8.80 ns, the LUT4s 8.94, 1.6 % slower, within DEPTH_RULE.slack since #6751 (1 %
// before: the third kept, 192 LUTs and 114 slices; through nextpnr, the Nexys2-500's part, best of the placements, 9.13 ns
// against the LUT4s' 8.91 in 80 slices))
test('#370 a round-robin arbiter written as gates: balanced once more onto LUT4s alone, a fourth candidate, the fewest slices; kept, within the slack of the third (#6751), equal to the RTL', { timeout: 300000 }, async () => {
  const d = elaborate(compile([{ path: 'arb.v', lang: 'verilog', text: arbiter(24) }]), 'arb');
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual([r.depth.kept, r.depth.lut4.kept, r.depth.second.kept, r.depth.delays.kept, r.depth.third.kept], [true, true, false, false, false], JSON.stringify(r.depth));
  assert.deepEqual([r.util.luts, sliceCount(r.files['arb.json'], 'arb')], [r.depth.lut4.luts, r.depth.lut4.slices]);
  // the LUT4s: fewer slices than each of the other three, faster than the second balancing; the third the fastest
  for (const k of ['second', 'delays', 'third']) assert.ok(r.depth.lut4.slices < r.depth[k].slices, `${k}: ${JSON.stringify(r.depth)}`);
  assert.ok(r.depth.lut4.ns < r.depth.second.ns, JSON.stringify(r.depth));
  assert.ok(r.depth.third.ns < r.depth.lut4.ns && r.depth.lut4.ns <= r.depth.third.ns * (1 + DEPTH_RULE.slack), JSON.stringify(r.depth));
  assert.deepEqual(r.warnings, []);
  const c = compareNetlist(d, r, { name: 'lut4-arbiter', seed: 'arb', sim: { cycles: 400 } });
  assert.equal(c.status, 'pass', c.report || JSON.stringify(c));
});

// #370: the arbiter's chains share their range terms once balanced, but mfs2's windows (ABC's don't-cares) are of
// 300 nodes at most: the requests' and the priorities' terms reach more. The fourth candidate (onto LUT4s alone)
// takes windows of MFS's 5000 nodes (the EPFL arbiter in the corpus's I/O wrapper 2019 -> 1537 LUTs, 1010 -> 769
// slices, as deep); the other candidates and the GIA's SOP balancing keep mfs2's own windows
// (Yosys 0.70, #5634: 320 LUTs and 160 slices instead of 354 and 177, 8.77 ns, 7 levels)
test('#370 the fourth candidate with mfs2\'s windows of 5000 nodes: a 32-request arbiter in 341 LUTs instead of 347, as deep and as fast by the estimate, equal to the RTL', { timeout: 300000 }, async () => {
  assert.equal(MFS, 'mfs2 -M 5000');
  assert.ok(DEPTH_ABC2_LUT4.startsWith(DEPTH_ABC2.replaceAll('mfs2', 'mfs2 -M 5000')));
  for (const s of [DEPTH_ABC, DEPTH_ABC2, DEPTH_ABC3, DEPTH_SOPB]) assert.ok(!s.includes(' -M '), s);
  const d = elaborate(compile([{ path: 'arb.v', lang: 'verilog', text: arbiter(32) }]), 'arb');
  const { text, top } = toVerilog(d);
  const out = await yosysNode(['-q', '-p', yosysScript(top, 'spartan3e', { premap: PREMAP_FILE })], yosysFiles(top, text));
  const map = async script => {
    const o = await yosysNode(['-q', '-p', `${remapCommands(top, 'spartan3e', { luts: '1,1,1,1' })}; delete t:$scopeinfo; ${TOP_ONLY}; write_json -selected ${top}.json`],
      { [PREMAP_FILE]: String(out[PREMAP_FILE]), [DEPTH_ABC_FILE]: script });
    const j = o[`${top}.json`];
    return { top, files: { [`${top}.json`]: j }, luts: utilization(cellCounts(j, top)).luts, slices: sliceCount(j, top), ns: +criticalDelay(j, top).toFixed(2), levels: logicLevels(j, top) };
  };
  const a = await map(DEPTH_ABC2), b = await map(DEPTH_ABC2.replaceAll('mfs2', MFS));
  // (#6682's connections: 11.60 and 11.61 ns, where 9.92 both)
  assert.deepEqual([a.luts, a.slices, a.ns, a.levels], [347, 174, 11.6, 8]);
  assert.deepEqual([b.luts, b.slices, b.ns, b.levels], [341, 171, 11.61, 8]);
  const c = compareNetlist(d, b, { name: 'mfs-arbiter', seed: 'arb32', sim: { cycles: 400 } });
  assert.equal(c.status, 'pass', c.report || JSON.stringify(c));
});

// #370: each more round of the fourth candidate's area mapping (choices, mapping, mfs2 on wide windows) shares more of
// the arbiter's terms, as deep: four more rounds (the EPFL arbiter in the corpus's I/O wrapper 1537 -> 1410 LUTs at High)
// (Yosys 0.70, #5634: 248 LUTs and 124 slices instead of 320 and 160, as deep and as fast)
test('#370 the fourth candidate\'s area mapping made four more times: a 32-request arbiter in 274 LUTs instead of 341, no deeper nor slower by the estimate, equal to the RTL', { timeout: 300000 }, async () => {
  assert.equal(DEPTH_ABC2_LUT4, `${DEPTH_ABC2.replaceAll('mfs2', 'mfs2 -M 5000')}${'; strash; dch -f; if; mfs2 -M 5000'.repeat(4)}`);
  const d = elaborate(compile([{ path: 'arb.v', lang: 'verilog', text: arbiter(32) }]), 'arb');
  const { text, top } = toVerilog(d);
  const out = await yosysNode(['-q', '-p', yosysScript(top, 'spartan3e', { premap: PREMAP_FILE })], yosysFiles(top, text));
  const map = async script => {
    const o = await yosysNode(['-q', '-p', `${remapCommands(top, 'spartan3e', { luts: '1,1,1,1' })}; delete t:$scopeinfo; ${TOP_ONLY}; write_json -selected ${top}.json`],
      { [PREMAP_FILE]: String(out[PREMAP_FILE]), [DEPTH_ABC_FILE]: script });
    const j = o[`${top}.json`];
    return { top, files: { [`${top}.json`]: j }, luts: utilization(cellCounts(j, top)).luts, slices: sliceCount(j, top), ns: +criticalDelay(j, top).toFixed(2), levels: logicLevels(j, top) };
  };
  const a = await map(DEPTH_ABC2.replaceAll('mfs2', MFS)), b = await map(DEPTH_ABC2_LUT4);
  assert.deepEqual([a.luts, a.slices, a.ns, a.levels], [341, 171, 11.61, 8]);
  assert.deepEqual([b.luts, b.slices, b.ns, b.levels], [274, 137, 10.33, 7]);   // (8.77 ns before #6682)
  const c = compareNetlist(d, b, { name: 'rounds-arbiter', seed: 'arb32r', sim: { cycles: 400 } });
  assert.equal(c.status, 'pass', c.report || JSON.stringify(c));
});

// #78: the LUT delays, ABC's script inline (YoWASP's ABC crashes on read_lut from a script file)
test('logic depth with the LUT delays (#78): the library, the inline script, the remap; Yosys reads it and maps 5- and 6-input functions', { timeout: 120000 }, async () => {
  assert.equal(LUT_LIB, '1 1 1.21\n2 1 1.21\n3 1 1.21\n4 1 1.21\n5 2 1.60\n6 4 1.89\n');
  assert.equal(abcInline('strash; dch -f; if -g; mfs2'), '+read_lut,silinx_lut.lib;strash;dch,-f;if,-g;mfs2');
  assert.equal(remapCommands('top', 'spartan3e', { inline: 'strash; if' }).split('; ').slice(0, 2).join('; '),
    'read_rtlil silinx_premap.il; abc -luts 1,1,1,1,2,4 -script +read_lut,silinx_lut.lib;strash;if');
  // Yosys (YoWASP) runs it: wide functions where they are faster, as the delays say
  const v = 'module top(input [5:0] a, input [7:0] b, output y, output z); assign y = ^a; assign z = b[a[2:0]]; endmodule\n';
  const out = await yosysNode(['-q', '-p', `read_verilog t.v; synth -top top -run :fine; techmap; opt; abc -luts 1,1,1,1,2,4 -script ${abcInline('strash; if')}; write_json o.json`],
    { 't.v': v, [LUT_LIB_FILE]: LUT_LIB });
  const widths = Object.values(Object.values(JSON.parse(out['o.json']).modules)[0].cells).filter(c => c.type === '$lut').map(c => parseInt(c.parameters.WIDTH, 2)).sort();
  assert.ok(widths.length && widths.every(w => w <= 6), JSON.stringify(widths));
  assert.ok(widths.some(w => w > 4), JSON.stringify(widths));
});

// the maximum of four numbers (EPFL max's design, 16 bits), its comparisons written as chains of gates
const MAX4 = `module max4 #(parameter W = 16) (input clk, input [W-1:0] a, b, c, d, output reg [W-1:0] m);
  reg [W-1:0] ra, rb, rc, rd;
  function gt(input [W-1:0] x, input [W-1:0] y);
    integer i; reg g;
    begin g = 1'b0; for (i = 0; i < W; i = i + 1) g = (x[i] & ~y[i]) | (~(x[i] ^ y[i]) & g); gt = g; end
  endfunction
  wire [W-1:0] ab = gt(ra, rb) ? ra : rb, cd = gt(rc, rd) ? rc : rd;
  always @(posedge clk) begin ra <= a; rb <= b; rc <= c; rd <= d; m <= gt(ab, cd) ? ab : cd; end
endmodule
`;
// (Yosys 0.71, #5634: balanced once more with the LUT delays, 13.7 ns and 131 LUTs against 15.2 and 146; with 0.70, the one
// balanced once more without them was kept)
test('logic depth: the maximum of four numbers is balanced once more, that netlist kept (faster and smaller than the first depth-oriented one) and equal to the RTL (#52)', { timeout: 300000 }, async () => {
  const max4 = elaborate(compile([{ path: 'max4.v', lang: 'verilog', text: MAX4 }]), 'max4');
  const r = await synthesizeOpen(max4, { family: 'spartan3e', run: yosysNode });
  assert.equal(r.depth.kept, true, JSON.stringify(r.depth));
  assert.deepEqual([r.depth.second.kept, r.depth.delays.kept], [false, true], JSON.stringify(r.depth));
  assert.ok(r.depth.delays.ns < r.depth.ns[1] && r.depth.delays.luts < r.depth.luts[1], JSON.stringify(r.depth));
  // (or, better still, the speedup's mapping or the enables folded, #652, #653)
  const kept = [r.depth.fold, r.depth.speed].find(x => x?.kept) || r.depth.delays;
  assert.ok(kept.ns <= r.depth.delays.ns, JSON.stringify(r.depth));
  assert.equal(r.util.luts, kept.luts);
  assert.equal(criticalDelay(r.files['max4.json'], 'max4'), kept.ns);
  assert.deepEqual(r.warnings, []);
  const d = compareNetlist(max4, r, { name: 'depth-max4', sim: { cycles: 300 } });
  assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
});

// a priority encoder of 128 bits (EPFL priority's design): the index of the first bit set, a chain of 128 choices
const PRIO = `module prio(input clk, input [127:0] x, output reg [6:0] q);
  reg [127:0] r;
  integer i;
  reg [6:0] idx; reg found;
  always @* begin
    idx = 7'd0; found = 1'b0;
    for (i = 0; i < 128; i = i + 1) begin
      idx = (~found & r[i]) ? i : idx;
      found = found | r[i];
    end
  end
  always @(posedge clk) begin r <= x; q <= idx; end
endmodule
`;
// (Yosys 0.71, #5634: the third candidate as fast as the one balanced once more with the delays, 9.17 ns, with fewer LUTs; the
// mapping onto LUT4s alone faster, 8.85 ns, and kept. With 0.70 the third was kept, 17 % faster than the others. #6682's
// connections: the one balanced once more the fastest, 9.81 ns against the LUT4s' 10.42, and kept; at Normal through
// nextpnr (the Nexys2-500's part, best of the placements) 10.06 ns and 142 slices against the LUT4s' 10.25 and 106)
test('#52 logic depth: balanced twice more (DEPTH_ABC3, with the LUT delays), a third candidate; a priority encoder: the one balanced once more kept at both efforts (#6682), equal to the RTL', { timeout: 300000 }, async () => {
  assert.equal(DEPTH_ABC3, 'strash; dc2; balance; dch -f; if -g; strash; dc2; dch -f; if -g; strash; dc2; dch -f; if -g; strash; dc2; dch -f; if -g; strash; dc2; dch -f; if; mfs2; strash; dch -f; if; mfs2');
  const prio = elaborate(compile([{ path: 'prio.v', lang: 'verilog', text: PRIO }]), 'prio');
  for (const effort of ['high', 'normal']) {
    const r = await synthesizeOpen(prio, { family: 'spartan3e', run: yosysNode, effort });
    const dp = JSON.stringify(r.depth);
    if (effort === 'normal') assert.equal(r.depth.auto, true, dp);
    assert.equal(r.depth.kept, true, dp);
    assert.deepEqual([r.depth.second.kept, r.depth.delays.kept, r.depth.third.kept, r.depth.lut4.kept], [true, false, false, false], dp);
    // the fastest of the four, the third with the fewest LUTs of the balanced ones
    for (const k of ['delays', 'third', 'lut4']) assert.ok(r.depth.second.ns < r.depth[k].ns, `${k}: ${dp}`);
    assert.ok(r.depth.third.luts <= Math.min(r.depth.second.luts, r.depth.delays.luts) && r.depth.third.slices <= Math.min(r.depth.second.slices, r.depth.delays.slices), dp);
    assert.equal(r.util.luts, r.depth.second.luts);
    assert.equal(criticalDelay(r.files['prio.json'], 'prio'), r.depth.second.ns);
    assert.deepEqual(r.warnings, []);
    const d = compareNetlist(prio, r, { name: `depth-prio-${effort}`, sim: { cycles: 400 } });
    assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
  }
});

test('a depth-oriented mapping that fails (Yosys crashed): the usual mapping\'s netlist kept, with a warning, not a failed synthesis (#401)', { timeout: 180000 }, async () => {
  const chain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text: CHAIN }]), 'chain');
  // the remaps (from the netlist before the LUT mapping) crash, as a second out-of-memory in the browser
  const crashed = Object.assign(new Error('Yosys failed: RangeError: out of memory'), { crash: true });
  const run = async (args, files, onLine) => { if (args.join(' ').includes('read_rtlil silinx_premap.il')) throw crashed; return yosysNode(args, files, onLine); };
  const r = await synthesizeOpen(chain, { family: 'spartan3e', run });
  assert.deepEqual(r.warnings, ['Warning: the depth-oriented mapping failed (Yosys failed: RangeError: out of memory): the usual mapping is kept']);
  assert.deepEqual([r.depth.tried, r.depth.kept, r.depth.failed], [false, false, 'Yosys failed: RangeError: out of memory']);
  // the usual mapping, as without the depth-oriented one
  const plain = await synthesizeOpen(chain, { family: 'spartan3e', run: yosysNode, depth: false });
  assert.equal(r.util.luts, plain.util.luts);
  assert.equal(criticalDelay(r.files['chain.json'], 'chain'), criticalDelay(plain.files['chain.json'], 'chain'));
  // at Normal, the critical path's remapping and the wider mapping (#54) crashing (#652): the usual netlist kept, said (a remap
  // that fails after the depth-oriented ones fail is not tried: no second warning above)
  const n = await synthesizeOpen(chain, { family: 'spartan3e', run, effort: 'normal' });
  assert.deepEqual(n.warnings, ['Warning: the critical path\'s remapping failed (Yosys failed: RangeError: out of memory): the netlist chosen before it is kept',
    'Warning: the mapping with the wider functions failed (Yosys failed: RangeError: out of memory): the netlist chosen before is kept']);
  assert.deepEqual([n.depth.speed, n.depth.fold, n.depth.speedFailed, n.depth.wide], [undefined, undefined, 'Yosys failed: RangeError: out of memory', { kept: false, failed: 'Yosys failed: RangeError: out of memory' }]);
  const plainN = await synthesizeOpen(chain, { family: 'spartan3e', run: yosysNode, effort: 'normal', speed: false });
  assert.equal(n.files['chain.json'], plainN.files['chain.json']);
  // the first mapping failing is still the synthesis failing
  const all = async () => { throw crashed; };
  await assert.rejects(synthesizeOpen(chain, { family: 'spartan3e', run: all }), /out of memory/);
});

test('logic depth: a comparator written as a chain of gates is mapped again for depth, that netlist kept and equal to the RTL; a counter keeps its usual mapping', { timeout: 180000 }, async () => {
  const chain = elaborate(compile([{ path: 'chain.v', lang: 'verilog', text: CHAIN }]), 'chain');
  const r = await synthesizeOpen(chain, { family: 'spartan3e', run: yosysNode });
  assert.equal(r.depth.tried, true);
  assert.equal(r.depth.kept, true, JSON.stringify(r.depth));
  assert.ok(r.depth.ns[1] < r.depth.ns[0] * 0.9, JSON.stringify(r.depth));
  // the netlist kept: the depth-oriented one, or one balanced once more (with or without the LUT delays)
  // (or, better still, the speedup's mapping or the enables folded, #652, #653)
  const kept = [r.depth.fold, r.depth.speed, r.depth.delays, r.depth.second].find(x => x?.kept) || { ns: r.depth.ns[1], luts: r.depth.luts[1] };
  assert.ok(kept.ns <= r.depth.ns[1], JSON.stringify(r.depth));
  assert.equal(r.util.luts, kept.luts);
  assert.deepEqual(r.warnings, []);
  assert.equal(criticalDelay(r.files['chain.json'], 'chain'), kept.ns);
  const d = compareNetlist(chain, r, { name: 'depth-chain', sim: { cycles: 300 } });
  assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
  // without it: the usual mapping, one Yosys run
  let runs = 0;
  const r0 = await synthesizeOpen(chain, { family: 'spartan3e', run: (...a) => { if (!FSM_PROBE.test(a[0].join(' '))) runs++; return yosysNode(...a); }, depth: false });
  assert.deepEqual([runs, r0.depth.tried, r0.util.luts], [1, false, r.depth.luts[0]]);
  assert.equal(criticalDelay(r0.files['chain.json'], 'chain'), r.depth.ns[0]);
  // the counter: tried, not kept (no faster)
  const c = await synthesizeOpen(design(COUNTER, 'counter'), { family: 'spartan3e', run: yosysNode });
  assert.deepEqual([c.depth.tried, c.depth.kept, c.depth.second, c.depth.delays], [true, false, undefined, undefined]);
  assert.deepEqual(c.warnings, []);
});

// Regression (#83): ports that differ only in case reach the netlist as ports of their own
