// Open synthesis (packages/silinx-fpga/src/synth-open.js), its multiplexers and its memories (#54): a 32-bit shifter and a
// rotator, a 6-input function's cofactors (LUT6_MAP), a barrel rotator written as gates, the memories as distributed RAM or left
// to logic, a register file read at three addresses; in a file of their own (#6991: test/synth-open.test.js the others, each
// file within a test file's 15 minutes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { yosysScript, yosysFiles, synthCommands, LUT6_MAP, LUT6_MAP_FILE, criticalDelay, sliceCount, cellCounts, PREMAP_FILE, memorySteps, logicMemories, MEMORIES_FILE, LUTRAM_COST, asText } from '../packages/silinx-fpga/src/synth-open.js';
import { compareNetlist } from './diff-synth.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { netlistSim } from '../packages/silinx-fpga/test/fpga-sim.js';
import { toVerilog } from '../core/synth-verilog.js';
import { synthesizeOpen, design, cell } from './synth-open-lib.mjs';

// Regression (#54): a shifter onto LUT4s alone, its 2:1 multiplexers in LUT3s (with the wider functions,
// as before: 213 LUTs and 120 MUXF5 / MUXF6), equal to the RTL; a rotator too. Since LUT6_MAP the wider
// mapping's 4:1 multiplexers are two LUT4s into a MUXF5 each: the shifter's then as fast with 2 LUTs fewer, kept
test('a 32-bit shifter and a rotator: onto LUT4s alone, or with the 4:1 multiplexers as two LUT4s and a MUXF5 (LUT6_MAP); not 6-input functions of four LUT4s (#54)', { timeout: 300000 }, async () => {
  const SHL = `module shl(input clk, input [31:0] d, input [4:0] s, output reg [31:0] q);
  reg [31:0] rd; reg [4:0] rs;
  always @(posedge clk) begin rd <= d; rs <= s; q <= rd << rs; end
endmodule
`;
  const shl = elaborate(compile([{ path: 'shl.v', lang: 'verilog', text: SHL }]), 'shl');
  const r = await synthesizeOpen(shl, { family: 'spartan3e', run: yosysNode });
  // (139 LUTs and 47 MUXF5 with Yosys 0.70, #5634)
  assert.deepEqual([r.util.luts, r.util.muxes, r.depth.wide.kept, r.depth.kept], [147, 50, true, false], JSON.stringify(r.depth));
  assert.equal(r.cells.MUXF6 || 0, 0);
  assert.ok(r.depth.wide.ns <= r.depth.ns[0], JSON.stringify(r.depth));
  assert.deepEqual(r.warnings, []);
  const d = compareNetlist(shl, r, { name: 'lut4-shl', sim: { cycles: 300 } });
  assert.equal(d.status, 'pass', d.report || JSON.stringify(d));
  const rot = elaborate(compile([{ path: 'rot.v', lang: 'verilog', text: SHL.replace('rd << rs', '(rd << rs) | (rd >> (32 - rs))').replace(/shl/g, 'rot') }]), 'rot');
  const r2 = await synthesizeOpen(rot, { family: 'spartan3e', run: yosysNode });
  // (raised by Yosys 0.70 (#368): 313 LUTs with 0.68, 319 with 0.70; 313 again with the speedup's mapping, #652: as fast,
  // 6 LUTs and 4 slices fewer; 314 with Yosys 0.71, #5634)
  assert.deepEqual([r2.util.luts, r2.util.muxes, r2.depth.wide.kept, r2.depth.speed.kept, r2.depth.speed.luts], [314, 0, false, true, 314], JSON.stringify(r2.depth));
  const d2 = compareNetlist(rot, r2, { name: 'lut4-rot', sim: { cycles: 300 } });
  assert.equal(d2.status, 'pass', d2.report || JSON.stringify(d2));
});

// #54: a 6-input function of the wider mapping split on the input whose cofactors are of 4 inputs at most (LUT6_MAP):
// two LUT4s into a MUXF5; one without such an input left to lut_map.v (four LUT4s, two MUXF5, a MUXF6); each netlist
// equal to its table on all 64 inputs
test('#54 LUT6_MAP: a 6-input function with a select of two 4-input cofactors is two LUT4s and a MUXF5, the others as lut_map.v splits them; every one its own table', { timeout: 120000 }, async () => {
  // a table of 64 bits from f(x), x the 6 inputs as a number
  const table = f => Array.from({ length: 64 }, (_, x) => f(x) & 1);
  const bit = (x, k) => (x >> k) & 1;
  const mux4 = (s1, s0, d) => x => bit(x, d[bit(x, s1) * 2 + bit(x, s0)]);
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  // a random function of 4 of the inputs (not v) for each value of input v
  const split = v => { const fs = [0, 1].map(() => { const ins = [0, 1, 2, 3, 4, 5].filter(k => k !== v).sort(() => rnd() - 0.5).slice(0, 4); const t = Array.from({ length: 16 }, () => (rnd() < 0.5 ? 1 : 0)); return x => t[ins.reduce((i, k, j) => i | (bit(x, k) << j), 0)]; }); return x => fs[bit(x, v)](x); };
  const cases = [
    ['4:1 multiplexer, selects 5 and 4', table(mux4(5, 4, [0, 1, 2, 3])), 2],
    ['4:1 multiplexer, selects 0 and 3', table(mux4(0, 3, [1, 2, 4, 5])), 2],
    ['split on input 0', table(split(0)), 2],
    ['split on input 2', table(split(2)), 2],
    ['split on input 5', table(split(5)), 2],
    ['a cofactor constant', table(x => bit(x, 1) & bit(x, 0) & bit(x, 2) & bit(x, 3) & bit(x, 4)), 2],
    ['parity of 6 (no such input)', table(x => [0, 1, 2, 3, 4, 5].reduce((p, k) => p ^ bit(x, k), 0)), 4],
    ['8 of the 16 values of 5 inputs by input 5 (no such input)', table(x => (bit(x, 5) ? [0, 1, 2, 3, 4].reduce((p, k) => p ^ bit(x, k), 0) : bit(x, 0) & bit(x, 1) | bit(x, 2) & bit(x, 3) & bit(x, 4))), 4],
  ];
  // (RTLIL: Yosys's Verilog reads \\$lut as a module of that name, not its $lut cell)
  const il = `module \\top\n  wire width 6 input 1 \\a\n  wire width ${cases.length} output 2 \\y\n${cases.map(([, t], i) => `  cell $lut \\l${i}\n    parameter \\WIDTH 6\n    parameter \\LUT 64'${[...t].reverse().join('')}\n    connect \\A \\a\n    connect \\Y \\y [${i}]\n  end\n`).join('')}end\n`;
  const out = await yosysNode(['-q', '-p', `read_rtlil t.il; hierarchy -top top; techmap -map ${LUT6_MAP_FILE}; techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; opt_clean; write_json o.json`],
    { 't.il': il, [LUT6_MAP_FILE]: LUT6_MAP });
  const nl = readYosysJson(out['o.json'], { top: 'top' });
  // the LUT4s of each output: those of its cone
  const driver = new Map(nl.cells.flatMap(c => Object.entries(c.pins).filter(([p]) => p === 'O').map(([, n]) => [n, c])));
  const cone = (n, seen = new Set()) => { const c = driver.get(n); if (!c || seen.has(c)) return seen; seen.add(c); for (const [p, m] of Object.entries(c.pins)) if (p !== 'O') cone(m, seen); return seen; };
  const yNets = nl.ports.find(p => p.name === 'y').bits;
  const sim = netlistSim(nl);
  cases.forEach(([what, t, luts], i) => {
    const cells = [...cone(yNets[i].net)].map(c => c.type).sort();
    assert.equal(cells.filter(c => /^LUT/.test(c)).length, luts, `${what}: ${cells}`);
    assert.deepEqual(cells.filter(c => /^MUXF/.test(c)), luts === 2 ? ['MUXF5'] : ['MUXF5', 'MUXF5', 'MUXF6'], what);
    for (let x = 0; x < 64; x++) {
      sim.step(Object.fromEntries([0, 1, 2, 3, 4, 5].map(k => [`a<${k}>`, bit(x, k)])));
      assert.equal(sim.out()[`y<${i}>`], t[x], `${what}: input ${x}`);
    }
  });
});

// Regression (#54): a barrel rotator written as gates (as the EPFL barrel shifter: decoded 4:1 multiplexers);
// the wider mapping's 4:1 multiplexers two LUT4s and a MUXF5 each (four LUT4s, two MUXF5 and a MUXF6 before),
// that mapping kept, equal to the RTL; at Normal (one mapping) onto LUT4s alone as before
const ROT_GATES = `module rotg(input clk, input [31:0] d, input [3:0] s, output reg [31:0] q);
  reg [31:0] rd; reg [3:0] rs;
  wire [31:0] m1, m2;
  genvar i;
  for (i = 0; i < 32; i = i + 1) begin : g
    assign m1[i] = (rd[i] & ~rs[1] & ~rs[0]) | (rd[(i + 1) % 32] & ~rs[1] & rs[0]) | (rd[(i + 2) % 32] & rs[1] & ~rs[0]) | (rd[(i + 3) % 32] & rs[1] & rs[0]);
    assign m2[i] = (m1[i] & ~rs[3] & ~rs[2]) | (m1[(i + 4) % 32] & ~rs[3] & rs[2]) | (m1[(i + 8) % 32] & rs[3] & ~rs[2]) | (m1[(i + 12) % 32] & rs[3] & rs[2]);
  end
  always @(posedge clk) begin rd <= d; rs <= s; q <= m2; end
endmodule
`;
test('#54 a barrel rotator written as gates: its 4:1 multiplexers two LUT4s and a MUXF5 each, the wider mapping kept at High (faster, as large), equal to the RTL; at Normal too', { timeout: 300000 }, async () => {
  const rot = elaborate(compile([{ path: 'rotg.v', lang: 'verilog', text: ROT_GATES }]), 'rotg');
  const r = await synthesizeOpen(rot, { family: 'spartan3e', run: yosysNode });
  // (two levels of 32 4:1 multiplexers: 128 LUTs and 64 MUXF5, 64 slices, the 36 input registers on their free sides: 64, as
  // nextpnr packs it since 1.5.1, #3389; 82 before, which did not put them in the multiplexers' slices, #2529; before LUT6_MAP
  // the wider mapping was 256 LUTs)
  assert.deepEqual([r.util.luts, r.util.muxes, r.cells.MUXF6 || 0, r.depth.wide.kept, r.depth.wide.slices], [128, 64, 0, true, 64], JSON.stringify(r.depth));
  assert.deepEqual(r.warnings, []);
  const c = compareNetlist(rot, r, { name: 'lut6-rotg', seed: 'rotg', sim: { cycles: 400 } });
  assert.equal(c.status, 'pass', c.report || JSON.stringify(c));
  // Normal (#54): the wider mapping tried too, kept, High's netlist; 30 % faster than the LUT4s alone by the estimate
  // (3.66 ns against 5.32)
  const n = await synthesizeOpen(rot, { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  assert.deepEqual([n.util.luts, n.util.muxes, n.depth.wide.kept, n.depth.tried], [128, 64, true, false], JSON.stringify(n.depth));
  assert.deepEqual(n.warnings, []);
  const top = 'rotg';
  assert.equal(n.files[`${top}.json`], r.files[`${top}.json`]);
  const lut4 = await synthesizeOpen(rot, { family: 'spartan3e', run: yosysNode, effort: 'normal', wide: false });
  assert.deepEqual([lut4.util.luts, lut4.util.muxes, lut4.depth.wide], [128, 0, undefined]);
  assert.ok(criticalDelay(n.files[`${top}.json`], top) < 0.75 * criticalDelay(lut4.files[`${top}.json`], top));
});

// #54: a register file of 8 x 8 bits written at one address and read at three (as the T80's), its first read
// address decoded from an instruction register; the word read incremented or decremented and written back
const REGFILE_V = `module rf(input clk, input [7:0] din, input load, output reg [7:0] q);
  reg [7:0] ir, acc;
  reg [2:0] rb, rc;
  reg [1:0] t;
  reg [7:0] r [0:7];
  wire [2:0] ra = (t == 2 && ir[7:6] == 2'b01) ? {ir[0], ir[2:1] ^ ir[5:4]} : (ir[3] & acc[0]) ? {1'b1, ir[5:4]} : (t == 3 ? ir[6:4] : rb);
  wire [7:0] a = r[ra], b = r[rb], c = r[rc];
  wire [7:0] id = ir[7] ? a - 8'd1 : a + 8'd1;
  always @(posedge clk) begin
    t <= t + 2'd1;
    if (load) ir <= din; else ir <= {ir[6:0], ir[7] ^ acc[3]};
    rb <= ir[2:0] ^ acc[2:0];
    rc <= {acc[7], ir[1:0]};
    if (t != 0 || load) r[ra] <= load ? din : id;
    acc <= (b & c) ^ id;
    q <= acc ^ c;
  end
endmodule
`;
const REGFILE_VHD = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity rf is port (clk, load : in std_logic; din : in std_logic_vector(7 downto 0); q : out std_logic_vector(7 downto 0)); end rf;
architecture rtl of rf is
  type regs_t is array (0 to 7) of std_logic_vector(7 downto 0);
  signal r : regs_t;
  signal ir, acc, a, b, c, id : std_logic_vector(7 downto 0);
  signal rb, rc, ra : std_logic_vector(2 downto 0);
  signal t : unsigned(1 downto 0);
begin
  ra <= ir(0) & (ir(2 downto 1) xor ir(5 downto 4)) when t = 2 and ir(7 downto 6) = "01" else
        '1' & ir(5 downto 4) when (ir(3) and acc(0)) = '1' else
        ir(6 downto 4) when t = 3 else rb;
  a <= r(to_integer(unsigned(ra))); b <= r(to_integer(unsigned(rb))); c <= r(to_integer(unsigned(rc)));
  id <= std_logic_vector(unsigned(a) - 1) when ir(7) = '1' else std_logic_vector(unsigned(a) + 1);
  process (clk) begin
    if rising_edge(clk) then
      t <= t + 1;
      if load = '1' then ir <= din; else ir <= ir(6 downto 0) & (ir(7) xor acc(3)); end if;
      rb <= ir(2 downto 0) xor acc(2 downto 0);
      rc <= acc(7) & ir(1 downto 0);
      if t /= 0 or load = '1' then
        if load = '1' then r(to_integer(unsigned(ra))) <= din; else r(to_integer(unsigned(ra))) <= id; end if;
      end if;
      acc <= (b and c) xor id;
      q <= acc xor c;
    end if;
  end process;
end rtl;
`;
// the same register file with a second write port: distributed RAM has one, the memory stays in logic
const REGFILE2_V = REGFILE_V.replace('if (t != 0 || load) r[ra] <= load ? din : id;', 'if (t != 0 || load) r[ra] <= load ? din : id;\n    if (t == 0) r[rc] <= acc;');

test('#54 the memories as distributed RAM: the scripts (the memories left to logic counted by the usual run; the memory step at LUTRAM_COST), the count read', () => {
  const S = 'synth_xilinx -family xc3se -ise -flatten -top top';
  assert.equal(memorySteps(S), `${S} -run :fine`);
  assert.equal(memorySteps(S, { count: true }), `${S} -run :map_ffram; tee -q -o silinx_memories.txt select -count t:$mem_v2 r:WR_PORTS>0 %i; ${S} -run map_ffram:fine`);
  assert.equal(memorySteps(S, { lutram: true }), `${S} -run :map_memory; memory_libmap -lib +/xilinx/lutrams_xcv.txt -lib +/xilinx/brams_xc2v.txt -logic-cost-ram 2; `
    + `techmap -map +/xilinx/lutrams_xcv_map.v; techmap -map +/xilinx/brams_xc2v_map.v; tee -q -o silinx_memories.txt select -count t:$mem_v2 r:WR_PORTS>0 %i; ${S} -run map_ffram:fine`);
  assert.equal(LUTRAM_COST, 2);
  assert.equal(MEMORIES_FILE, 'silinx_memories.txt');
  // the usual run (premap) counts them; lutram, the memory step priced; neither, as before
  assert.ok(synthCommands('top', 'spartan3e', { premap: PREMAP_FILE }).startsWith(`${memorySteps(S, { count: true })}; memory_map;`));
  assert.ok(synthCommands('top', 'spartan3e', { lutram: true }).startsWith(`${memorySteps(S, { lutram: true })}; memory_map;`));
  assert.ok(synthCommands('top', 'spartan3e').startsWith(`${S} -run :fine; memory_map;`));
  assert.ok(synthCommands('top', 'spartan3', { premap: PREMAP_FILE }).includes('-run :map_ffram; tee -q -o silinx_memories.txt'));
  // Virtex-4: its memory step reads other libraries (brams_xc4v), neither counted nor priced
  for (const o of [{ premap: PREMAP_FILE }, { lutram: true }]) assert.ok(synthCommands('top', 'virtex4', o).startsWith('synth_xilinx -family xc4v -ise -flatten -top top -run :fine; memory_map;'));
  assert.equal(logicMemories({ [MEMORIES_FILE]: '2 objects.\n' }), 2);
  assert.equal(logicMemories({ [MEMORIES_FILE]: new TextEncoder().encode('0 objects.\n') }), 0);
  assert.equal(logicMemories({}), null);
});

// a ROM (a case of constants: Yosys's proc_rom), no write port: not counted (its price is another, -logic-cost-rom)
const ROM_V = `module rf(input clk, input [3:0] a, output reg [7:0] q);
  always @(posedge clk) case (a)
    0: q <= 8'h3c; 1: q <= 8'ha5; 2: q <= 8'h0f; 3: q <= 8'h96; 4: q <= 8'h5a; 5: q <= 8'hc3; 6: q <= 8'h18; 7: q <= 8'h7e;
    8: q <= 8'he1; 9: q <= 8'h24; 10: q <= 8'hdb; 11: q <= 8'h42; 12: q <= 8'hbd; 13: q <= 8'h81; 14: q <= 8'h66; default: q <= 8'h99;
  endcase
endmodule
`;

test('#54 the memories left to logic: counted by the usual run, its netlist unchanged; at LUTRAM_COST a register file of three read ports is RAM16X1D, one of two write ports stays in logic', { timeout: 300000 }, async () => {
  const S = 'synth_xilinx -family xc3se -ise -flatten -top rf';
  const TWO_READS = 'module rf(input clk, we, input [2:0] a, b, input [7:0] d, output [7:0] qa, qb); reg [7:0] r [0:7]; always @(posedge clk) if (we) r[a] <= d; assign qa = r[a]; assign qb = r[b]; endmodule';
  const rams = o => cellCounts(o['rf.json'], 'rf').RAM16X1D || 0;
  for (const [name, text, logic, lutram] of [['three reads', REGFILE_V, 1, 16], ['two reads', TWO_READS, 0, 8], ['two writes', REGFILE2_V, 1, 0], ['none', 'module rf(input clk, input [7:0] d, output reg [7:0] q); always @(posedge clk) q <= q + d; endmodule', 0, 0], ['a ROM', ROM_V, 0, 0]]) {
    const { text: v, top } = toVerilog(elaborate(compile([{ path: 'rf.v', lang: 'verilog', text }]), 'rf'));
    assert.equal(top, 'rf');
    const counted = yosysScript('rf', 'spartan3e', { premap: PREMAP_FILE });
    const [a, b, c] = await Promise.all([counted, counted.replace(memorySteps(S, { count: true }), `${S} -run :fine`), yosysScript('rf', 'spartan3e', { lutram: true })]
      .map(sc => yosysNode(['-q', '-p', sc], yosysFiles('rf', v))));
    assert.equal(logicMemories(a), logic, name);
    // (the count changes nothing: the same netlist, byte for byte, and the same netlist before the LUT mapping)
    assert.ok(a['rf.json'] === b['rf.json'] && asText(a[PREMAP_FILE]) === asText(b[PREMAP_FILE]), name);
    assert.equal(logicMemories(b), null, name);
    // at LUTRAM_COST: the register file of three reads as two copies of 8 RAM16X1D (none left in logic); of two reads,
    // RAM16X1D at both prices; of two writes, in logic at both
    assert.deepEqual([rams(a), rams(c), logicMemories(c)], [lutram === 16 ? 0 : lutram, lutram, logic && !lutram ? 1 : 0], name);
  }
});

test('#54 a register file read at three addresses: its memory as distributed RAM at both efforts (half the slices, as fast within the rule\'s slack; lutram: false, flip-flops), equal to the RTL, in Verilog and VHDL; with two write ports, not taken', { timeout: 600000 }, async () => {
  for (const [lang, text] of [['verilog', REGFILE_V], ['vhdl', REGFILE_VHD]]) {
    const d = elaborate(compile([{ path: lang === 'vhdl' ? 'rf.vhd' : 'rf.v', lang, text }]), 'rf');
    for (const effort of ['high', 'normal']) {
      const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort });
      const ff = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort, lutram: false });
      const l = r.depth.lutram, what = `${lang} ${effort}: ${JSON.stringify(r.depth)}`;
      assert.deepEqual([l.memories, l.left, l.kept], [1, 0, true], what);
      // (at Normal, a design that gets none of High's mappings: the RAM's usual mapping, or the one balanced onto LUT4s alone)
      if (effort === 'normal') assert.ok(['usual', 'lut4'].includes(l.netlist), what);
      assert.deepEqual([r.util.distributedRam, r.util.flipFlops, r.util.luts, sliceCount(r.files['rf.json'], 'rf')], [16, 32, l.luts, l.slices], what);
      // lutram: false: the 64 bits in flip-flops, as before #54
      assert.equal(ff.depth.lutram, undefined, what);
      assert.deepEqual([ff.util.distributedRam, ff.util.flipFlops], [0, 96], what);
      const slicesFF = sliceCount(ff.files['rf.json'], 'rf');
      assert.ok(l.slices <= slicesFF * 0.6, `${what}: ${l.slices} slices against ${slicesFF}`);
      assert.ok(l.ns <= criticalDelay(ff.files['rf.json'], 'rf') * 1.01, what);
      assert.deepEqual([r.warnings, ff.warnings], [[], []], what);
      const c = compareNetlist(d, r, { name: `regfile-${lang}-${effort}`, seed: 'rf', sim: { cycles: 600 } });
      assert.equal(c.status, 'pass', c.report || JSON.stringify(c));
    }
  }
  // two write ports: counted, not taken by distributed RAM, no more mapping made, at both efforts
  const d2 = elaborate(compile([{ path: 'rf.v', lang: 'verilog', text: REGFILE2_V }]), 'rf');
  for (const effort of ['high', 'normal']) {
    const r2 = await synthesizeOpen(d2, { family: 'spartan3e', run: yosysNode, effort });
    assert.deepEqual(r2.depth.lutram, { memories: 1, left: 1, netlist: null, ns: null, luts: null, slices: null, kept: false }, effort);
    assert.deepEqual([r2.util.distributedRam, r2.warnings], [0, []], effort);
  }
});
