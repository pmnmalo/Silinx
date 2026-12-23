// The Clocking Wizard's Cyclone V PLL (#9219, core/clocking-intel.js): the altera_pll's plan for the frequencies asked (the place
// and route's solver's, core/pll-solver-intel.js: VCO = reference / N x M, each output VCO / C, worked out here by hand), the
// fractional-N mode when no whole M makes them, its refusals; the module in VHDL and Verilog (the parameters Quartus Prime's IP
// generator writes for a "General" PLL, which @silinx/nextpnr-mistral parses); simulated in both languages (the outputs'
// periods, packages/silinx-hdl/src/intel-prims.js altera_pll); synthesized in both by the Silinx toolchain to a netlist that
// keeps the altera_pll with its parameters. clockManagerOf: the three boards' parts, another Cyclone V's none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planClock, clockModule, clockPlanner, readWizardSpec, projectPllClocks, ALTERA_PLL_OUTPUTS } from '../core/clocking.js';
import { clockManagerOf } from '../core/family-profile.js';
import { simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { resourcesOf } from '../packages/silinx-fpga/src/parts.js';
import { findPart, resolveBoard } from '../server/devices.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';

const SPEC = { wizard: 'clock', version: 1, name: 'clkgen', family: 'cyclone5', inMHz: 50, input: 'clk_in', ibufg: false, reset: '', locked: 'locked',
  outputs: [{ port: 'clk100', mhz: 100 }, { port: 'clk25', mhz: 25 }] };

// (the Cyclone V's planner loaded on first use: before it, planClock says so)
assert.throws(() => planClock(SPEC), /^Error: the Clocking Wizard's Cyclone V planner is not loaded: await clockPlanner\(spec\) first$/);
await clockPlanner(SPEC);

test('clockManagerOf: the altera_pll on the DE0-CV\'s, the DE1-SoC\'s and the DE10-Nano\'s parts; another Cyclone V\'s none', () => {
  for (const part of ['5ceba4', '5csema5', '5cseba6']) {
    assert.deepEqual(clockManagerOf({ family: 'cyclone5', part }), { manager: 'altera_pll', primitive: 'altera_pll', resource: 'pll', parts: /^(5ceba4|5csema5|5cseba6)$/ }, part);
  }
  // (a part of Mistral's whose PLL settings were not compared with Quartus's)
  for (const part of ['5ceba2', '5csema6']) assert.equal(clockManagerOf({ family: 'cyclone5', part }), null, part);
  assert.equal(ALTERA_PLL_OUTPUTS, 9);
});

test('the altera_pll\'s plan: one VCO for every output, the place and route\'s choice; the parameters Quartus\'s generator writes', () => {
  // 100 and 25 MHz from 50: VCO 300 MHz (50 / 2 x 12), by 3 and 12
  const p = planClock(SPEC);
  assert.deepEqual(p.errors, []);
  assert.deepEqual([p.primitive, p.vco, p.mult, p.div, p.fractional], ['altera_pll', 300, 12, 2, false]);
  assert.deepEqual(p.outputs, [
    { pin: 'outclk[0]', port: 'clk100', mhz: 100, asked: 100, period: 10, note: 'VCO / 3' },
    { pin: 'outclk[1]', port: 'clk25', mhz: 25, asked: 25, period: 40, note: 'VCO / 12' }]);
  assert.deepEqual(p.notes, ['VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz).']);
  assert.deepEqual(p.generics, [['reference_clock_frequency', '"50.0 MHz"'], ['operation_mode', '"direct"'], ['number_of_clocks', '2'],
    ['output_clock_frequency0', '"100.0 MHz"'], ['phase_shift0', '"0 ps"'], ['duty_cycle0', '50'],
    ['output_clock_frequency1', '"25.0 MHz"'], ['phase_shift1', '"0 ps"'], ['duty_cycle1', '50'],
    ['fractional_vco_multiplier', '"false"'], ['pll_type', '"General"'], ['pll_subtype', '"General"']]);
  // 12.288 MHz: the integer mode within Quartus's 500 Hz, VCO 725 MHz (50 / 2 x 29), by 59: 12.288136 MHz
  const a = planClock({ ...SPEC, outputs: [{ port: 'audio', mhz: 12.288 }] });
  assert.deepEqual([a.vco, a.mult, a.div, a.fractional], [725, 29, 2, false]);
  assert.deepEqual([a.outputs[0].mhz, a.outputs[0].note], [12.288136, 'VCO / 59']);
  assert.equal(a.generics.find(([n]) => n === 'output_clock_frequency0')[1], '"12.288 MHz"');   // (the one asked, as Quartus's)
});

test('the fractional-N mode when no whole multiplier makes the output: VGA\'s 25.175 MHz, its VCO the programmed word\'s, said', () => {
  // no integer VCO within 500 Hz of 25.175 MHz from 50 MHz; fractional-N: 50 / 1 x 8.056 = 402.8 MHz, by 16
  const p = planClock({ ...SPEC, outputs: [{ port: 'pixel', mhz: 25.175 }] });
  assert.deepEqual(p.errors, []);
  assert.deepEqual([p.fractional, p.div, p.mult, p.vco], [true, 1, 8.056, 402.8]);
  assert.deepEqual([p.outputs[0].mhz, p.outputs[0].note], [25.175, 'VCO / 16']);
  assert.equal(p.generics.find(([n]) => n === 'fractional_vco_multiplier')[1], '"true"');
  assert.deepEqual(p.notes, ['VCO: 50.000 MHz / 1 x 8.056000 = 402.800 MHz (its range 300 to 1600 MHz).',
    'Fractional-N: no whole multiplier makes these frequencies, a fractional one does.']);
});

test('#9614 the outputs the Silinx toolchain routes on the DE10-Nano: four from clk, eight from fpga_clk2_50, said; nine an error; Quartus\'s nine kept', () => {
  const pj = synthTool => ({ device: { family: 'cyclone5', part: '5cseba6', package: 'u23', speed: 'i7' }, synthTool }), board = resolveBoard('de10-nano');
  const pllClocks = projectPllClocks(pj('silinx'), board);
  assert.deepEqual(pllClocks, [{ port: 'clk', pin: 'PIN_V11', outputs: 4 }, { port: 'fpga_clk2_50', pin: 'PIN_Y13', outputs: 8 }, { port: 'fpga_clk3_50', pin: 'PIN_E11', outputs: 4 }]);
  // (Quartus's, the local server's default: no limit but the PLL's; the browser edition's the Silinx toolchain's alone)
  assert.equal(projectPllClocks(pj('quartus'), board), null);
  assert.equal(projectPllClocks(pj(undefined), board), null);
  assert.deepEqual(projectPllClocks(pj(undefined), board, { standalone: true }), pllClocks);
  assert.equal(projectPllClocks({ device: { family: 'spartan6', part: 'xc6slx16' } }, null), null);
  assert.deepEqual(projectPllClocks(pj('silinx'), null), []);
  const plan = (n, clocks) => planClock({ ...SPEC, outputs: Array.from({ length: n }, (_, i) => ({ port: `c${i}`, mhz: 25 })) }, { pllClocks: clocks });
  const vco = 'VCO: 50.000 MHz / 2 x 12 = 300.000 MHz (its range 300 to 1600 MHz).';
  assert.deepEqual([plan(4, pllClocks).errors, plan(4, pllClocks).notes], [[], [vco]]);
  for (const n of [5, 8]) {
    assert.deepEqual(plan(n, pllClocks).errors, []);
    assert.deepEqual(plan(n, pllClocks).notes, [vco, `${n} outputs: connect its input to fpga_clk2_50 (PIN_Y13); from clk (PIN_V11) the Silinx toolchain routes 4.`]);
  }
  assert.deepEqual(plan(9, pllClocks).errors, ['clkgen: 9 outputs, and the Silinx toolchain routes 8 of a PLL at most: share them between two modules, or implement the design with Intel Quartus Prime.']);
  assert.deepEqual(plan(10, pllClocks).errors, ['A PLL has 9 outputs.']);
  // (the DE1-SoC: four from clk, eight from clock2_50; the DE0-CV: eight from its clk, nothing to say)
  const on = (part, package_, speed, id) => projectPllClocks({ device: { family: 'cyclone5', part, package: package_, speed }, synthTool: 'silinx' }, resolveBoard(id));
  assert.deepEqual(plan(5, on('5csema5', 'f31', 'c6', 'de1-soc')).notes, [vco, '5 outputs: connect its input to clock2_50 (PIN_AA16); from clk (PIN_AF14) the Silinx toolchain routes 4.']);
  const cv = on('5ceba4', 'f23', 'c7', 'de0-cv');
  assert.deepEqual([plan(8, cv).errors, plan(8, cv).notes], [[], [vco]]);
  assert.deepEqual(plan(9, cv).errors, plan(9, pllClocks).errors);
  for (const clocks of [null, []]) assert.deepEqual([plan(9, clocks).errors, plan(9, clocks).notes], [[], [vco]]);
});

test('its refusals: no output, ten, above 550 MHz, a reference out of range, frequencies no VCO makes', () => {
  const errs = outputs => planClock({ ...SPEC, outputs }).errors;
  assert.deepEqual(planClock({ ...SPEC, inMHz: 0 }).errors, ['Enter the input clock frequency.']);
  assert.deepEqual(errs([]), ['Choose at least one output.']);
  assert.deepEqual(errs(Array.from({ length: 10 }, (_, i) => ({ port: `c${i}`, mhz: 25 }))), ['A PLL has 9 outputs.']);
  assert.deepEqual(errs([{ port: 'f', mhz: 600 }]), ['f (600.000 MHz) is out of the PLL\'s output range, 0.586 to 550 MHz.']);
  assert.deepEqual(errs([{ port: 'f', mhz: 0.1 }]), ['f (0.100 MHz) is out of the PLL\'s output range, 0.586 to 550 MHz.']);
  assert.deepEqual(errs([{ port: 'f' }]), ['Enter the frequency of f.']);
  assert.deepEqual(planClock({ ...SPEC, inMHz: 400 }).errors, ['The PLL\'s input (400.000 MHz) is out of its range, 5 to 320 MHz.']);
  // (two outputs no VCO of 300 to 1600 MHz makes both of within 500 Hz)
  assert.deepEqual(errs([{ port: 'a', mhz: 1.000001 }, { port: 'b', mhz: 549.9 }]),
    ['No VCO frequency (300 to 1600 MHz) makes every output within Quartus Prime\'s tolerance of the one asked: choose others near them.']);
});

test('the module in VHDL and Verilog: an altera_pll with its parameters, its outputs, the wizard\'s line read back', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const { code, plan } = clockModule({ ...SPEC, lang, reset: 'rst' });
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(readWizardSpec(code), { ...SPEC, lang, reset: 'rst' });
    if (lang === 'vhdl') {
      assert.match(code, /^library altera_lnsim;\nuse altera_lnsim\.altera_lnsim_components\.all;$/m);
      assert.match(code, /^  u_pll : altera_pll$/m);
      assert.match(code, /^      output_clock_frequency1   => "25\.0 MHz",$/m);
      assert.match(code, /^      rst    => rst,$/m);
      assert.match(code, /^  clk25 <= outclk\(1\);$/m);
    } else {
      assert.match(code, /^  altera_pll #\($/m);
      assert.match(code, /^    \.number_of_clocks          \(2\),$/m);
      assert.match(code, /^    \.locked \(locked\)$/m);
      assert.match(code, /^  assign clk100 = outclk\[0\];$/m);
    }
  }
  // no reset, no locked: rst tied low, locked open
  assert.match(clockModule({ ...SPEC, lang: 'verilog', locked: '' }).code, /\.rst    \(1'b0\),\n    \.outclk \(outclk\),\n    \.locked \(\)/);
  assert.match(clockModule({ ...SPEC, lang: 'vhdl', locked: '' }).code, /rst    => '0',\n      outclk => outclk,\n      locked => open/);
});

// a test bench of the module (50 MHz in): its outputs' rising edges' mean period (ps) after locked
function simPeriods(lang, reset = false) {
  const mod = clockModule({ ...SPEC, lang, reset: reset ? 'rst' : '' }).code;
  const tb = `\`timescale 1ps / 1ps\nmodule tb;\n  reg clk = 0, rst = ${reset ? 1 : 0}; wire a, b, lk;\n  always #10000 clk = ~clk;\n  initial #100000 rst = 0;\n`
    + `  clkgen g (.clk_in(clk), ${reset ? '.rst(rst), ' : ''}.clk100(a), .clk25(b), .locked(lk));\nendmodule\n`;
  const srcs = [{ path: lang === 'vhdl' ? 'clkgen.vhd' : 'clkgen.v', lang, text: mod }, { path: 'tb.v', lang: 'verilog', text: tb }];
  const r = simulate([...primitiveSources(srcs), ...srcs], 'tb', { until: 1000000 });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map(d => d.message), [], lang);
  assert.deepEqual(r.sim.log.map(e => e.text), [], lang);
  const sig = n => r.design.signals.find(s => s.name.toLowerCase() === n);
  const rises = (n, from = 0) => sig(n).wave.t.filter((t, i) => t > from && String(sig(n).wave.v[i].v ?? sig(n).wave.v[i]) === '1');
  const per = n => { const t = rises(n, 200000); return (t.at(-1) - t[0]) / (t.length - 1); };
  return { a: per('a'), b: per('b'), lock: rises('lk')[0] ?? null, firstA: rises('a')[0] ?? null };
}

test('the module simulated, in VHDL and in Verilog: 100 MHz and 25 MHz, locked at the input\'s third rising edge, held by rst', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const p = simPeriods(lang);
    assert.equal(p.a, 10000, lang);
    assert.equal(p.b, 40000, lang);
    assert.equal(p.lock, 50000, lang);   // (the input's rising edges at 10, 30, 50 ns)
    assert.equal(p.firstA, 50000, lang);   // (the outputs from there)
    // rst high to 100 ns: locked at the third rising edge after it (110, 130, 150 ns)
    const r = simPeriods(lang, true);
    assert.deepEqual([r.lock, r.firstA, r.a, r.b], [150000, 150000, 10000, 40000], lang);
  }
});

// an altera_pll's outputs simulated, their rising edges and the first one's falling edge, in ps (the design's own module, in a language)
function simOutputs(lang, code, ports, until = 1000000) {
  const tb = `\`timescale 1ps / 1ps\nmodule tb;\n  reg clk = 0; wire lk; wire ${ports.join(', ')};\n  always #10000 clk = ~clk;\n  clkgen g (.clk_in(clk), ${ports.map(p => `.${p}(${p})`).join(', ')}, .locked(lk));\nendmodule\n`;
  const srcs = [{ path: lang === 'vhdl' ? 'clkgen.vhd' : 'clkgen.v', lang, text: code }, { path: 'tb.v', lang: 'verilog', text: tb }];
  const r = simulate([...primitiveSources(srcs), ...srcs], 'tb', { until });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map(d => d.message), [], lang);
  assert.deepEqual(r.sim.log.map(e => e.text), [], lang);
  return ports.map(p => {
    const { t, v } = r.design.signals.find(s => s.name.toLowerCase() === p).wave, at = x => t.filter((_, i) => String(v[i].v ?? v[i]) === x);
    const up = at('1'), down = at('0').filter(x => x > up[0]);
    return { first: up[0], high: down[0] - up[0], period: (up.at(-1) - up[0]) / (up.length - 1) };
  });
}

test('#9219 25, 40 and 100 MHz from one VCO, and fractional-N\'s audio clocks, planned and simulated in VHDL and in Verilog', () => {
  // (the lowest VCO of 300 MHz or more that is a whole multiple of the three: 400 MHz = 50 / 2 x 16)
  const outs = f => f.map((mhz, i) => ({ port: `o${i}`, mhz }));
  const p = planClock({ ...SPEC, outputs: outs([25, 40, 100]) });
  assert.deepEqual([p.errors, p.vco, p.mult, p.div, p.fractional, p.outputs.map(o => [o.mhz, o.note])], [[], 400, 16, 2, false, [[25, 'VCO / 16'], [40, 'VCO / 10'], [100, 'VCO / 4']]]);
  // (44.1 kHz's clocks, 512 and 256 times it: Quartus's VCO of 406.4256 MHz, by 18 and 36)
  const a = planClock({ ...SPEC, outputs: outs([22.5792, 11.2896]) });
  assert.deepEqual([a.errors, a.fractional, a.outputs.map(o => [o.mhz, o.note])], [[], true, [[22.5792, 'VCO / 18'], [11.2896, 'VCO / 36']]]);
  for (const lang of ['vhdl', 'verilog']) for (const mhz of [[25, 40, 100], [22.5792, 11.2896]]) {
    const got = simOutputs(lang, clockModule({ ...SPEC, lang, outputs: outs(mhz) }).code, mhz.map((_, i) => `o${i}`));
    got.forEach((o, i) => {
      assert.equal(o.first, 50000, `${lang} ${mhz[i]}`);   // (every output rises with the lock)
      assert.ok(Math.abs(o.period - 1e6 / mhz[i]) < 2, `${lang} ${mhz[i]} MHz: a period of ${o.period} ps`);   // (each half cut to whole picoseconds)
    });
  }
});

test('#9219 an altera_pll written by hand: its phase shifts and duty cycles simulated, in VHDL and in Verilog', () => {
  const gen = [['reference_clock_frequency', '"50.0 MHz"'], ['number_of_clocks', '4'], ['output_clock_frequency0', '"100.0 MHz"'], ['output_clock_frequency1', '"100.0 MHz"'], ['phase_shift1', '"2500 ps"'],
    ['output_clock_frequency2', '"50.0 MHz"'], ['phase_shift2', '"5000 ps"'], ['duty_cycle2', '25'], ['output_clock_frequency3', '"50.0 MHz"'], ['phase_shift3', '"-3000 ps"']];   // (-3 ns: an SDRAM's clock, as Quartus's generator writes it)
  const code = {
    verilog: `module clkgen(input clk_in, output o0, o1, o2, o3, locked);\n  altera_pll #(${gen.map(([n, v]) => `.${n}(${v})`).join(', ')}) p (.refclk(clk_in), .rst(1'b0), .outclk({o3, o2, o1, o0}), .locked(locked));\nendmodule\n`,
    vhdl: `library ieee; use ieee.std_logic_1164.all;\nlibrary altera_lnsim; use altera_lnsim.altera_lnsim_components.all;\nentity clkgen is port (clk_in : in std_logic; o0, o1, o2, o3, locked : out std_logic); end;\narchitecture a of clkgen is\n  signal c : std_logic_vector(3 downto 0);\nbegin\n`
      + `  p : altera_pll generic map (${gen.map(([n, v]) => `${n} => ${v}`).join(', ')}) port map (refclk => clk_in, rst => '0', outclk => c, locked => locked);\n  o0 <= c(0); o1 <= c(1); o2 <= c(2); o3 <= c(3);\nend;\n`,
  };
  for (const lang of ['vhdl', 'verilog']) assert.deepEqual(simOutputs(lang, code[lang], ['o0', 'o1', 'o2', 'o3']),
    [{ first: 50000, high: 5000, period: 10000 }, { first: 52500, high: 5000, period: 10000 }, { first: 55000, high: 5000, period: 20000 }, { first: 67000, high: 10000, period: 20000 }], lang);
});

test('the module synthesized by the Silinx toolchain, in VHDL and in Verilog: the netlist keeps the altera_pll, its parameters Intel\'s names', { timeout: 120000 }, async () => {
  const top = 'module top(input clk, output reg [1:0] led);\n  wire a, b, lk;\n  clkgen g (.clk_in(clk), .clk100(a), .clk25(b), .locked(lk));\n'
    + '  reg [25:0] x = 0; reg [23:0] y = 0;\n  always @(posedge a) begin x <= x + 1; led[0] <= x[25] & lk; end\n  always @(posedge b) begin y <= y + 1; led[1] <= y[23]; end\nendmodule\n';
  for (const lang of ['vhdl', 'verilog']) {
    const srcs = [{ path: lang === 'vhdl' ? 'clkgen.vhd' : 'clkgen.v', lang, text: clockModule({ ...SPEC, lang }).code }, { path: 'top.v', lang: 'verilog', text: top }];
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => srcs, ucf: 'set_location_assignment PIN_V11 -to clk\nset_location_assignment PIN_W15 -to led[0]\nset_location_assignment PIN_AA24 -to led[1]\n',
      ucfName: 'top.qsf', yosys: yosysNode, write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    // (the part's resources, as server/open-flow.js gives them)
    const resources = resourcesOf(findPart('5cseba6'), 'u23');
    const r = await runOpenFlow({ top: 'top', family: 'cyclone5', device: '5cseba6', pkg: 'u23', speed: 'i7', steps: ['synth'], resources }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), [], lang);
    // its utilization: the PLL counted of the part's six, the global clock buffers kept (their number not known)
    const util = log.slice(log.indexOf('Device utilization (open synthesis):') + 1).filter(l => /^  Number of (PLLs|global clock buffers|IOs)/.test(l));
    assert.deepEqual(util, ['  Number of global clock buffers: 2', '  Number of PLLs: 1 out of 6 17%', '  Number of IOs: 3 out of 145 2%'], lang);
    const cells = Object.values(JSON.parse(files['open/top.json']).modules.top.cells);
    const pll = cells.filter(c => c.type === 'altera_pll');
    assert.equal(pll.length, 1, lang);
    assert.deepEqual(Object.keys(pll[0].connections).sort(), ['locked', 'outclk', 'refclk', 'rst'], lang);
    const P = pll[0].parameters;
    assert.deepEqual([P.reference_clock_frequency, P.output_clock_frequency0, P.output_clock_frequency1, P.operation_mode, P.fractional_vco_multiplier, P.pll_type, parseInt(P.number_of_clocks, 2), parseInt(P.duty_cycle0, 2)],
      ['50.0 MHz', '100.0 MHz', '25.0 MHz', 'direct', 'false', 'General', 2, 50], lang);
    // (each output on a global clock buffer of Yosys's; the input feeds the PLL alone, no buffer)
    assert.equal(cells.filter(c => c.type === 'MISTRAL_CLKBUF').length, 2, lang);
  }
});
