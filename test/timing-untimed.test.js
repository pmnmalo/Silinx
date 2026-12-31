// The paths between two clocks that nextpnr checks no constraint of (#9903): named in the log and the timing report of its
// families, kept in the report (timing.untimed), and never "All constraints were met." over them. On nextpnr's report made
// here, then on a two-clock design of the iCE40, the ECP5, the GateMate, the Gowin, the Nexus, the Cyclone V and the 7-series. The Spartans': timing-inverted-clock.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEXTPNR_UNTIMED, besideCapture, metOnTimed, nextpnrUntimed, uniquePairs, untimedLine, untimedBlockLines, untimedBlocks } from '../packages/silinx-fpga/src/timing-untimed.js';
import { xc7Timing, xc7TimingText } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { runFlow, yosysNode, loadBitDbXc7, nextpnrIce40Node, nextpnrEcp5Node, nextpnrGatemateNode, nextpnrGowinNode, nextpnrMistralNode, nextpnrNexusNode, nextpnrXc7Node } from '../packages/silinx-fpga/src/node.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { OPEN_REPORTS } from '../server/mcp-processes.js';

const LINE = 'Not timed: the paths between clock clk and clock clk2 (no constraint between two clocks: nextpnr checks each clock alone).';
const MET = 'The constraints were met on the paths timed; the paths between 1 pair(s) of clocks were not.';

test('nextpnrUntimed: the pairs of two clocks, each once by its clocks\' names; none for one clock\'s edges, an input\'s or an output\'s path', () => {
  const at = (from, to) => ({ from, to, path: [] }), bare = n => n.replace(/\$glb$/, '');
  const report = { critical_paths: [at('posedge b$glb', 'posedge a'), at('negedge a', 'posedge b'), at('posedge a', 'negedge a'), at('posedge b', 'posedge b$glb'), at('<async>', 'posedge a'), at('posedge b', '<async>'), at('posedge c', 'posedge a')] };
  assert.deepEqual(nextpnrUntimed(report, bare), [['a', 'b'], ['a', 'c']]);
  // (a constant is no clock: a block RAM's unused port, its clock tied; a design's own net of such a name is one)
  assert.deepEqual(nextpnrUntimed({ critical_paths: [at('posedge $PACKER_VCC_NET', 'posedge a'), at('posedge a', 'negedge $PACKER_GND'), at('posedge PACKER_VCC', 'posedge a')] }), [['PACKER_VCC', 'a']]);
  assert.deepEqual([nextpnrUntimed({}), nextpnrUntimed(null), uniquePairs([])], [[], [], []]);
  assert.equal(untimedLine(['clk', 'clk2'], NEXTPNR_UNTIMED), LINE);
  assert.equal(metOnTimed([['clk', 'clk2']]), MET);
});

test('besideCapture: the logic analyzer\'s own pair (its clock, JTAG\'s silinx_tck) left out with a capture alone; every other pair kept, a design\'s own tck too (#10097)', () => {
  const pairs = [['clk', 'clk2'], ['clk', 'silinx_tck'], ['silinx_board_clk', 'silinx_tck'], ['clk', 'tck']];
  assert.deepEqual(besideCapture(pairs, { probes: ['q'] }), [['clk', 'clk2'], ['clk', 'tck']]);
  assert.deepEqual(besideCapture(pairs, undefined), pairs);
  assert.deepEqual([besideCapture(undefined, {}), besideCapture(undefined, null)], [[], []]);
});

test('xc7Timing: the pairs by the names of the create_clocks; none said when no constraint asks for a clock', () => {
  const report = { fmax: { $a: { achieved: 200, constraint: 100 }, $b: { achieved: 200, constraint: 125 } }, critical_paths: [{ from: 'posedge $a', to: 'posedge $b' }] };
  const t = xc7Timing(report, [{ net: 'clk', mhz: 100 }, { net: 'clk2', mhz: 125 }]);
  assert.deepEqual([t.met, t.untimed], [true, [['clk', 'clk2']]]);
  assert.ok(xc7TimingText(t, 'xc7a35t').endsWith(`\n${LINE}\n\n${MET.slice(0, -1)} (nextpnr's estimate).\n`));
  const free = xc7Timing({ fmax: { $a: { achieved: 200, constraint: 12 }, $b: { achieved: 200, constraint: 12 } }, constrained: [], critical_paths: report.critical_paths });
  assert.deepEqual([free.met, 'untimed' in free], [null, false]);
});

const NO_DELAY = "(nextpnr's 7-series timing has no delay for them).";
const SRL_LINE = n => `Not timed: the paths from ${n} shift register(s) made of LUTs, and those to an SRL16E's data ${NO_DELAY}`;
const RAM_LINE = n => `Not timed: the paths from a write of ${n} LUT RAM(s) to its output, and those to the odd data bits of a RAM32M ${NO_DELAY}`;
const BRAM_LINE = n => `Not timed: the paths from the outputs of ${n} RAMB36E1(s), and those to its addresses and data ${NO_DELAY}`;
const DSP_LINE = n => `Not timed: the paths to and from ${n} DSP48E1(s) with registers of its own ${NO_DELAY}`;
const IO_LINE = n => `Not timed: the paths to and from ${n} DDR register(s) or SERDES of the pins ${NO_DELAY}`;
const DSP_REGS = ['AREG', 'BREG', 'CREG', 'DREG', 'ADREG', 'MREG', 'PREG', 'ACASCREG', 'BCASCREG', 'ALUMODEREG', 'CARRYINREG', 'CARRYINSELREG', 'INMODEREG', 'OPMODEREG'];

test('untimedBlocks: the top\'s blocks nextpnr\'s 7-series timing leaves paths out of, the others no; null with none; their lines', () => {
  const net = (...cells) => ({ modules: { top: { cells: Object.fromEntries(cells.map((c, i) => [`c${i}`, typeof c === 'string' ? { type: c, parameters: {} } : c])) }, RAM32M: { cells: { x: { type: 'SRL16E' } } } } });
  const all = net('SRL16E', 'SRLC32E', 'RAM32M', 'RAM64X1D', 'RAM128X1S', 'RAMB18E1', 'RAMB36E1', 'IDDR', 'ODDR', 'ISERDESE2', 'OSERDESE2', 'FDRE', 'LUT6');
  assert.deepEqual(untimedBlocks(JSON.stringify(all), 'top'), { shiftRegisters: 2, lutRams: 3, blockRams: 1, ioRegisters: 4 });
  assert.equal(untimedBlocks(net('RAMB18E1', 'FDRE', 'LUT6'), 'top'), null);
  assert.deepEqual([untimedBlocks(net('SRL16E'), 'other'), untimedBlocks(null, 'top')], [null, null]);
  // (the logic analyzer's: the netlist's top is its wrapper)
  const wrapped = { modules: { silinx_capture_top: { attributes: { top: '1'.padStart(32, '0') }, cells: { a: { type: 'SRL16E' } } }, sub: { attributes: {}, cells: { b: { type: 'RAM32M' } } } } };
  assert.deepEqual(untimedBlocks(JSON.stringify(wrapped), 'top'), { shiftRegisters: 1 });
  // (a DSP48E1: timed with every register at 0 alone; one not given is 1)
  const dsp = over => ({ type: 'DSP48E1', parameters: { ...Object.fromEntries(DSP_REGS.map(r => [r, '0'.repeat(32)])), ...over } });
  assert.equal(untimedBlocks(net(dsp({}), dsp({ MREG: 0 })), 'top'), null);
  assert.deepEqual(untimedBlocks(net(dsp({}), dsp({ MREG: '1'.padStart(32, '0') }), dsp({ PREG: 1 }), dsp({ AREG: undefined }), 'DSP48E1'), 'top'), { dsps: 4 });
  assert.deepEqual(untimedBlockLines({ ioRegisters: 5, dsps: 4, blockRams: 1, lutRams: 3, shiftRegisters: 2 }), [SRL_LINE(2), RAM_LINE(3), BRAM_LINE(1), DSP_LINE(4), IO_LINE(5)]);
  assert.deepEqual([untimedBlockLines({ lutRams: 1 }), untimedBlockLines(null)], [[RAM_LINE(1)], []]);
});

test('xc7Timing: with blocks nextpnr does not time in full, never all constraints met; a constraint missed is still said', () => {
  const luts = { shiftRegisters: 1 }, of = achieved => xc7Timing({ fmax: { $a: { achieved, constraint: 100 } }, untimedBlocks: luts }, [{ net: 'clk', mhz: 100 }]);
  assert.deepEqual([of(200).met, of(200).untimedBlocks], [true, luts]);
  assert.ok(xc7TimingText(of(200), 'xc7a35t').endsWith(`\n\n${SRL_LINE(1)}\n\nThe constraints were met on the paths timed (nextpnr's estimate).\n`));
  assert.ok(xc7TimingText(of(50), 'xc7a35t').endsWith(`\n\n${SRL_LINE(1)}\n\n1 constraint(s) not met (nextpnr's estimate).\n`));
  assert.ok(xc7TimingText(null, 'xc7a35t', null, luts).endsWith(`\n\n${SRL_LINE(1)}\n\nNo clock timed: nextpnr times no path of the design on a clock.\n`));
});

test('the MCP server\'s Place & Route report: the shift registers and LUT RAMs not timed; no path timed', () => {
  const r = { top: 'top', par: { routed: true }, timing: { met: true, minPeriodNs: 5, maxFreqMHz: 200, untimedBlocks: { shiftRegisters: 1, lutRams: 2 } } };
  const said = `\n${SRL_LINE(1)}\n${RAM_LINE(2)}`;
  assert.ok(OPEN_REPORTS.par(r).endsWith(`\nTiming constraints: met on the paths timed; minimum period 5 ns (200 MHz).${said}`));
  assert.ok(OPEN_REPORTS.par({ ...r, timing: { met: null, untimedBlocks: r.timing.untimedBlocks } }).endsWith(`\nTiming constraints: no path timed.${said}`));
});

test('the MCP server\'s Place & Route report: met on the paths timed, the pairs not timed', () => {
  const r = { top: 'top', par: { routed: true }, timing: { met: true, minPeriodNs: 5, maxFreqMHz: 200, untimed: [['clk', 'clk2']] } };
  assert.equal(OPEN_REPORTS.par(r), 'Place and route (Silinx toolchain) of top: all signals are completely routed.\nTiming constraints: met on the paths timed; minimum period 5 ns (200 MHz).\nNot timed: the paths between clock clk and clock clk2.');
  assert.match(OPEN_REPORTS.par({ ...r, timing: { ...r.timing, untimed: undefined } }), /Timing constraints: all met; minimum period 5 ns \(200 MHz\)\.$/);
});

// a counter on each clock, the second adding the first's (crossed) or not
const design = crossed => `module top(input clk, input clk2, input d, output reg q);
reg [7:0] a = 0, c = 0;
always @(posedge clk) a <= a + 1 + d;
always @(posedge clk2) begin c <= c + ${crossed ? 'a' : '3'}; q <= c[7]; end
endmodule
`;
const pin = (p, n) => `set_property -dict { PACKAGE_PIN ${p} IOSTANDARD LVCMOS33 } [get_ports ${n}]\n`;
const clocks = '# create_clock -name clk -period 10.000 [get_ports {clk}]\n# create_clock -name clk2 -period 12.500 [get_ports {clk2}]\n';
const FAMILIES = [
  { spec: { family: 'ice40', device: 'ice40up5k', pkg: 'sg48' }, ext: 'pcf', nextpnr: () => ({ ice40: nextpnrIce40Node() }), cons: 'set_io clk 35\nset_io clk2 37\nset_io d 10\nset_io q 11\nset_frequency clk 100\nset_frequency clk2 80\n' },
  { spec: { family: 'ecp5', device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6' }, ext: 'lpf', nextpnr: () => ({ ecp5: nextpnrEcp5Node() }),
    cons: ['clk G2', 'clk2 H2', 'd C1', 'q B2'].map(x => `LOCATE COMP "${x.split(' ')[0]}" SITE "${x.split(' ')[1]}";\n`).join('') + 'FREQUENCY PORT "clk" 100 MHZ;\nFREQUENCY PORT "clk2" 80 MHZ;\n' },
  { spec: { family: 'gatemate', device: 'ccgm1a1', pkg: 'fbga324' }, ext: 'ccf', nextpnr: () => ({ gatemate: nextpnrGatemateNode() }),
    cons: `Net "clk" Loc = "IO_SB_A8";\nNet "clk2" Loc = "IO_SB_A7";\nNet "d" Loc = "IO_EB_B0";\nNet "q" Loc = "IO_EB_B1";\n${clocks}` },
  { spec: { family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, ext: 'cst', warned: /^WARNING:Place - Failed to route net 'd_IBUF_I_O' from \S+ to \S+ using dedicated routing\.$/, nextpnr: () => ({ gowin: nextpnrGowinNode() }),
    cons: `IO_LOC "clk" 52;\nIO_LOC "clk2" 51;\nIO_LOC "d" 10;\nIO_LOC "q" 11;\n${clocks.replace(/# /g, '// ')}` },
  { spec: { family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, ext: 'pdc', nextpnr: () => ({ crosslinknx: nextpnrNexusNode() }),
    cons: ['clk E13', 'clk2 L5', 'd G13', 'q L19'].map(x => `ldc_set_location -site {${x.split(' ')[1]}} [get_ports {${x.split(' ')[0]}}]\n`).join('') + clocks.replace(/# /g, '') },
  { spec: { family: 'cyclone5', device: '5ceba4', pkg: 'f23', speed: 'c7' }, ext: 'qsf', nextpnr: () => ({ cyclone5: nextpnrMistralNode() }),
    cons: ['clk PIN_M9', 'clk2 PIN_H13', 'd PIN_U13', 'q PIN_AA2'].map(x => `set_location_assignment ${x.split(' ')[1]} -to ${x.split(' ')[0]}\n`).join('') + clocks },
  { spec: { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, ext: 'xdc', nextpnr: () => ({ xc7: nextpnrXc7Node() }), more: { bitDb: () => loadBitDbXc7('xc7a35tcpg236-1') }, estimate: true,
    cons: pin('W5', 'clk') + pin('V17', 'clk2') + pin('V16', 'd') + pin('U16', 'q') + clocks.replace(/# /g, '') },
];
for (const f of FAMILIES) {
  test(`#9903 ${f.spec.family}: a path between two constrained clocks is said not timed, in the log and the report; with none, all constraints met`, { timeout: 300000 }, async () => {
    const build = async crossed => {
      const files = {}, log = [];
      const r = await runFlow({ top: 'top', steps: ['synth', 'translate', 'par', 'trce'], ...f.spec }, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: design(crossed) }], ucf: f.cons, ucfName: `top.${f.ext}`,
        yosys: yosysNode, nextpnr: f.nextpnr(), write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {}, ...f.more });
      assert.ok(r.ok, r.error);
      return { t: r.report.timing, log, text: files['open/timing.txt'], warnings: log.filter(l => /^WARNING/.test(l) && !f.warned?.test(l)) };
    };
    const x = await build(true);
    assert.deepEqual([x.t.met, x.t.untimed, x.warnings], [true, [['clk', 'clk2']], []]);
    assert.deepEqual(x.log.filter(l => /^Not timed/.test(l)), [LINE]);
    assert.match(x.log.find(l => /^Timing \(/.test(l)), /: the constraints met on the paths timed, minimum period /);
    assert.ok(x.text.endsWith(`\n${LINE}\n\n${f.estimate ? `${MET.slice(0, -1)} (nextpnr's estimate).` : MET}\n`), x.text);
    const one = await build(false);
    assert.deepEqual([one.t.met, one.t.untimed, one.warnings], [true, undefined, []]);
    assert.doesNotMatch(one.log.join('\n') + one.text, /[Nn]ot timed|paths timed/);
    assert.match(one.text, /\nAll constraints (were met|met \(nextpnr's estimate\))\.\n$/);
  });
}

// #9916: on the 7-series a clock whose registers became a shift register was missing, 'all constraints met' said over it
const XC7 = FAMILIES.find(f => f.spec.family === 'artix7');
const lutFlow = async (body, warnings = []) => {
  const files = {}, log = [];
  const r = await runFlow({ top: 'top', steps: ['synth', 'translate', 'par', 'trce'], ...XC7.spec }, { log: l => log.push(l), ucf: XC7.cons, ucfName: 'top.xdc', yosys: yosysNode, nextpnr: XC7.nextpnr(), ...XC7.more,
    sources: () => [{ path: 'top.v', lang: 'verilog', text: `module top(input clk, input clk2, input d, output reg q);\n${body}\nendmodule\n` }], write: (n, x) => { files[n] = x; return n; }, read: n => files[n] ?? null, save() {} });
  assert.ok(r.ok, r.error);
  const said = log.filter(l => /^(WARNING|ERROR)/.test(l));
  assert.equal(said.length, warnings.length, said.join('\n'));
  said.forEach((l, i) => assert.match(l, warnings[i]));
  return { log, files, timing: r.report.timing, text: files['open/timing.txt'], timingLines: log.filter(l => /^(Timing(?! report)|Not timed)/.test(l)) };
};

test('#9916 artix7: a shift register on a clock of its own, a LUT RAM: said not timed, in the log and the report', { timeout: 300000 }, async () => {
  const srl = await lutFlow(`reg [7:0] a = 0; reg [9:0] s = 0;
    always @(posedge clk) a <= a + 1'b1;
    always @(posedge clk2) begin s <= {s[8:0], d}; q <= s[9] ^ q; end`);
  assert.equal(srl.timing.met, true);
  assert.deepEqual(srl.timing.untimedBlocks, { shiftRegisters: 1 });
  assert.match(srl.timingLines[0], /^Timing \(.*\): the constraints met on the paths timed, minimum period /);
  assert.deepEqual(srl.timingLines.slice(1), [SRL_LINE(1)]);
  assert.match(srl.text, /\nThe constraints were met on the paths timed \(nextpnr's estimate\)\.\n$/);
  // (nothing but a shift register: no path timed, never 'no clock constrained')
  const alone = await lutFlow('reg [9:0] s = 0; always @(posedge clk2) begin s <= {s[8:0], d}; q <= s[9]; end');
  assert.deepEqual([alone.timing.met, alone.timing.untimedBlocks], [null, { shiftRegisters: 1 }]);
  assert.deepEqual(alone.timingLines, ['Timing: no clock timed.', SRL_LINE(1)]);
  const ram = await lutFlow(`(* ram_style = "distributed" *) reg m [0:31]; reg [4:0] a = 0; reg w = 0;
    always @(posedge clk) begin a <= a + 1'b1; w <= d; if (w) m[a] <= d; q <= m[a]; end`);
  assert.deepEqual([ram.timing.met, ram.timing.untimedBlocks], [true, { lutRams: 1 }]);
  assert.deepEqual(ram.timingLines.slice(1), [RAM_LINE(1)]);
});

test('#9958 artix7: a multiplier with registers, a RAMB36E1: said not timed; a RAMB18E1 and a DSP48E1 with no register are timed', { timeout: 300000 }, async () => {
  const body = reg => `reg [15:0] x = 0, z = 0; reg [31:0] p = 0;
    always @(posedge clk) begin x <= {x[14:0], d}; z <= {z[14:0], x[15] ^ d}; end
    ${reg ? 'always @(posedge clk) begin p <= x * z; q <= ^p; end' : '(* keep *) wire [15:0] a = ~x, b = ~z; always @(posedge clk) q <= ^(a * b);'}`;
  const mult = await lutFlow(body(true));
  assert.deepEqual([mult.timing.met, mult.timing.untimedBlocks], [true, { dsps: 1 }]);
  assert.match(mult.timingLines[0], /: the constraints met on the paths timed, minimum period /);
  assert.deepEqual(mult.timingLines.slice(1), [DSP_LINE(1)]);
  const comb = await lutFlow(body(false));
  assert.deepEqual([comb.timing.met, comb.timing.untimedBlocks, comb.timingLines.length], [true, undefined, 1]);
  assert.ok(comb.timing.minPeriodNs > 5, `through the multiplier: ${comb.timing.minPeriodNs} ns`);
  const ram = bits => lutFlow(`reg [15:0] m [0:${2 ** bits - 1}]; reg [${bits - 1}:0] a = 0; reg [15:0] o = 0;
    always @(posedge clk) begin a <= a + 1'b1; if (d) m[a] <= {16{d}} ^ o; o <= m[a]; q <= ^o; end`);
  const big = await ram(11);
  assert.deepEqual(big.timing.untimedBlocks, { blockRams: 1 });
  assert.deepEqual(big.timingLines.slice(1), [BRAM_LINE(1)]);
  const small = await ram(10);
  assert.deepEqual([small.timing.met, small.timing.untimedBlocks, small.timingLines.length], [true, undefined, 1]);
  assert.match(small.timingLines[0], /: all constraints met, minimum period /);
});

test('#12094 artix7: a ROM read 36 bits wide, its upper half through two multipliers: timed on the clock that reads it, the constraint not met', { timeout: 300000 }, async () => {
  const rom = (upper, warnings) => lutFlow(`reg [35:0] m [0:511]; reg [8:0] a = 1; reg [35:0] o = 0; integer i;
    initial for (i = 0; i < 512; i = i + 1) m[i] = {i[3:0] ^ 4'h9, i * 32'h9E3779B1};
    wire [15:0] w = ${upper ? 'o[33:18]' : 'o[15:0]'}; (* keep *) wire [31:0] x = w * ~w; (* keep *) wire [31:0] y = x[24:9] * w;
    always @(posedge clk) begin a <= {a[7:0], a[8] ^ a[4]}; o <= m[a]; q <= ^y ^ ^o; end`, warnings);
  const NOT = /^WARNING:Timing - the clock clk reaches [\d.]+ MHz, not the 100 MHz of its constraint \(nextpnr's estimate\)\.$/;
  // (the lower half's nextpnr times, and warns of itself)
  const OWN = /^WARNING:Place - Max frequency for clock '.+': [\d.]+ MHz \(FAIL at 100\.00 MHz\)$/;
  const [hi, lo] = [await rom(true, [NOT]), await rom(false, [OWN, NOT])];
  for (const r of [hi, lo]) {
    assert.deepEqual([r.timing.met, r.timing.untimed, r.timing.untimedBlocks], [false, undefined, undefined]);
    assert.match(r.text, /not met/);
    const paths = JSON.parse(r.files['open/nextpnr-report.json']).critical_paths.filter(p => !/PACKER|async/.test(p.to));
    assert.deepEqual(paths.filter(p => /PACKER/.test(p.from)), []);
    const slowest = Math.max(...paths.map(p => p.path.reduce((ns, x) => ns + x.delay, 0)));
    assert.ok(Math.abs(slowest - r.timing.minPeriodNs) < 0.01, `${slowest} ns, reported ${r.timing.minPeriodNs}`);
  }
  // (the upper half's about the lower's)
  assert.ok(Math.abs(hi.timing.minPeriodNs - lo.timing.minPeriodNs) < 0.2 * lo.timing.minPeriodNs, `${hi.timing.minPeriodNs} and ${lo.timing.minPeriodNs} ns`);
});

test('#12094 artix7: a RAM read 36 bits wide on a second clock, a RAMB36E1 read 72 bits wide: said not timed, never all constraints met', { timeout: 300000 }, async () => {
  const two = await lutFlow(`reg [35:0] m [0:511], o = 0, i = 0; reg [8:0] a = 0, b = 0;
    always @(posedge clk) begin a <= a + 1'b1; i <= {i[34:0], d}; m[a] <= i; end
    always @(posedge clk2) begin b <= b + 1'b1; o <= m[b]; q <= ^o; end`);
  assert.deepEqual([two.timing.met, two.timing.untimed, two.timing.untimedBlocks], [true, [['clk', 'clk2']], undefined]);
  assert.match(two.timingLines[0], /: the constraints met on the paths timed, minimum period /);
  const wide = await lutFlow(`reg [71:0] m [0:511], o = 0; reg [8:0] a = 1; integer i;
    initial for (i = 0; i < 512; i = i + 1) m[i] = {i * 32'h9E3779B1, i[7:0] ^ 8'h5A, i * 32'h85EBCA77};
    always @(posedge clk) begin a <= {a[7:0], a[8] ^ a[4]}; o <= m[a]; q <= ^o; end`);
  assert.ok(wide.timing.untimedBlocks?.blockRams >= 1, JSON.stringify(wide.timing.untimedBlocks));
  assert.deepEqual(wide.timingLines.slice(1), [BRAM_LINE(wide.timing.untimedBlocks.blockRams)]);
});

test('#10097 the logic analyzer in a design with ports tck and sel of its own (Basys 3): placed and routed, no warning; the pair of the design\'s clocks said not timed, the analyzer\'s own in timing.txt alone', { timeout: 300000 }, async () => {
  const files = {}, log = [], text = `module top(input clk, input tck, input sel, input d, output reg q);
reg a = 0, b = 0;
always @(posedge tck) a <= d ^ a;
always @(posedge clk) begin b <= sel ? a : b; q <= b; end
endmodule
`;
  const r = await runOpenFlow({ top: 'top', steps: ['synth', 'translate', 'par', 'trce'], ...XC7.spec, capture: { clock: 'clk', probes: ['q'], depth: 16, pre: 4, trigger: null } }, { log: l => log.push(l), yosys: yosysNode, nextpnr: XC7.nextpnr(), ...XC7.more,
    ucf: `${XC7.cons.replace(/\bclk2\b/g, 'tck')}${pin('W16', 'sel')}`, ucfName: 'top.xdc', sources: () => [{ path: 'top.v', lang: 'verilog', text }], write: (n, x) => { files[n] = x; return n; }, read: n => files[n] ?? null, save() {} });
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /^(WARNING|ERROR)/.test(l)), []);
  const own = 'Not timed: the paths between clock clk and clock tck (no constraint between two clocks: nextpnr checks each clock alone).';
  assert.deepEqual(r.report.timing.untimed, [['clk', 'tck']]);
  assert.deepEqual(log.filter(l => /^Not timed: the paths between/.test(l)), [own]);
  assert.deepEqual(files['open/timing.txt'].match(/^Not timed: the paths between.*$/gm).sort(), [own.replace('clock tck', 'clock silinx_tck'), own].sort());
});
