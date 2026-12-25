// A Spartan-6 DSP48A1's timing (#10488, packages/silinx-fpga/src/fpga/s6/dsp-arcs.js): its arcs by its registers and its
// operation and the least periods inside it, against ISE's figures (trce on designs routed by Silinx, 24 and 25 December 2026), and
// through the flow in Verilog and in VHDL: a filter's period takes in its multipliers.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { dspArcs6, dspModes, delayIn } from '../packages/silinx-fpga/src/fpga/s6/dsp-arcs.js';
import { analyzeTimingS6, arcsS6, speedModelS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { periodBoundsS6 } from '../packages/silinx-fpga/src/fpga/s6/timing-bounds.js';
import { DSP_ARCS, dspArcTable } from '../packages/silinx-fpga/research/s6/dsp-arcs6.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';

const op = bits => new Map([...bits].reverse().map((b, i) => [`OPMODE${i}`, +b]));
const MUL = op('00000001'), MULC = op('00001101'), PRE = op('00010001'), PREC = op('00011101'), C = op('00001100'), DAB = op('00001111');
const inst = (...regs) => ({ type: 'DSP48A1', cfg: ['A0REG', 'A1REG', 'B0REG', 'B1REG', 'CREG', 'DREG', 'MREG', 'PREG', 'OPMODEREG', 'CARRYINREG', 'CARRYOUTREG'].map(attr => ({ attr, value: regs.includes(attr) ? '1' : '0' })).concat({ attr: 'RSTTYPE', value: 'SYNC' }) });
const arcs = (regs, constants, { ins = ['A3', 'B1', 'C4', 'D0'], outs = ['P5'], grade = 3 } = {}) => dspArcs6(inst(...regs), ins, outs, constants, DSP_ARCS[grade]);
const setup = a => Object.fromEntries(a.setup.map(([p, d]) => [p, Math.max(d, ...a.setup.filter(x => x[0] === p).map(x => x[1]))]));
const comb = a => Object.fromEntries(a.comb.map(([i, o, d]) => [`${i}>${o}`, d]));
const worst = a => Math.max(0, ...a.limits.map(l => l[1]));

test('dspModes: the multiplier, both inputs of the post-adder, the pre-adder, by OPMODE; a bit from a signal is either', () => {
  assert.deepEqual([MUL, MULC, PRE, PREC, C, DAB, op('00000000'), op('00100001'), op('10001001')].map(m => [...dspModes(m)]),
    [['m'], ['mb'], ['mp'], ['mbp'], [''], ['b'], [''], ['m'], ['mb']]);
  assert.deepEqual([...dspModes(new Map([...PRE].filter(([p]) => p !== 'OPMODE4')))].sort(), ['m', 'mp']);
  assert.ok(dspModes(new Map()).has('mbp'));
  assert.equal(delayIn(2.5, new Set(['m'])), 2.5);
  // (an operation with no delay of its own: the slowest of those in it; of several operations, the slowest)
  assert.equal(delayIn({ '': 1, b: 2, p: 3 }, new Set(['bp'])), 3);
  assert.equal(delayIn({ '': 1, m: 4 }, new Set(['', 'm'])), 4);
});

test('dspArcs6: with no register, its inputs to P and to M by the operation (trce\'s Tdspdo)', () => {
  assert.deepEqual(comb(arcs([], MUL)), { 'A3>P5': 3.346, 'B1>P5': 3.748, 'C4>P5': 1.583, 'D0>P5': 1.824 });
  assert.deepEqual(comb(arcs([], PREC)), { 'A3>P5': 4.56, 'B1>P5': 6.268, 'C4>P5': 2.687, 'D0>P5': 6.304 });
  assert.deepEqual(comb(arcs([], PREC, { grade: 2 })), { 'A3>P5': 5.22, 'B1>P5': 7.335, 'C4>P5': 3.141, 'D0>P5': 7.376 });
  assert.deepEqual(comb(arcs([], MUL, { ins: ['A3', 'B1', 'D0'], outs: ['M7'] })), { 'A3>M7': 2.835, 'B1>M7': 3.364, 'D0>M7': 4.257 });
  // OPMODE from signals: each bit its own, and every other input the slowest operation's; a constant pin has no arc
  const v = arcs([], new Map([['C4', 0]]), { ins: ['A3', 'C4', 'OPMODE0', 'OPMODE6'] });
  assert.deepEqual(comb(v), { 'A3>P5': 4.56, 'OPMODE0>P5': 3.091, 'OPMODE6>P5': 6.424 });
  assert.deepEqual([v.setup, v.clkToOut, v.limits], [[], [], []]);
  // with the MREG, D's to P is still the slowest operation's when OPMODE is a signal (trce's), and none when it multiplies
  const d = m => comb(arcs(['MREG'], m, { ins: ['D0'] }));
  assert.deepEqual([d(new Map()), d(DAB), d(PREC)], [{ 'D0>P5': 6.304 }, { 'D0>P5': 2.929 }, {}]);
});

test('dspArcs6: an input before its own register, the MREG or the sum\'s; CE and reset; P after the clock by the last register', () => {
  const all = ['A1REG', 'B1REG', 'CREG', 'DREG', 'MREG', 'OPMODEREG', 'CARRYOUTREG', 'PREG'];
  assert.deepEqual(setup(arcs(all, MUL)), { A3: 0.149, B1: 0.277, C4: 0.105, D0: 0.083 });
  assert.deepEqual(setup(arcs(all, PRE)).B1, 2.232);   // (the pre-adder before B1REG)
  assert.deepEqual(setup(arcs(['A0REG', 'B0REG'], PRE, { ins: ['A3', 'B1'] })), { A3: 0.073, B1: 0.149 });
  assert.deepEqual(setup(arcs(['MREG'], MUL, { ins: ['A3', 'B1', 'D0'] })), { A3: 3.053, B1: 3.108, D0: 4.226 });
  assert.deepEqual(setup(arcs(['CARRYOUTREG', 'PREG'], PRE)), { A3: 4.316, B1: 5.863, C4: 2.3, D0: 5.894 });
  // into the PREG alone, by the operation: shorter than into the CARRYOUTREG
  assert.deepEqual(setup(arcs(['PREG'], MUL)), { A3: 3.074, B1: 3.37, C4: 0.73, D0: 0.89 });
  assert.deepEqual(setup(arcs(['PREG'], PRE, { grade: 2 })), { A3: 3.59, B1: 6.063, C4: 0.74, D0: 5.7 });
  assert.deepEqual(setup(arcs(['PREG'], new Map())), { A3: 4.316, B1: 5.863, C4: 2.2, D0: 5.894 });
  assert.deepEqual(setup(arcs(['MREG'], MUL, { ins: ['CEM', 'RSTM', 'CEP', 'CLK'] })), { CEM: 0.03, RSTM: 0.125 });
  const async = inst('MREG'); async.cfg.find(c => c.attr === 'RSTTYPE').value = 'ASYNC';
  assert.deepEqual(dspArcs6(async, ['RSTM'], [], MUL, DSP_ARCS[3]).setup, []);
  const p = (regs, m, grade) => arcs(regs, m, { ins: [], grade }).clkToOut;
  assert.deepEqual(p(all, MULC), [['P5', 1.2]]);
  assert.deepEqual(p(['MREG'], MULC), [['P5', 3.373]]);
  assert.deepEqual([p(['A1REG', 'B1REG'], MUL), p(['A1REG', 'B1REG'], MULC), p(['A1REG', 'B1REG'], MULC, 2)], [[['P5', 3.909]], [['P5', 5.013]], [['P5', 5.865]]]);
  assert.deepEqual(p(['A0REG', 'B0REG'], PREC), [['P5', 6.742]]);
  assert.deepEqual(p([], MUL), []);
  assert.deepEqual(arcs(['MREG'], MUL, { ins: [], outs: ['M7'] }).clkToOut, [['M7', 1.227]]);
  // MREG and PREG off, OPMODEREG on: the way through the multiplier too, which trce's report leaves out there (it has
  // OPMODEREG's 3.461) and has with A1REG and B1REG alone
  assert.deepEqual(p(['A1REG', 'B1REG', 'OPMODEREG', 'CARRYOUTREG'], MULC), [['P5', 5.013]]);
});

test('dspArcs6: the least period between two registers inside it (trce\'s component switching limits)', () => {
  const regs = ['A1REG', 'B1REG', 'CREG', 'DREG'], at = (r, m, grade) => worst(arcs(r, m, { grade }));
  assert.deepEqual([3, 2].map(g => at([...regs, 'MREG', 'CARRYOUTREG', 'PREG'], MUL, g)), [2.568, 3.003]);
  assert.deepEqual([3, 2].map(g => at([...regs, 'CARRYOUTREG', 'PREG'], MULC, g)), [4.184, 4.9]);
  assert.deepEqual([MUL, MULC, DAB].map(m => at(['A1REG', 'B1REG', 'PREG'], m)), [3.038, 4.143, 2.527]);
  assert.equal(at(['MREG', 'CARRYOUTREG', 'PREG'], MUL), 2.543);
  assert.equal(at(['CARRYOUTREG', 'PREG'], MUL), 1.423);
  assert.deepEqual([at([], MUL), at(['A1REG', 'B1REG'], MUL), at(['MREG'], MULC)], [0, 0, 0]);
  // by the register the path starts from: the first stage of A and B, the pre-adder's, OPMODE's when it is a signal
  const from = { A0REG: ['A0REG', 'B0REG'], DREG: ['DREG'] }, by = (r, end, m) => [3, 2].map(g => at([...from[r], ...end], m, g));
  assert.deepEqual([by('A0REG', ['MREG'], MUL), by('DREG', ['MREG'], MUL)], [[2.865, 3.318], [3.938, 4.613]]);
  assert.deepEqual([by('A0REG', ['PREG'], MULC), by('DREG', ['PREG'], PREC), by('DREG', ['PREG'], MUL)], [[4.112, 4.798], [5.894, 6.903], [1.415, 1.6]]);
  assert.deepEqual([by('A0REG', ['CARRYOUTREG', 'PREG'], MUL), by('DREG', ['CARRYOUTREG', 'PREG'], PRE)], [[4.167, 4.846], [5.935, 6.951]]);
  assert.deepEqual([['MREG'], ['PREG']].map(end => at(['OPMODEREG', ...end], new Map())), [4.135, 6.037]);
  assert.equal(at(['OPMODEREG', 'MREG'], MUL), 0);
  // (B1REG after the pre-adder: neither D's register nor OPMODE's reaches further)
  assert.equal(at(['A1REG', 'B1REG', 'DREG', 'OPMODEREG', 'MREG'], new Map()), 2.568);
});

test('the models have the measured delays, as fit-model6.mjs writes them', () => {
  for (const g of [3, 2]) assert.deepEqual(speedModelS6(`xc6slx16csg324-${g}`).arcs.dsp, DSP_ARCS[g]);
});

test('dspArcTable: a report\'s delays by type, operation and registers, OPMODE\'s by bit, the limits by the instance', () => {
  const xdl = { insts: [{ ...inst('A1REG', 'B1REG'), name: 'u', site: 'DSP48_X0Y1' }], nets: [0, 1, 2, 3, 4].map(i => ({ type: i ? 'gnd' : 'vcc', inpins: [{ inst: 'u', pin: `OPMODE${i}` }], outpins: [] })) };
  const twr = `    DSP48_X0Y1.P3        Tdspcko_P_B1REG       3.909   u
    SLICE_X8Y4.AX        net (fanout=1)        0.500   p<3>
    SLICE_X8Y4.CLK       Tdick                 0.114   r
    DSP48_X0Y1.OPMODE5   net (fanout=1)        0.700   s<5>
    DSP48_X0Y1.P3        Tdspdo_OPMODE_P       2.947   u
`;
  const t = dspArcTable(xdl, twr, 'Min period limit: 2.564ns (390.016MHz) (Tdspper_AREG_MREG)\n  Physical resource: u/CLK\n');
  assert.deepEqual(Object.entries(t).map(([k, v]) => [k, ...v]), [['Tdspcko_P_B1REG m A1+B1', 3.909], ['Tdspdo_OPMODE_P<5> m A1+B1', 2.947], ['Tdspper_AREG_MREG m A1+B1', 2.564]]);
});

const PART = 'xc6slx16csg324-3', UCF = 'NET "clk" LOC = "V10";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns;\n';
let engine = null;
async function routed(source, lang) {
  const store = {}, lines = [];
  const r = await runOpenFlow({ top: 'top', part: PART, device: 'xc6slx16', pkg: 'csg324', speed: '-3', family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr', steps: ['synth', 'translate', 'map', 'par', 'trce'] }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text: source }], simSources: () => [], ucf: UCF, ucfName: 'top.ucf',
    device: () => loadDeviceCache(PART), bitDb: () => loadBitDbS6(PART), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  assert.equal(r.ok, true, lines.join('\n'));
  assert.deepEqual(lines.filter(l => /^\s*WARNING/.test(l)), []);
  const design = parseXdl(store['open/routed.xdl']), device = await loadDeviceCache(PART);
  return { design, device, sta: analyzeTimingS6(design, device) };
}
const FIR = {
  verilog: `module top(input clk, input d, output reg q);
  reg signed [15:0] x0 = 0, x1 = 0, x2 = 0, x3 = 0; reg [15:0] s = 0; reg signed [35:0] y = 0;
  always @(posedge clk) begin s <= {s[14:0], d}; x0 <= s; x1 <= x0; x2 <= x1; x3 <= x2;
    y <= x0 * 16'sd1234 + x1 * 16'sd4321 + x2 * 16'sd3211 + x3 * 16'sd2113; q <= ^y; end
endmodule
`,
  vhdl: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, d : in std_logic; q : out std_logic); end;
architecture rtl of top is
  signal x0, x1, x2, x3 : signed(15 downto 0) := (others => '0'); signal s : std_logic_vector(15 downto 0) := (others => '0');
  signal y : signed(35 downto 0) := (others => '0');
begin
  process (clk) variable x : std_logic; begin if rising_edge(clk) then
    s <= s(14 downto 0) & d; x0 <= signed(s); x1 <= x0; x2 <= x1; x3 <= x2;
    y <= resize(x0 * to_signed(1234, 16), 36) + resize(x1 * to_signed(4321, 16), 36) + resize(x2 * to_signed(3211, 16), 36) + resize(x3 * to_signed(2113, 16), 36);
    x := '0'; for i in y'range loop x := x xor y(i); end loop; q <= x;
  end if; end process;
end;
`,
};
for (const [lang, source] of Object.entries(FIR)) {
  test(`#10488 a filter's period takes in its multipliers and its sums, one DSP48A1 after another, ${lang}`, async () => {
    const { design, device, sta } = await routed(source, lang), used = design.insts.filter(i => i.type === 'DSP48A1');
    assert.ok(used.length >= 4, `${used.length} DSP48A1s`);
    // (the Verilog one's period by trce: 15.857 ns; it was 2.363 ns here, no path through a DSP48A1 with a PREG or a CREG in it)
    assert.ok(sta.period > 10 && sta.period < 20, `${sta.period}`);
    assert.ok(sta.clocks[0].path.filter(s => used.some(i => i.name === s.inst)).length > 3);
    const [bound] = periodBoundsS6(design, device, sta);
    assert.ok(bound.logic <= bound.placement + 1e-6 && bound.placement <= sta.period + 1e-6 && bound.logic > 5, JSON.stringify(bound));
  });
}

test('#10488 a DSP48A1 whose own limit is the slowest: the period is that limit, and so are its bounds; nextpnr and the simulation have none', async () => {
  const pins = ['A', 'B', 'C', 'CARRYIN', 'D', 'M', 'OPMODE', 'P'].map(r => `.CE${r}(1'b1), .RST${r}(1'b0)`).join(', ');
  const { design, device, sta } = await routed(`module top(input clk, input d, output reg q);
  reg [35:0] s = {36{1'b1}}; wire [47:0] p;
  always @(posedge clk) begin s <= {s[34:0], d}; q <= p[47]; end
  DSP48A1 #(.MREG(0)) u (.CLK(clk), .A(s[35:18]), .B(s[17:0]), .C(48'd0), .D(18'd0), .OPMODE(8'b00000001), .P(p), ${pins});
endmodule
`, 'verilog');
  assert.equal(Math.round(sta.period * 1000), 4184);
  assert.deepEqual(sta.clocks[0].path.map(s => [s.inst, s.pin]), [['u', 'A1REG to CARRYOUTREG'], ['u', 'A1REG to CARRYOUTREG']]);
  const [bound] = periodBoundsS6(design, device, sta);
  assert.deepEqual([bound.placement, bound.logic].map(x => Math.round(x * 1000)), [4184, 4184]);
  const a = arcsS6(design)(design.insts.find(i => i.name === 'u'));
  assert.ok([...a.setup, ...a.clkToOut].every(([p]) => /^[A-Z]+\d*$/.test(p)));
});
