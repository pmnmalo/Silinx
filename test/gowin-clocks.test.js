// The Gowin's clocks at their own frequencies (#3488, packages/silinx-fpga/src/gowin-clocks.js): each rPLL output's and the
// oscillator's from their parameters (UG286's formulas, computed here by hand), written as the SDC nextpnr-himbaechel-gowin
// checks them against; nextpnr's report read back with each clock's own constraint, or none. Through the flow: a PLL clock
// faster than the design runs fails Place & Route, naming it; a design with no clock in its CST has its clock reported with
// no constraint (not nextpnr's 12 MHz). The PLL designs met, the oscillator's: test/gowin-pll-osc.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pllFrequencies, oscFrequency, gowinClocks } from '../packages/silinx-fpga/src/gowin-clocks.js';
import { gowinFmax } from '../packages/silinx-fpga/src/open-flow-gowin.js';
import { runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { IOLOGIC } from './fixtures/gowin-pack/designs.mjs';

const b32 = n => n.toString(2).padStart(32, '0');   // (Yosys's integer parameters)

test('an rPLL\'s outputs: CLKOUT = CLKOUTP = FCLKIN*(FBDIV+1)/(IDIV+1), CLKOUTD by SDIV, CLKOUTD3 by 3, from their sources; bypassed: FCLKIN', () => {
  // 27 MHz * 2 = 54 MHz; CLKOUTD by 2 (its default), CLKOUTD3 by 3
  assert.deepEqual(pllFrequencies({ FCLKIN: '27', IDIV_SEL: b32(0), FBDIV_SEL: b32(1), ODIV_SEL: b32(8) }, 'GW1N-9C'), { CLKOUT: 54, CLKOUTP: 54, CLKOUTD: 27, CLKOUTD3: 18 });
  // 27 * 10 / 3 = 90 MHz, CLKOUTD by 6
  assert.deepEqual(pllFrequencies({ FCLKIN: '27', IDIV_SEL: b32(2), FBDIV_SEL: b32(9), DYN_SDIV_SEL: b32(6) }, 'GW1N-9C'), { CLKOUT: 90, CLKOUTP: 90, CLKOUTD: 15, CLKOUTD3: 30 });
  // CLKOUTP bypassed (27 MHz), CLKOUTD and CLKOUTD3 from it
  assert.deepEqual(pllFrequencies({ FCLKIN: '27', FBDIV_SEL: b32(3), CLKOUTP_BYPASS: 'true', CLKOUTD_SRC: 'CLKOUTP', CLKOUTD3_SRC: 'CLKOUTP', DYN_SDIV_SEL: b32(4) }, 'GW1N-9C'),
    { CLKOUT: 108, CLKOUTP: 27, CLKOUTD: 6.75, CLKOUTD3: 9 });
  // CLKOUT and CLKOUTD bypassed; Yosys's string of 0s and 1s with its space ("100 ")
  assert.deepEqual(pllFrequencies({ FCLKIN: '100 ', IDIV_SEL: b32(3), FBDIV_SEL: b32(11), CLKOUT_BYPASS: 'TRUE', CLKOUTD_BYPASS: 'true' }, 'GW1N-9C'), { CLKOUT: 100, CLKOUTP: 300, CLKOUTD: 100, CLKOUTD3: 100 / 3 });
  // the defaults (FCLKIN 100 MHz, the dividers by 1, SDIV 2); an input frequency out of its range taken as 100 MHz, as gowin_pack does
  assert.deepEqual(pllFrequencies({}, 'GW1N-9C'), { CLKOUT: 100, CLKOUTP: 100, CLKOUTD: 50, CLKOUTD3: 100 / 3 });
  assert.equal(pllFrequencies({ FCLKIN: '2', FBDIV_SEL: b32(1) }, 'GW1N-9C').CLKOUT, 200);
  assert.equal(pllFrequencies({ FCLKIN: '450', FBDIV_SEL: b32(1) }, 'GW1N-9C').CLKOUT, 200);
  // dividers dynamic: not known
  for (const k of ['DYN_IDIV_SEL', 'DYN_FBDIV_SEL', 'DYN_ODIV_SEL']) assert.equal(pllFrequencies({ FCLKIN: '27', [k]: 'true' }, 'GW1N-9C'), null);
});

test('the oscillator: 250 MHz / FREQ_DIV (210 MHz on the GW1N-4s), 100 by default; the other oscillators not known', () => {
  assert.equal(oscFrequency('OSC', { FREQ_DIV: b32(10) }, 'GW1N-9C'), 25);
  assert.equal(oscFrequency('OSC', { FREQ_DIV: b32(128) }, 'GW1N-9C'), 1.953125);
  assert.equal(oscFrequency('OSC', {}, 'GW1N-9C'), 2.5);
  assert.equal(oscFrequency('OSC', { FREQ_DIV: b32(10) }, 'GW1N-4'), 21);
  assert.equal(oscFrequency('OSCZ', { FREQ_DIV: b32(10) }, 'GW1NZ-1'), null);
});

test('the SDC: the CST\'s clocks on their ports, then each rPLL\'s and oscillator\'s connected outputs on their pins', () => {
  const netlist = { modules: { top: { cells: {
    u: { type: 'rPLL', parameters: { FCLKIN: '27', FBDIV_SEL: b32(1) }, connections: { CLKIN: [2], CLKOUT: [5], CLKOUTP: [], CLKOUTD: ['x'], LOCK: [7] } },
    'sub.o': { type: 'OSC', parameters: { FREQ_DIV: b32(10) }, connections: { OSCOUT: [9] } },
    d: { type: 'rPLL', parameters: { DYN_IDIV_SEL: 'true' }, connections: { CLKOUT: [11] } },
    w: { type: 'OSCZ', parameters: {}, connections: { OSCOUT: [12] } },
    l: { type: 'LUT4', parameters: {}, connections: { F: [13] } },
  } } } };
  const r = gowinClocks(JSON.stringify(netlist), 'top', 'GW1N-9C', [{ net: 'clk', period: 37.037 }]);
  assert.deepEqual(r.clocks.map(c => [c.name, +c.mhz.toFixed(3)]), [['clk', 27], ['u/CLKOUT', 54], ['sub.o/OSCOUT', 25]]);
  assert.equal(r.sdc, 'create_clock -period 37.037000 [get_ports {clk}]\ncreate_clock -period 18.518519 [get_pins {u/CLKOUT}]\ncreate_clock -period 40.000000 [get_pins {sub.o/OSCOUT}]\n');
  assert.deepEqual(gowinClocks(netlist, 'top', 'GW1N-9C').clocks.length, 2);
  assert.deepEqual(gowinClocks({ modules: { top: { cells: {} } } }, 'top', 'GW1N-9C'), { clocks: [], sdc: '' });
});

test('#7133 a CLKDIV\'s output: its HCLKIN\'s clock (a PLL\'s, the CST\'s through its IBUF, a DHCEN\'s) / DIV_MODE (2 by default, 3.5…), a CLKDIV2\'s by 2, chained; an input with no clock or an unknown ratio: none', () => {
  const netlist = { modules: { top: { ports: { clk: { direction: 'input', bits: [2] } }, cells: {
    pll: { type: 'rPLL', parameters: { FCLKIN: '27', FBDIV_SEL: b32(3) }, connections: { CLKIN: [3], CLKOUT: [5] } },
    ib: { type: 'IBUF', parameters: {}, connections: { I: [2], O: [3] } },
    // (declared before the DHCEN its input passes through)
    d35: { type: 'CLKDIV', parameters: { DIV_MODE: '3.5' }, connections: { HCLKIN: [21], RESETN: [1], CALIB: ['0'], CLKOUT: [22] } },
    en: { type: 'DHCEN', parameters: {}, connections: { CLKIN: [5], CE: [7], CLKOUT: [21] } },
    d4: { type: 'CLKDIV', parameters: { DIV_MODE: '4' }, connections: { HCLKIN: [5], CLKOUT: [6] } },
    dflt: { type: 'CLKDIV', parameters: {}, connections: { HCLKIN: [3], CLKOUT: [8] } },
    h2: { type: 'CLKDIV2', parameters: {}, connections: { HCLKIN: [5], CLKOUT: [9] } },
    d8: { type: 'CLKDIV', parameters: { DIV_MODE: '8' }, connections: { HCLKIN: [9], CLKOUT: [10] } },
    odd: { type: 'CLKDIV', parameters: { DIV_MODE: '6' }, connections: { HCLKIN: [5], CLKOUT: [11] } },
    free: { type: 'CLKDIV', parameters: { DIV_MODE: '2' }, connections: { HCLKIN: [30], CLKOUT: [12] } },
  } } } };
  const r = gowinClocks(netlist, 'top', 'GW1N-9C', [{ net: 'clk', period: 37.037 }]);
  assert.deepEqual(r.clocks.map(c => [c.name, +c.mhz.toFixed(3)]), [['clk', 27], ['pll/CLKOUT', 108], ['ib/O', 27], ['en/CLKOUT', 108], ['d4/CLKOUT', 27], ['dflt/CLKOUT', 13.5], ['h2/CLKOUT', 54], ['d8/CLKOUT', 6.75], ['d35/CLKOUT', 30.857]]);
  assert.match(r.sdc, /^create_clock -period 37\.037000 \[get_ports \{clk\}\]\ncreate_clock -period 9\.259259 \[get_pins \{pll\/CLKOUT\}\]\ncreate_clock -period 37\.037000 \[get_pins \{ib\/O\}\]\ncreate_clock -period 9\.259259 \[get_pins \{en\/CLKOUT\}\]\ncreate_clock -period 37\.037037 \[get_pins \{d4\/CLKOUT\}\]\n/);
  // (no CST clock: the PLL's still known, the divider of the port's input not)
  assert.deepEqual(gowinClocks(netlist, 'top', 'GW1N-9C').clocks.map(c => c.name), ['pll/CLKOUT', 'en/CLKOUT', 'd4/CLKOUT', 'h2/CLKOUT', 'd8/CLKOUT', 'd35/CLKOUT']);
});

test('#9929 a CST clock past its buffers: its IBUF\'s and its BUFG\'s outputs constrained too, each port\'s and each bus bit\'s at its own period', () => {
  const buf = (type, i, o) => ({ type, parameters: {}, connections: { I: [i], O: [o] } });
  const netlist = { modules: { top: { ports: { clk: { direction: 'input', bits: [2] }, ck: { direction: 'input', bits: [3, 4] } }, cells: {
    g: buf('BUFG', 5, 6), clk_IBUF_I: buf('IBUF', 2, 5), ck_IBUF_I: buf('IBUF', 4, 7), ck_IBUF_I_1: buf('IBUF', 3, 8),
  } } } };
  const r = gowinClocks(netlist, 'top', 'GW1N-9C', [{ net: 'clk', period: 40 }, { net: 'ck[1]', period: 2.5 }]);
  assert.equal(r.sdc, 'create_clock -period 40.000000 [get_ports {clk}]\ncreate_clock -period 2.500000 [get_ports {ck[1]}]\ncreate_clock -period 40.000000 [get_pins {clk_IBUF_I/O}]\n'
    + 'create_clock -period 2.500000 [get_pins {ck_IBUF_I/O}]\ncreate_clock -period 40.000000 [get_pins {g/O}]\n');
  // (ck[0], with no clock of its own: none)
  assert.ok(!r.clocks.some(c => /ck_IBUF_I_1/.test(c.name)));
});

test('nextpnr\'s report read back: a clock it constrained, by its net (or its input buffer\'s), at its constraint; another with none', () => {
  const r = { fmax: { clk_IBUF_I_O: { achieved: 250.123, constraint: 27 }, fast: { achieved: 245.5, constraint: 54.0015 }, x: { achieved: 200, constraint: 12 }, y: { achieved: 100, constraint: 30 } } };
  const lines = ['Info: constraining clock net \'clk\' to 27.00 MHz', 'Info: constraining clock net \'fast\' to 54.00 MHz', 'Info: Derived frequency constraint of 30.0 MHz for net y'];
  assert.deepEqual(gowinFmax(r, lines), [{ clock: 'clk', achieved: 250.12, constraint: 27 }, { clock: 'fast', achieved: 245.5, constraint: 54 },
    { clock: 'x', achieved: 200, constraint: null }, { clock: 'y', achieved: 100, constraint: 30 }]);
  assert.deepEqual(gowinFmax({}, []), []);
});

const gowin = nextpnrGowinNode();
// (the VHDL through Silinx's HDL front end)
async function build(top, text, cst, lang = 'verilog', steps = ['synth', 'translate', 'par']) {
  const log = [], files = {};
  const io = { log: l => log.push(l), sources: () => [{ path: `${top}.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text }], ucf: cst, ucfName: `${top}.cst`,
    yosys: yosysNode, nextpnr: { gowin }, write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
  const r = await (lang === 'vhdl' ? runOpenFlow : runFlow)({ top, family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', steps }, io);
  return { r, log, files, io };
}
const PORTS = '.RESET(1\'b0), .RESET_P(1\'b0), .CLKFB(1\'b0), .FBDSEL(6\'b0), .IDSEL(6\'b0), .ODSEL(6\'b0), .PSDA(4\'b0), .DUTYDA(4\'b0), .FDLY(4\'b0)';
const PINS = 'IO_LOC "clk" 52;\nIO_LOC "led[0]" 10;\nIO_LOC "led[1]" 11;\n';
const warnings = log => log.filter(l => /warning/i.test(l));

test('a PLL clock faster than the design runs: checked at its own frequency (378 MHz), not the input\'s 27 MHz; not met, warned (#2300: no failure)', { timeout: 300000 }, async () => {
  const text = `module fastpll(input clk, output reg [1:0] led);\n  wire fast, lock;\n  rPLL #(.FCLKIN("27"), .IDIV_SEL(0), .FBDIV_SEL(13), .ODIV_SEL(2), .DEVICE("GW1NR-9C")) u (.CLKIN(clk), .CLKOUT(fast), .LOCK(lock), ${PORTS});\n`
    + '  reg [31:0] c = 0;\n  always @(posedge fast) begin c <= c + 1; led <= {lock, c[31]}; end\nendmodule\n';
  const { r, log } = await build('fastpll', text, `${PINS}// create_clock -name clk -period 37.037 [get_ports {clk}]\n`);
  // (placed and routed again, allowed to fail: nextpnr's own warning, its period in picoseconds: 378.07 MHz; the Design Summary's
  // timing not met)
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /ERROR/.test(l)), []);
  assert.deepEqual(warnings(log).map(l => l.replace(/[\d.]+ MHz \(/, 'N MHz (')), ['WARNING:Place - Max frequency for clock \'fast\': N MHz (FAIL at 378.07 MHz)']);
  assert.deepEqual([r.report.timing.met, r.report.timing.constraints.map(c => [c.name, c.timingErrors])], [false, [['clock fast', 1]]]);
});

test('no clock in the CST: the design\'s clock reported with no constraint (not nextpnr\'s 12 MHz); no warnings', { timeout: 300000 }, async () => {
  const text = 'module free(input clk, output reg [1:0] led);\n  reg [24:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[24:23]; end\nendmodule\n';
  const { r, log } = await build('free', text, PINS);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', null]]);
  assert.equal(r.report.par.constraintsMet, true);
  assert.match(log.find(l => /^Clock /.test(l)), /^Clock clk: [\d.]+ MHz \(no constraint\)$/);
  assert.deepEqual(warnings(log), []);
});

test('#7133 a serialiser\'s parallel clock, its CLKDIV\'s output, checked at its own frequency: the PLL\'s 108 MHz by 4, 27 MHz (OSER8), by 3.5 (OVIDEO); no warnings', { timeout: 300000 }, async () => {
  for (const [name, mhz] of [['oser8', 27], ['ovideo', 108 / 3.5]]) {
    const d = IOLOGIC[name];
    const { r, log } = await build(name, d.text, d.cst);
    assert.ok(r.ok, r.error);
    assert.deepEqual(r.report.par.fmax.filter(f => /pclk|div/.test(f.clock)).map(f => [f.clock, +f.constraint.toFixed(2)]), [['pclk', +mhz.toFixed(2)]], JSON.stringify(r.report.par.fmax));
    assert.doesNotMatch(log.join('\n'), /no constraint/);
    assert.deepEqual(warnings(log), d.warnings || []);
  }
});

// two counters of eight bits, each on its own port's clock
const TWO = {
  verilog: 'module two(input clk, input clk2, output reg a, output reg b);\n  reg [7:0] x = 0, y = 0;\n  always @(posedge clk) begin x <= x + 1; a <= x[7]; end\n  always @(posedge clk2) begin y <= y + 1; b <= y[7]; end\nendmodule\n',
  vhdl: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity two is port (clk, clk2 : in std_logic; a, b : out std_logic); end two;
architecture rtl of two is
  signal x, y : unsigned(7 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then x <= x + 1; a <= x(7); end if; end process;
  process (clk2) begin if rising_edge(clk2) then y <= y + 1; b <= y(7); end if; end process;
end rtl;
`,
};
const twoCst = (p, q, c = 'clk', d = 'clk2') => `IO_LOC "${c}" 52;\nIO_LOC "${d}" 51;\nIO_LOC "a" 10;\nIO_LOC "b" 11;\n// create_clock -name c -period ${p} [get_ports {${c}}]\n// create_clock -name d -period ${q} [get_ports {${d}}]\n`;
const ALL = ['synth', 'translate', 'par', 'trce'];
const asked = r => Object.fromEntries(r.report.par.fmax.map(f => [f.clock, f.constraint]));
const summary = r => Object.fromEntries(r.report.timing.constraints.map(c => [c.name, [c.constraintMHz, c.timingErrors]]));
const clockLines = log => log.filter(l => /^Clock /.test(l)).map(l => l.replace(/: [\d.]+ MHz/, ': N MHz')).sort();

for (const lang of ['verilog', 'vhdl']) {
  test(`#9929 two clocks of different periods (${lang}), both orders: each judged at its own in the log, timing.txt and the Design Summary; no warnings`, { timeout: 300000 }, async () => {
    for (const [p, q] of [[40, 8], [8, 40]]) {
      const { r, log, files } = await build('two', TWO[lang], twoCst(p, q), lang, ALL);
      assert.ok(r.ok, r.error);
      const f = 1000 / p, g = 1000 / q;
      assert.deepEqual(asked(r), { clk: f, clk2: g });
      assert.deepEqual(clockLines(log), [`Clock clk2: N MHz (met, ${g} MHz asked)`, `Clock clk: N MHz (met, ${f} MHz asked)`]);
      assert.deepEqual([r.report.timing.met, summary(r)], [true, { 'clock clk': [f, 0], 'clock clk2': [g, 0] }]);
      for (const [c, mhz, ns] of [['clk', f, p], ['clk2', g, q]]) assert.match(files['open/timing.txt'], new RegExp(`^Clock ${c}: [\\d.]+ MHz \\([\\d.]+ ns\\), constraint ${mhz} MHz \\(${ns}\\.000 ns\\): met, slack `, 'm'));
      assert.deepEqual(warnings(log), []);
    }
  });
}

test('#9929 a slow clock beside one faster than the design runs: the slow one met, the fast one alone warned of, in both orders', { timeout: 300000 }, async () => {
  for (const [p, q, slow, fast] of [[40, 2, 'clk', 'clk2'], [2, 40, 'clk2', 'clk']]) {
    const { r, log } = await build('two', TWO.verilog, twoCst(p, q), 'verilog', ALL);
    assert.ok(r.ok, r.error);
    assert.deepEqual([r.report.timing.met, summary(r)], [false, { [`clock ${slow}`]: [25, 0], [`clock ${fast}`]: [500, 1] }]);
    assert.deepEqual(warnings(log).map(l => l.replace(/clock {2}/, 'clock ').replace(/[\d.]+ MHz( \(|,)/, 'N MHz$1')), [`WARNING:Place - Max frequency for clock '${fast}_IBUF_I_O': N MHz (FAIL at 500.00 MHz)`,
      `WARNING:Timing - the clock ${fast} reaches N MHz, not the 500 MHz of its constraint.`]);
  }
});

test('#9929 the clocks two bits of a bus, through a BUFG and by an alias: each at its own period, named by its port; the timing step alone names them the same; no warnings', { timeout: 300000 }, async () => {
  const body = (c, d) => `  reg [7:0] x = 0, y = 0;\n  always @(posedge ${c}) begin x <= x + 1; a <= x[7]; end\n  always @(posedge ${d}) begin y <= y + 1; b <= y[7]; end\nendmodule\n`;
  const DESIGNS = {
    bus: [`module bus(input [1:0] ck, output reg a, output reg b);\n${body('ck[0]', 'ck[1]')}`, ['ck[0]', 'ck[1]'], ['ck[0]', 'ck[1]']],
    alias: [`module alias(input clk, input clk2, output reg a, output reg b);\n  wire c = clk, d = clk2;\n${body('c', 'd')}`, ['clk', 'clk2'], ['clk', 'clk2']],
    // (a BUFG's output: a net of the design's, by its own name)
    bufs: [`module bufs(input clk, input clk2, output reg a, output reg b);\n  wire c, d;\n  BUFG g(.I(clk), .O(c));\n  BUFG h(.I(clk2), .O(d));\n${body('c', 'd')}`, ['clk', 'clk2'], ['c', 'd']],
  };
  await Promise.all(Object.entries(DESIGNS).map(async ([top, [text, [c, d], [n, m]]]) => {
    const { r, log, files, io } = await build(top, text, twoCst(40, 8, c, d), 'verilog', ALL);
    assert.ok(r.ok, r.error);
    assert.deepEqual(asked(r), { [n]: 25, [m]: 125 }, top);
    assert.deepEqual(warnings(log), []);
    const report = files['open/timing.txt'];
    delete files['open/timing.txt'];
    const again = await runFlow({ top, family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6', steps: ['trce'] }, io);
    assert.ok(again.ok, again.error);
    assert.equal(files['open/timing.txt'], report, top);
  }));
});
