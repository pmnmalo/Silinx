// The timing verdict of nextpnr's clocks: a clock nextpnr derives (a PLL's, an oscillator's output) judged against its own
// frequency in every report, so one that fails is not 'all constraints met' (#9372: the iCE40, the ECP5, the MachXO2, the Nexus,
// the GateMate); a clock no constraint asks for has none, nextpnr's 12 MHz default never taken as the user's, and a create_clock
// on no port is said (#9373: the 7-series). On nextpnr's log and report made here, then on a small design of each family.
import test from 'node:test';
import assert from 'node:assert/strict';
import { constrainedNets, nextpnrClocks, clockLine, clocksMet } from '../packages/silinx-fpga/src/nextpnr-timing.js';
import { nextpnrXdc, xc7Timing, xc7TimingText } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { runFlow, yosysNode, loadBitDbXc7, nextpnrIce40Node, nextpnrEcp5Node, nextpnrMachxo2Node, nextpnrNexusNode, nextpnrGatemateNode, nextpnrXc7Node } from '../packages/silinx-fpga/src/node.js';

const report = fmax => ({ fmax: Object.fromEntries(Object.entries(fmax).map(([n, [achieved, constraint]]) => [n, { achieved, constraint }])) });
const bare = n => n.replace(/\$glb$/, '');

test('constrainedNets: the nets nextpnr constrains and those it derives, each with its frequency; another line, none', () => {
  assert.deepEqual([...constrainedNets(["Info: constraining clock net 'clk' to 25.00 MHz", 'Info:     Derived frequency constraint of 200.0 MHz for net c$glb',
    "Info:     Input frequency of PLL 'p' is constrained to 25.0 MHz", "Info: Max frequency for clock 'c': 90.00 MHz (FAIL at 200.00 MHz)"])], [['clk', 25], ['c$glb', 200]]);
});

test('nextpnrClocks: a derived clock keeps its constraint; nextpnr\'s target is one only when nextpnr names the net', () => {
  const lines = ["Info: constraining clock net 'clk' to 12.00 MHz", 'Info:     Derived frequency constraint of 200.0 MHz for net c'];
  const clocks = nextpnrClocks(report({ clk$glb: [300.004, 12], c$glb: [139.918, 200], free: [50, 12] }), lines, bare);
  assert.deepEqual(clocks, [{ clock: 'clk', achieved: 300, constraint: 12 }, { clock: 'c', achieved: 139.92, constraint: 200 }, { clock: 'free', achieved: 50, constraint: null }]);
  assert.equal(clocksMet(clocks), false);
  assert.equal(clocksMet([clocks[0], clocks[2]]), true);
  assert.deepEqual(clocks.map(c => clockLine(c)), ['Clock clk: 300 MHz (met, 12 MHz asked)', 'Clock c: 139.92 MHz (NOT met, 200 MHz asked)', 'Clock free: 50 MHz (no constraint)']);
  // (the target the family gave, --freq; a derived 12 MHz clock nextpnr names before its global buffer, the GateMate's)
  assert.equal(nextpnrClocks(report({ x: [50, 100] }), [], bare, 100)[0].constraint, null);
  assert.equal(nextpnrClocks(report({ c: [10, 12] }), ["Info: constraining clock net '$auto$1' to 12.00 MHz"], bare)[0].constraint, 12);
  assert.deepEqual(nextpnrClocks({}, [], bare), []);
});

test('#9373 xc7Timing: nextpnr\'s 12 MHz default is no constraint; a 12 MHz create_clock is one; an earlier report\'s by its ports', () => {
  const free = xc7Timing({ ...report({ $abc$1: [65.95, 12] }), constrained: [] });
  assert.deepEqual([free.met, free.timingErrors, free.constraints, free.clocks], [null, 0, [], [{ clock: '$abc$1', achieved: 65.95, constraint: null }]]);
  assert.match(xc7TimingText(free, 'xc7a35t'), /\nClock \$abc\$1: 65\.95 MHz \(15\.163 ns\), no constraint\n\nNo clock constraint\.\n$/);
  const ports = [{ net: 'clk', mhz: 12 }];
  const own = xc7Timing({ ...report({ $abc$1: [10, 12], other: [5, 12] }), constrained: ['$abc$1'] }, ports);
  assert.deepEqual([own.met, own.timingErrors, own.clocks.map(c => [c.clock, c.constraint])], [false, 1, [['clk', 12], ['other', null]]]);
  assert.deepEqual([xc7Timing(report({ $abc$1: [65, 12] }), ports).met, xc7Timing(report({ $abc$1: [65, 12] })).met, xc7Timing({})], [true, null, null]);
});

test('#9373 nextpnrXdc: a clock on no port of the design is left out, and given back as lost', () => {
  const r = nextpnrXdc({ assignments: { clk: { loc: 'W5' } }, clocks: [{ net: 'clk', period: 10 }, { net: 'clkk', period: 5, name: 'fast' }] }, [{ name: 'clk' }]);
  assert.deepEqual([r.clocks, r.lost.map(c => [c.net, c.name])], [[{ net: 'clk', mhz: 100 }], [['clkk', 'fast']]]);
});

// a 32-bit adder's chain on the clock c, too slow for the PLL's frequency
const ADDER = 'reg [31:0] a = 1, b = 3, m = 0; always @(posedge c) begin a <= a + b; b <= {b[30:0], b[31]} ^ a; m <= (a + b) + (m ^ a) + (b >> 3); end assign led = m[31];';
const design = made => `module top(input clk, output led);\n  wire c;\n  ${made}\n  ${ADDER}\nendmodule\n`;
const lpf = (clk, led) => `LOCATE COMP "clk" SITE "${clk}";\nLOCATE COMP "led" SITE "${led}";\nFREQUENCY PORT "clk" 25 MHZ;\n`;
async function build(spec, text, constraints, ext, nextpnr, more = {}) {
  const files = {}, log = [];
  const r = await runFlow({ top: 'top', steps: ['synth', 'translate', 'par', 'trce'], ...spec }, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text }], ucf: constraints, ucfName: `top.${ext}`,
    yosys: yosysNode, nextpnr, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {}, ...more });
  assert.ok(r.ok, r.error);
  return { r: r.report, log, files, warnings: log.filter(l => /^WARNING/.test(l)) };
}

// each family's PLL: the clock c at mhz, not met; net: c as nextpnr names it in its own warning (aligned: the GateMate's column)
const PLLS = [
  { family: 'ice40', spec: { device: 'ice40up5k', pkg: 'sg48' }, mhz: 201.13, net: "'c'", ext: 'pcf', nextpnr: () => ({ ice40: nextpnrIce40Node() }), cons: 'set_io clk 35\nset_io led 11\nset_frequency clk 12\n',
    made: "SB_PLL40_PAD #(.FEEDBACK_PATH(\"SIMPLE\"), .DIVR(4'd0), .DIVF(7'd66), .DIVQ(3'd2), .FILTER_RANGE(3'd1)) p(.PACKAGEPIN(clk), .PLLOUTGLOBAL(c), .RESETB(1'b1), .BYPASS(1'b0));" },
  { family: 'ecp5', spec: { device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6' }, mhz: 200, net: "'$glbnet$c'", ext: 'lpf', nextpnr: () => ({ ecp5: nextpnrEcp5Node() }), cons: lpf('G2', 'B2'),
    made: "EHXPLLL #(.PLLRST_ENA(\"DISABLED\"), .CLKOP_ENABLE(\"ENABLED\"), .CLKOP_DIV(3), .CLKFB_DIV(8), .CLKI_DIV(1), .FEEDBK_PATH(\"CLKOP\")) p(.CLKI(clk), .CLKOP(c), .CLKFB(c), .RST(1'b0), .STDBY(1'b0));" },
  { family: 'gatemate', spec: { device: 'ccgm1a1', pkg: 'fbga324' }, mhz: 200, net: "'c'", ext: 'ccf', nextpnr: () => ({ gatemate: nextpnrGatemateNode() }), pll: true,
    cons: 'Net "clk" Loc = "IO_SB_A8";\nNet "led" Loc = "IO_EB_B1";\n# create_clock -name clk -period 100.000 [get_ports {clk}]\n',
    made: "CC_PLL #(.REF_CLK(\"10.0\"), .OUT_CLK(\"200.0\"), .PERF_MD(\"SPEED\")) p(.CLK_REF(clk), .CLK0(c), .USR_LOCKED_STDY_RST(1'b0), .CLK_FEEDBACK(1'b0), .USR_CLK_REF(1'b0));" },
];
for (const f of PLLS) {
  test(`#9372 ${f.family}: a PLL's clock that fails timing is not met in the log, the timing report and the summary's verdict`, { timeout: 300000 }, async () => {
    const { r, log, files, warnings } = await build({ family: f.family, ...f.spec }, design(f.made), f.cons, f.ext, f.nextpnr());
    const [c] = r.par.fmax;
    assert.deepEqual([r.par.fmax.length, c.clock, c.constraint, r.par.constraintsMet, r.timing.met, r.timing.timingErrors], [1, 'c', f.mhz, false, false, 1]);
    assert.ok(c.achieved < f.mhz);
    assert.deepEqual(warnings, [...(f.pll ? ["WARNING:Place - CI const out of range. Set to default CI = 2 for 'p'.", "WARNING:Place - CP const out of range. Set to default CP = 4 for 'p'."] : []),
      `WARNING:Place - Max frequency for clock ${f.net}: ${c.achieved.toFixed(2)} MHz (FAIL at ${f.mhz.toFixed(2)} MHz)`,
      `WARNING:Timing - the clock c reaches ${c.achieved} MHz, not the ${f.mhz} MHz of its constraint.`]);
    assert.ok(log.includes(`Clock c: ${c.achieved} MHz (NOT met, ${f.mhz} MHz asked)`));
    assert.match(log.find(l => /^Timing \(/.test(l)), /: 1 constraint\(s\) not met, minimum period /);
    assert.ok(files['open/timing.txt'].endsWith('\n1 constraint(s) not met.\n'));
  });
}

// an oscillator's clock, met: judged against its own frequency
for (const f of [
  { family: 'machxo2', spec: { device: 'lcmxo2-1200hc', pkg: 'tg100', speed: '-4' }, mhz: 2.08, ext: 'lpf', nextpnr: () => ({ machxo2: nextpnrMachxo2Node() }), cons: lpf('88', '97'), made: "OSCH #(.NOM_FREQ(\"2.08\")) o(.STDBY(1'b0), .OSC(c));" },
  { family: 'crosslinknx', spec: { device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, ext: 'pdc', nextpnr: () => ({ crosslinknx: nextpnrNexusNode() }),
    cons: 'ldc_set_location -site {E13} [get_ports {clk}]\nldc_set_location -site {L19} [get_ports {led}]\n', made: "OSCA #(.HF_CLK_DIV(\"15\"), .HF_OSC_EN(\"ENABLED\")) o(.HFOUTEN(1'b1), .HFCLKOUT(c));" },
]) {
  test(`#9372 ${f.family}: an oscillator's clock is judged against its own frequency, met`, { timeout: 300000 }, async () => {
    const { r, log, files, warnings } = await build({ family: f.family, ...f.spec }, design(f.made), f.cons, f.ext, f.nextpnr());
    const [c] = r.par.fmax;
    assert.deepEqual([r.par.fmax.length, c.clock, r.par.constraintsMet, r.timing.met, r.timing.constraints.length], [1, 'c', true, true, 1]);
    if (f.mhz) assert.equal(c.constraint, f.mhz);
    assert.ok(c.constraint > 0 && c.achieved >= c.constraint);
    assert.deepEqual(warnings, []);
    assert.ok(log.includes(`Clock c: ${c.achieved} MHz (met, ${c.constraint} MHz asked)`));
    assert.ok(files['open/timing.txt'].endsWith('\nAll constraints were met.\n'));
  });
}

test('#9373 the 7-series: a create_clock on no port is said, the clock has no constraint, the verdict none; on the port, not met', { timeout: 300000 }, async () => {
  const spec = { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, db = loadBitDbXc7(spec.part);
  const text = design('assign c = clk;');
  const xdc = port => 'set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]\nset_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports led]\n' + `create_clock -name sys -period 1.250 [get_ports {${port}}]\n`;
  const [lost, asked] = await Promise.all(['clkk', 'clk'].map(p => build(spec, text, xdc(p), 'xdc', { xc7: nextpnrXc7Node() }, { bitDb: () => db })));
  assert.deepEqual(lost.warnings, ['WARNING:Place - the clock sys (create_clock in top.xdc) is on clkk, which is no port of the design: it constrains nothing.']);
  assert.deepEqual([lost.r.timing.met, lost.r.timing.constraints, lost.r.par.fmax.map(f => f.constraint)], [null, [], [null]]);
  assert.match(lost.log.find(l => /^Clock /.test(l)), / MHz \(no constraint; nextpnr's estimate\)$/);
  assert.match(lost.log.find(l => /^Timing \(/.test(l)), /: no clock constraint, minimum period /);
  assert.ok(lost.files['open/timing.txt'].endsWith('\nNo clock constraint.\n'));
  const [c] = asked.r.par.fmax;
  assert.deepEqual([asked.r.timing.met, c.clock, c.constraint, asked.warnings.length], [false, 'c', 800, 2]);
  assert.equal(asked.warnings[1], `WARNING:Timing - the clock c reaches ${c.achieved} MHz, not the 800 MHz of its constraint (nextpnr's estimate).`);
});
