// The Spartan-6's clocks beyond a flip-flop's rising edge, through the Silinx toolchain's flow (#9905): a LUT RAM, a shift
// register and a block RAM on the falling edge by their sites' own inversion, no LUT, their half periods timed; a clock read
// as data; two clocks from two ports; a clock made by the logic, or on a pad that is no clock pin, refused with the reason.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { ARC_DEFAULTS as T, sliceArcs6 } from '../packages/silinx-fpga/src/fpga/s6/timing-arcs.js';
import { analyzeTimingS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { lowerClocksS6 } from '../packages/silinx-fpga/src/fpga/s6/clock-netlist.js';
import { lineMisses, lineOf } from '../packages/silinx-fpga/src/fpga/s6/clock-lines.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';

const PART = 'xc6slx16csg324-3', BRAM = /^RAMB(8|16)BWER$/;
const UCF = 'NET "clk" LOC = "V10";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 10 ns;\n';
let engine = null;
async function flow(source, { ucf = UCF, ...spec } = {}) {
  const store = {}, lines = [], lang = /^\s*module/.test(source) ? 'verilog' : 'vhdl';
  const r = await runOpenFlow({ top: 'top', part: PART, device: 'xc6slx16', pkg: 'csg324', speed: '-3', family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr',
    steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], ...spec }, {
    log: l => lines.push(l), sources: () => [{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', lang, text: source }], simSources: () => [], ucf, ucfName: 'top.ucf',
    device: () => loadDeviceCache(PART), bitDb: () => loadBitDbS6(PART), yosys: yosysNode, nextpnr: { spartan6: (engine ||= nextpnrS6Node()) },
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} });
  const design = store['open/routed.xdl'] && parseXdl(store['open/routed.xdl']);
  return { ...r, store, lines, design, warnings: lines.filter(l => /^\s*WARNING/.test(l)), luts: +/Number of Slice LUTs: (\d+)/.exec(lines.join('\n'))?.[1] };
}
const cfg = (i, attr) => i.cfg.find(c => c.attr === attr)?.value;
const memories = d => d.insts.filter(i => BRAM.test(i.type) || i.cfg.some(c => /6RAMMODE$/.test(c.attr) && c.value !== '#OFF'));

const verilog = (bits, width, body) => `module top(input clk, input we, input [${bits - 1}:0] a, input [${width - 1}:0] d, output reg [${width - 1}:0] q);
  reg [${width - 1}:0] m [0:${2 ** bits - 1}]; reg w; reg [${width - 1}:0] di, o; reg [${bits - 1}:0] ad;
  always @(posedge clk) begin w <= we; di <= d; ad <= a; end\n  ${body}\nendmodule\n`;
const vhdl = (bits, width, rise, fall) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, we : in std_logic; a : in std_logic_vector(${bits - 1} downto 0); d : in std_logic_vector(${width - 1} downto 0); q : out std_logic_vector(${width - 1} downto 0)); end;
architecture rtl of top is
  type mem is array (0 to ${2 ** bits - 1}) of std_logic_vector(${width - 1} downto 0);
  signal m : mem; signal w : std_logic; signal di, o : std_logic_vector(${width - 1} downto 0); signal ad : unsigned(${bits - 1} downto 0);
begin
  process (clk) begin if rising_edge(clk) then w <= we; di <= d; ad <= unsigned(a); ${rise} end if; end process;
  process (clk) begin if falling_edge(clk) then ${fall} end if; end process;
end;
`;
const WRITE = 'if w = \'1\' then m(to_integer(ad)) <= di; end if;';
const RAMS = {
  'LUT RAM in Verilog': verilog(4, 1, 'always @(posedge clk) q <= m[ad]; always @(negedge clk) if (w) m[ad] <= di;'),
  'LUT RAM in VHDL': vhdl(4, 1, 'q <= m(to_integer(ad));', WRITE),
  'block RAM in Verilog': verilog(10, 8, 'always @(posedge clk) q <= o; always @(negedge clk) begin if (w) m[ad] <= di; o <= m[ad]; end'),
  'block RAM in VHDL': vhdl(10, 8, 'q <= o;', `${WRITE} o <= m(to_integer(ad));`),
};
for (const [what, source] of Object.entries(RAMS)) {
  test(`#9905 a ${what} on the falling edge: its site inverts the clock, no LUT on it; its half period timed; no warning`, { timeout: 300000 }, async () => {
    const r = await flow(source), d = r.design;
    assert.equal(r.ok, true, r.lines.join('\n'));
    assert.deepEqual([r.luts, r.warnings], [0, []]);
    const rams = memories(d), block = /^block/.test(what);
    assert.ok(rams.length >= 1 && rams.every(i => BRAM.test(i.type) === block));
    const clocks = i => d.nets.flatMap(n => n.inpins.filter(p => p.inst === i.name && /^CLK/.test(p.pin) && !/^GLOBAL_LOGIC/.test(n.name)).map(p => p.pin));
    for (const i of rams) { assert.ok(clocks(i).length); for (const p of clocks(i)) assert.equal(cfg(i, `${p}INV`), `${p}_B`); }
    assert.ok(d.insts.filter(i => /^SLICE/.test(i.type) && !rams.includes(i)).every(i => cfg(i, 'CLKINV') !== 'CLK_B'));
    const t = analyzeTimingS6(d, loadDeviceCache(PART)), [c] = t.clocks;
    // (one clock; its longest path from one edge to the other, the period twice it)
    assert.deepEqual([t.clocks.length, t.cross.length, t.derived.length, c.half], [1, 0, 0, true]);
    assert.ok(rams.some(i => [c.path[0].inst, c.path.at(-1).inst].includes(i.name)), JSON.stringify(c.path));
    assert.deepEqual([r.report.timing.constraints.length, r.report.timing.met], [1, true]);
    assert.ok(r.store['top.bit'].length > 100000);
  });
}

test('#9905 shift registers of one clock\'s two edges: a slice each, whoever packs them', { timeout: 300000 }, async () => {
  const r = await flow('module top(input clk, input d, output q, output r);\n (* srl_style = "srl" *) reg [15:0] a, b;\n always @(posedge clk) a <= {a[14:0], d};\n always @(negedge clk) b <= {b[14:0], d};\n assign q = a[15]; assign r = b[15];\nendmodule\n');
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual([r.luts, r.warnings, memories(r.design).map(i => cfg(i, 'CLKINV')).sort()], [0, [], ['CLK', 'CLK_B']]);
});

test('#9905 a clock read as data, inverted on a pin: from the pad\'s buffer, for its global line reaches no LUT', { timeout: 300000 }, async () => {
  const r = await flow('module top(input clk, output o, output reg [3:0] q);\n assign o = ~clk;\n always @(posedge clk) q <= q + 1;\nendmodule\n');
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.warnings, []);
  const type = new Map(r.design.insts.map(i => [i.name, i.type])), pad = r.design.nets.find(n => /^IOB/.test(type.get(n.outpins[0].inst)) && n.inpins.length === 2);
  assert.deepEqual(pad.inpins.map(p => type.get(p.inst).replace(/^SLICE[XLM]$/, 'SLICE')).sort(), ['BUFG', 'SLICE']);
});

const TWO = {
  Verilog: 'module top(input clk, input clk2, output reg [3:0] q, output reg [3:0] r);\n always @(posedge clk) q <= q + 1;\n always @(posedge clk2) r <= r + 1;\nendmodule\n',
  VHDL: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, clk2 : in std_logic; q, r : out std_logic_vector(3 downto 0)); end;
architecture rtl of top is signal a, b : unsigned(3 downto 0) := "0000"; begin
  process (clk) begin if rising_edge(clk) then a <= a + 1; end if; end process;
  process (clk2) begin if rising_edge(clk2) then b <= b + 1; end if; end process;
  q <= std_logic_vector(a); r <= std_logic_vector(b);
end;
` };
for (const [lang, source] of Object.entries(TWO)) test(`#9905 two clocks from two ports in ${lang}, the second's pin the tool's: every placement routes, on a line that reaches the device`, { timeout: 300000 }, async () => {
  const r = await flow(source);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual([r.lines.filter(l => /^nextpnr, seed \d: minimum period/.test(l)).length, r.warnings], [3, []]);
  const sites = r.design.insts.filter(i => /^BUFG/.test(i.type)).map(i => i.site);
  assert.deepEqual([sites.length, new Set(sites.map(lineOf)).size, sites.map(s => lineMisses(PART, s))], [2, 2, [0, 0]]);
});

const MADE = {
  'gated, in Verilog': ['module top(input clk, input e, output reg [3:0] q);\n wire g = clk & e;\n always @(posedge g) q <= q + 1;\nendmodule\n', /\((g, )?from a LUT\)/],
  'divided, in VHDL': [`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk : in std_logic; q : out std_logic_vector(3 downto 0)); end;
architecture rtl of top is signal c, n : unsigned(3 downto 0) := "0000"; begin
  process (clk) begin if rising_edge(clk) then c <= c + 1; end if; end process;
  process (c) begin if rising_edge(c(3)) then n <= n + 1; end if; end process;
  q <= std_logic_vector(n);
end;
`, /\(c<3>, from a flip-flop\)/],
};
for (const [what, [source, by]] of Object.entries(MADE)) test(`#9905 a clock made by the logic, ${what}: refused at the first placement, saying why and what to write`, { timeout: 300000 }, async () => {
  const r = await flow(source);
  assert.equal(r.ok, false);
  const error = r.lines.find(l => /^ERROR/.test(l));
  assert.match(error, /^ERROR:Silinx - a clock of the design is made by its logic .*: Silinx has no route from the logic to a global clock buffer of the xc6slx16csg324-3$/);
  assert.match(error, by);
  assert.ok(r.lines.some(l => /use an enable/.test(l)), r.lines.join('\n'));
  assert.deepEqual([r.lines.filter(l => /^nextpnr, seed/.test(l)), r.warnings], [[], []]);
});

test('#9905 a clock on a pad that is no clock pin: refused, saying so', { timeout: 300000 }, async () => {
  const r = await flow('module top(input clk, input d, output reg q);\n always @(posedge clk) q <= d;\nendmodule\n', { ucf: UCF.replace('V10', 'T5') });
  assert.equal(r.ok, false);
  assert.equal(r.lines.find(l => /^ERROR/.test(l)), 'ERROR:Silinx - the clock clk is on pad T5, not a clock pin (GCLK): Silinx has no route from it to a global clock buffer of the xc6slx16csg324-3');
});

// ---- the netlist alone
const cell = (type, inputs, outputs = {}, parameters = {}) => ({ type, parameters, attributes: {}, port_directions: { ...Object.fromEntries(Object.keys(inputs).map(p => [p, 'input'])), ...Object.fromEntries(Object.keys(outputs).map(p => [p, 'output'])) },
  connections: Object.fromEntries(Object.entries({ ...inputs, ...outputs }).map(([p, b]) => [p, [b].flat()])) });
const lower = (cells, ports = {}) => JSON.parse(lowerClocksS6(JSON.stringify({ modules: { top: { attributes: { top: '1' }, ports, cells } } }))).modules.top.cells;
const PAD = { ib: cell('IBUF', { I: 2 }, { O: 3 }), bg: cell('BUFG', { I: 3 }, { O: 4 }), inv: cell('INV', { I: 4 }, { O: 5 }) };

test('lowerClocksS6: every clock pin a site inverts by itself reads the inverter\'s input, its edge toggled', () => {
  const pins = { RAM32X1S: 'WCLK', RAM64X1D: 'WCLK', RAM128X1D: 'WCLK', RAM256X1S: 'WCLK', RAM32M: 'WCLK', RAM64M: 'WCLK', SRL16E: 'CLK', SRLC16E: 'CLK', SRLC32E: 'CLK', RAMB16BWER: 'CLKB', RAMB8BWER: 'CLKAWRCLK' };
  const c = lower({ ...PAD, ...Object.fromEntries(Object.entries(pins).map(([t, p]) => [t, cell(t, { [p]: 5 })])),
    ff: cell('FDRE', { C: 5 }), ff1: cell('FDCE_1', { C: 5 }), latch: cell('LDCE', { G: 5 }), twice: cell('RAM64M', { WCLK: 5 }, {}, { IS_WCLK_INVERTED: '1' }), both: cell('RAMB16BWER', { CLKA: 4, CLKB: 5 }) });
  for (const [t, p] of Object.entries(pins)) assert.deepEqual([c[t].connections[p], c[t].parameters], [[4], { [`IS_${p}_INVERTED`]: '1' }], t);
  assert.deepEqual([c.ff.type, c.ff1.type, c.latch.type, c.twice.parameters.IS_WCLK_INVERTED], ['FDRE_1', 'FDCE', 'LDCE_1', '0']);
  assert.deepEqual([c.both.connections, c.both.parameters], [{ CLKA: [4], CLKB: [4] }, { IS_CLKB_INVERTED: '1' }]);
  assert.equal(c.inv, undefined);
});

test('lowerClocksS6: an inverter read by something else stays, from before the global buffer; nothing to change: the same text', () => {
  const c = lower({ ...PAD, ram: cell('RAM64M', { WCLK: 5 }), out: cell('OBUF', { I: 5 }, { O: 6 }), ff: cell('FDRE', { C: 4, D: 4, R: 7 }), lut: cell('LUT2', { I0: 4, I1: 7 }, { O: 8 }) });
  assert.deepEqual([c.ram.connections.WCLK, c.inv.connections.I, c.out.connections.I, c.ff.connections, c.lut.connections.I0], [[4], [3], [5], { C: [4], D: [3], R: [7] }, [3]]);
  // (an inverter that drives a port of the design; a clock no pad drives: its readers as they are)
  assert.ok(lower({ ...PAD, ram: cell('RAM64M', { WCLK: 5 }) }, { o: { direction: 'output', bits: [5] } }).inv);
  assert.deepEqual(lower({ bg: PAD.bg, lut: cell('LUT1', { I0: 4 }, { O: 8 }) }).lut.connections.I0, [4]);
  const same = JSON.stringify({ modules: { top: { attributes: { top: '1' }, ports: {}, cells: { ib: PAD.ib, bg: PAD.bg, ff: cell('FDRE', { C: 4, D: 7 }), inv: cell('INV', { I: 7 }, { O: 9 }), lut: cell('LUT1', { I0: 9 }, { O: 8 }) } } } }, null, 1);
  assert.equal(lowerClocksS6(same), same);
});

test('sliceArcs6: a LUT RAM\'s read as a LUT\'s, its write before the clock and seen after it; a wide one\'s through its F7; none without its pins', () => {
  const slice = o => ({ type: 'SLICEM', cfg: Object.entries(o).map(([attr, value]) => ({ attr, name: '', value })) });
  const ram = slice({ C6RAMMODE: 'DPRAM64', D6RAMMODE: 'DPRAM64', CLKINV: 'CLK_B' }), r = sliceArcs6(ram, T, ['C1', 'D1', 'DX', 'CE']);
  assert.deepEqual(r.comb, [['C1', 'C', T.Tilo], ['D1', 'D', T.Tilo]]);
  assert.deepEqual(r.setup, [['D1', T.TasRam[0]], ['DX', T.TasRamCX], ['CE', T.Tceck]]);
  assert.deepEqual(r.clkToOut, [['C', T.TshckoRam], ['D', T.TshckoRam]]);
  const wide = sliceArcs6(slice({ A6RAMMODE: 'SPRAM64', B6RAMMODE: 'SPRAM64', AOUTMUX: 'F7' }), T, ['A1', 'B1', 'AX']);
  assert.deepEqual([wide.comb.filter(a => a[1] === 'AMUX' && /\d/.test(a[0])).map(a => a[0]), wide.clkToOut.map(a => a[0])], [['A1', 'B1'], ['A', 'AMUX', 'B']]);
  const five = sliceArcs6(slice({ D6RAMMODE: 'DPRAM32', DOUTMUX: 'O5' }), T, ['D2']);
  assert.deepEqual(five.comb, [['D2', 'D', T.Tilo], ['D2', 'DMUX', T.TiloMux]]);
  assert.deepEqual(sliceArcs6(ram, T), { comb: [], setup: [], clkToOut: [] });
});
