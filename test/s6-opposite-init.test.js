// The Spartan-6's flip-flop and latch instances whose INIT is the opposite of their set or reset (#11738): the device has one
// setting for the value of both, so an FDP with INIT 0 started at 1 without a word. They are made as the synthesis makes a
// register of the source with that start, and as ISE makes FDP and FDS with INIT 0: a synchronous set in the D's logic of a
// flip-flop that starts at 0, an asynchronous one of two flip-flops and a latch, with a warning that names the instance.
// Each type, rising and falling, is synthesized and its model simulated beside its source (Silinx's UNISIM), from the start, through
// sets, resets and enables; and a design of them routed for the Nexys3, each start read in the routed design.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { postSynthesisModels } from '../core/sim-model.js';
import { yosysScript } from '../packages/silinx-fpga/src/synth-open.js';
import { namesStarts, S6_STARTS_FILE } from '../packages/silinx-fpga/src/synth-s6-starts.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { compareS6 } from '../packages/silinx-fpga/test/fpga-sim-s6.js';

// [type, its set or reset, the opposite INIT, its enable]
const TYPES = [['FDP', 'PRE', 0], ['FDPE', 'PRE', 0, 'CE'], ['FDS', 'S', 0], ['FDSE', 'S', 0, 'CE'], ['FDC', 'CLR', 1], ['FDCE', 'CLR', 1, 'CE'], ['FDR', 'R', 1], ['FDRE', 'R', 1, 'CE'],
  ['LDP', 'PRE', 0], ['LDPE', 'PRE', 0, 'GE'], ['LDC', 'CLR', 1], ['LDCE', 'CLR', 1, 'GE']];
// (with neither a set nor a reset, INIT 1)
const FREE = [['FD', null, 1], ['FDE', null, 1, 'CE'], ['FD_1', null, 1], ['FDE_1', null, 1, 'CE']];
const isLatch = t => t.startsWith('LD'), isAsync = sr => sr === 'PRE' || sr === 'CLR';
const inst = ([type, sr, init, en], name, q, d) => `  ${type} #(.INIT(1'b${init})) ${name} (.Q(${q}), .${isLatch(type) ? 'G' : 'C'}(clk)${sr ? `, .${sr}(p)` : ''}, .D(${d})${en ? `, .${en}(e)` : ''});`;
const warning = (type, name) => `Warning: Emulating mismatched async reset and init with several ${isLatch(type) ? 'latches' : 'FFs'} and a mux for top.${name}`;
const synth = async (body, n) => {
  const text = `module top(input clk, e, p, d, output [${n - 1}:0] o);\n${body.join('\n')}\nendmodule\n`, src = [{ path: 'top.v', lang: 'verilog', text }];
  return { src, r: await synthesizeOpen(elaborate(compile([...primitiveSources(src), ...src]), 'top'), { family: 'spartan6', run: yosysNode }) };
};
// the source and its synthesis's model, their outputs compared before the first edge and in 400 steps: { the mismatches, the ones of the source }
function compare(src, r, n) {
  const model = { path: 'm.v', lang: 'verilog', text: postSynthesisModels(r, { top: 'top' }).verilog.replace(/\btop\b/g, 'made') };
  const tb = { path: 'tb.v', lang: 'verilog', text: `module tb; reg clk = 0, e = 0, p = 0, d = 0; wire [${n - 1}:0] want, got; reg [30:0] l = 31'h2F6E2B1; integer i, bad = 0, ones = 0;
  top a (.clk(clk), .e(e), .p(p), .d(d), .o(want)); made b (.clk(clk), .e(e), .p(p), .d(d), .o(got));
  initial begin
    #150 $display("start %b %b", want, got);
    for (i = 0; i < 400; i = i + 1) begin
      repeat (5) l = {l[29:0], l[30] ^ l[27]};
      #5 case (l[1:0]) 0: d = ~d; 1: e = ~e; 2: p = ~p & l[2]; default: clk = ~clk; endcase
      #5 if (want !== got) bad = bad + 1; if (|want) ones = ones + 1;
    end
    $display("%0d %0d", bad, ones > 50);
  end
endmodule
` };
  const all = [...src, model, tb], sim = new Simulator(elaborate(compile([...primitiveSources(all), ...all]), 'tb'));
  sim.run(1e7);
  return sim.log.map(x => x.text);
}

for (const [edge, suffix] of [['rising', ''], ['falling', '_1']]) {
  test(`#11738 each type, ${edge}: the source's behaviour from its INIT on; a warning for each asynchronous one, none for the others`, { timeout: 300000 }, async () => {
    const types = TYPES.map(([t, ...rest]) => [t + suffix, ...rest]), n = types.length;
    const { src, r } = await synth(types.map((t, i) => inst(t, `u${i}`, `o[${i}]`, 'd')), n);
    assert.deepEqual([...r.warnings].sort(), types.flatMap(([t, sr], i) => (isAsync(sr) ? [warning(t, `u${i}`)] : [])).sort());
    // (a falling latch with no enable is open while the clock is 0: its input's 0 from the start)
    const start = types.map(([t, , init]) => (/^LD[PC]_1$/.test(t) ? 0 : init)).reverse().join('');
    assert.deepEqual(compare(src, r, n), [`start ${start} ${start}`, '0 1']);
  });
}

// (FD, FDE, LD and LDE: the front end writes them as FDRE and LDCE with the reset tied to 0, a cell whose setting in the device is
// its reset's 0: with INIT 1 they started at 0 there, though the netlist's model started at 1. So the type of each cell is asserted,
// and the routed design's starts below. With no reset to keep, one cell each and no warning. LD_1 and LDE_1 are refused, #11763)
test('#11738 with no set nor reset, FD, FDE, LD and LDE, and FD and FDE falling: INIT 1 starts at 1, INIT 0 or none at 0; one cell each, no warning', { timeout: 300000 }, async () => {
  const types = [['FD'], ['FDE', 'CE'], ['LD'], ['LDE', 'GE'], ['FD_1'], ['FDE_1', 'CE']].flatMap(([t, en]) => [[t, null, 1, en], [t, null, 0, en]]), n = types.length + 2;
  const { src, r } = await synth([...types.map((t, i) => inst(t, `u${i}`, `o[${i}]`, 'd')), `  FD u${n - 2} (.Q(o[${n - 2}]), .C(clk), .D(~d));`, `  LD u${n - 1} (.Q(o[${n - 1}]), .G(clk), .D(~d));`], n);
  assert.deepEqual(r.warnings, []);
  const made = Object.values(JSON.parse(r.files['top.json']).modules.top.cells).filter(c => /^(FD|LD)/.test(c.type)).map(c => c.type);
  assert.deepEqual(made.sort(), ['FDRE', 'FDRE', 'FDRE', 'FDRE_1', 'FDRE_1', 'FDSE', 'FDSE', 'FDSE_1', 'FDSE_1', 'LDCE', 'LDCE', 'LDCE', 'LDPE', 'LDPE']);
  const start = [...types.map(([, , init]) => init), 0, 0].reverse().join('');
  assert.deepEqual(compare(src, r, n), [`start ${start} ${start}`, '0 1']);
});

test('#11738 an enable left out is on, a set left out off; an INIT that is the set\'s or the reset\'s, or none written, leaves the instance as it is', { timeout: 300000 }, async () => {
  const rest = [inst(['FDP', 'PRE', 1], 'u2', 'o[2]', 'd'), inst(['FDR', 'R', 0], 'u3', 'o[3]', '~d'), '  FDS u4 (.Q(o[4]), .C(clk), .S(p), .D(~d));'];
  const { r } = await synth(['  FDPE #(.INIT(1\'b0)) u0 (.Q(o[0]), .C(clk), .PRE(p), .D(d));', '  FDSE #(.INIT(1\'b0)) u1 (.Q(o[1]), .C(clk), .CE(e), .S(), .D(d));', ...rest], 5);
  // (the same with those pins tied, to compare: the simulation reads an open pin as neither)
  const { src } = await synth(['  FDPE #(.INIT(1\'b0)) u0 (.Q(o[0]), .C(clk), .CE(1\'b1), .PRE(p), .D(d));', '  FDSE #(.INIT(1\'b0)) u1 (.Q(o[1]), .C(clk), .CE(e), .S(1\'b0), .D(d));', ...rest], 5);
  assert.deepEqual(r.warnings, [warning('FDPE', 'u0')]);
  const cells = JSON.parse(r.files['top.json']).modules.top.cells;
  assert.deepEqual(['u2', 'u3', 'u4'].map(n => cells[n]?.type), ['FDPE', 'FDRE', 'FDSE']);
  const [start, end] = compare(src, r, 5);
  assert.deepEqual([start, end], ['start 10100 10100', '0 1']);
});

test('#11738 a VHDL instance with the opposite INIT in its generic map: the cells of the Verilog one, the same warning', { timeout: 300000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; library unisim; use unisim.vcomponents.all;
entity top is port (clk, e, p, d : in std_logic; o : out std_logic_vector(1 downto 0)); end;
architecture a of top is begin
  u0 : FDP generic map (INIT => '0') port map (Q => o(0), C => clk, PRE => p, D => d);
  u1 : FDRE generic map (INIT => '1') port map (Q => o(1), C => clk, CE => e, R => p, D => d);
end;
`, src = [{ path: 'top.vhd', lang: 'vhdl', text }];
  const r = await synthesizeOpen(elaborate(compile([...primitiveSources(src), ...src]), 'top'), { family: 'spartan6', run: yosysNode });
  const { r: v } = await synth([inst(['FDP', 'PRE', 0], 'u0', 'o[0]', 'd'), inst(['FDRE', 'R', 1, 'CE'], 'u1', 'o[1]', 'd')], 2);
  assert.deepEqual([r.warnings, r.cells], [[warning('FDP', 'u0')], v.cells]);
  assert.deepEqual(compare(src, r, 2), ['start 10 10', '0 1']);
});

test('#11738 routed for the Nexys3: each flip-flop and latch starts at its INIT, the netlist\'s behaviour; the exact warnings', { timeout: 600000 }, async () => {
  const PART = 'xc6slx16csg324-3', use = [...TYPES.slice(0, 8), ...FREE], leds = 'U16 V16 U15 V15 M11 N11 R11 T11'.split(' '), store = {}, lines = [];
  const text = `module top(input clk, e, p, input d, output [7:0] o);\nwire [${use.length - 1}:0] q; assign o = {^q[${use.length - 1}:7], q[6:0]};\n${use.map((t, i) => inst(t, `u${i}`, `q[${i}]`, i ? `d ^ q[${i - 1}]` : 'd')).join('\n')}\nendmodule\n`;
  const pins = { clk: 'V10', e: 'T10', p: 'T9', d: 'V9', ...Object.fromEntries(leds.map((l, i) => [`o<${i}>`, l])) };
  const ucf = `${Object.entries(pins).map(([p, l]) => `NET "${p}" LOC = "${l}" | IOSTANDARD = LVCMOS33;\n`).join('')}NET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 10 ns;\n`;
  const r = await runOpenFlow({ top: 'top', part: PART, device: 'xc6slx16', pkg: 'csg324', speed: '-3', family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr', steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] }, {
    log: l => lines.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text }], simSources: () => [], ucf, ucfName: 'top.ucf', device: () => loadDeviceCache(PART), bitDb: () => loadBitDbS6(PART),
    yosys: yosysNode, nextpnr: { spartan6: nextpnrS6Node() }, write: (n, d) => { store[n] = d; return n; }, read: n => store[n] ?? null, save: () => {} });
  assert.equal(r.ok, true, lines.slice(-10).join('\n'));
  assert.deepEqual(lines.filter(l => /WARNING|Warning:|ERROR/.test(l)).map(l => l.replace(/^.*?(Emulating)/, '$1')).sort(), use.flatMap(([t, sr], i) => (isAsync(sr) ? [warning(t, `u${i}`).replace('Warning: ', '')] : [])).sort());
  const nl = readYosysJson(store['open/top.json'], { top: 'top' }), design = parseXdl(store['open/routed.xdl']);
  // the start of each in the routed design, and what the netlist writes (none: the library's, 1 with a set)
  const starts = design.insts.flatMap(i => i.cfg.filter(c => /^[A-D]5?FF$/.test(c.attr) && c.name).map(c => [c.name, i.cfg.find(k => k.attr === `${c.attr}SRINIT`).value]));
  const wanted = nl.cells.filter(c => /^(FD|LD)/.test(c.type)).map(c => [c.name, `SRINIT${/^[01]$/.test(String(c.params.INIT).at(-1)) ? String(c.params.INIT).at(-1) : /^(FD[PS]|LDP)/.test(c.type) ? 1 : 0}`]);
  const byName = (a, b) => (a[0] < b[0] ? -1 : 1);
  assert.deepEqual(starts.sort(byName), wanted.sort(byName));
  assert.equal(starts.length, 4 + 4 * 3 + FREE.length, 'one of each synchronous one, two flip-flops and a latch of each asynchronous one, one of each with neither');
  assert.deepEqual(FREE.map((_, i) => starts.find(([n]) => n === `u${8 + i}`)?.[1]), FREE.map(() => 'SRINIT1'));
  assert.equal(compareS6(nl, design, { cycles: 100, starts: 10 }), null);
});

test('#11738 the step runs for a design that names one of its cells alone: the script of another is as it was', () => {
  const step = `techmap -map ${S6_STARTS_FILE}; `, script = text => yosysScript('t', 'spartan6', { starts: namesStarts(text) });
  assert.equal(yosysScript('t', 'spartan6', { starts: true }).replace(step, ''), yosysScript('t', 'spartan6'));
  for (const type of ['FDP', 'FDPE', 'FDS', 'FDSE', 'FDC', 'FDCE', 'FDR', 'FDRE', 'LDP', 'LDPE', 'LDC', 'LDCE', 'FDRE_1', 'LDCE_1']) assert.ok(script(`  ${type} #(.INIT(1'b0)) r (.Q(q));`).includes(`; ${step}`), type);
  for (const text of ['reg [3:0] FDPX; wire my_FDCE, LDCE0;', 'always @(posedge clk) q <= d;', '', undefined]) assert.ok(!script(text).includes(S6_STARTS_FILE), text);
});
