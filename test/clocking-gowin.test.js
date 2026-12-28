// The Clocking Wizard's GW5A PLL (#7041, core/clocking.js planPlla): the PLLA's plan for the frequencies asked (VCO = FCLKIN /
// IDIV_SEL x MDIV_SEL, CLKOUTn = VCO / ODIVn_SEL, worked out here by hand; Apicula's limits and charge pump), its refusals; the
// module in VHDL and Verilog (every ODIVn_SEL, MDIV_SEL and CLKOUTn_EN written); simulated in both languages (the outputs'
// periods, packages/silinx-hdl/src/gowin-prims.js PLLA, the frequencies gowin-clocks.js gives the timing); built in both on the
// Tang Primer 25K, each output met at its own frequency, no warning, the same routed design, its .fs Apicula 0.32's byte for
// byte (test/fixtures/gowin-pack/apicula-0.32-gw5a-25a.json primitives clkwiz). clockManagerOf: the GW5A-25A's alone.
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { planClock, clockModule, clockPlanner, readWizardSpec, PLLA_OUTPUTS } from '../core/clocking.js';
import { clockManagerOf } from '../core/family-profile.js';
import { simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { pllaFrequencies } from '../packages/silinx-fpga/src/gowin-clocks.js';
import { pllPump } from '../packages/silinx-fpga/src/fpga/gowin/pll-osc.js';
import { asApicula032 } from './gowin-fs-lib.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw5a-25a.json', import.meta.url), 'utf8')).primitives;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const SPEC = { wizard: 'clock', version: 1, name: 'clkgen', family: 'gowin', inMHz: 50, input: 'clk_in', ibufg: false, reset: '', locked: 'locked',
  outputs: [{ port: 'clk100', mhz: 100 }, { port: 'clk25', mhz: 25 }] };
const b32 = n => n.toString(2).padStart(32, '0');

// (the GW5A's planner loaded on first use: before it, planClock says so)
assert.throws(() => planClock(SPEC), /^Error: the Clocking Wizard's GW5A planner is not loaded: await clockPlanner\(spec\) first$/);
await clockPlanner(SPEC);

test('clockManagerOf: the PLLA the GW5A-25A\'s alone among the Gowin\'s parts; the Spartan-3E\'s DCM and the Spartan-6\'s PLL as before', () => {
  assert.equal(clockManagerOf({ family: 'gowin', part: 'gw5a-25a' }).primitive, 'PLLA');
  for (const part of ['gw1nr-9c', 'gw2a-18c', 'gw1nz-1']) assert.equal(clockManagerOf({ family: 'gowin', part }), null, part);
  assert.equal(clockManagerOf({ family: 'spartan3e', part: 'xc3s100e' }).primitive, 'DCM_SP');
  assert.equal(clockManagerOf({ family: 'spartan6', part: 'xc6slx16' }).primitive, 'PLL_BASE');
  assert.equal(clockManagerOf({ family: 'ice40', part: 'up5k' }), null);
  assert.equal(clockManagerOf(null), null);
});

test('the PLLA\'s plan: one VCO for every output, the fastest of the most exact, its dividers; the parameters gowin_pack needs', () => {
  // 100, 25 and 33.3: 50 MHz x 32 = 1600 MHz, by 16, 64, 48
  const p = planClock({ ...SPEC, outputs: [...SPEC.outputs, { port: 'clk33', mhz: 33.3333 }] });
  assert.deepEqual(p.errors, []);
  assert.deepEqual([p.primitive, p.vco, p.div, p.mult], ['PLLA', 1600, 1, 32]);
  assert.deepEqual(p.outputs.map(o => [o.pin, o.port, o.mhz, o.note]), [['CLKOUT0', 'clk100', 100, 'VCO / 16'], ['CLKOUT1', 'clk25', 25, 'VCO / 64'], ['CLKOUT2', 'clk33', 33.333333, 'VCO / 48']]);
  assert.deepEqual(Object.fromEntries(p.generics), {
    FCLKIN: '"50"', IDIV_SEL: '1', FBDIV_SEL: '1', MDIV_SEL: '32', ODIV0_SEL: '16', ODIV1_SEL: '64', ODIV2_SEL: '48', ODIV3_SEL: '8', ODIV4_SEL: '8', ODIV5_SEL: '8',
    ODIV6_SEL: '8', CLKOUT0_EN: '"TRUE"', CLKOUT1_EN: '"TRUE"', CLKOUT2_EN: '"TRUE"', CLKOUT3_EN: '"FALSE"', CLKOUT4_EN: '"FALSE"', CLKOUT5_EN: '"FALSE"', CLKOUT6_EN: '"FALSE"' });
  assert.deepEqual(p.notes, ['VCO: 50.000 MHz / 1 x 32 = 1600.000 MHz (its range 800 to 1600 MHz).']);
  // (75 MHz alone: the fastest VCO, 50 / 2 x 63 = 1575 MHz, by 21; 27 MHz to 74.25 MHz, HDMI's: 27 / 4 x 154 = 1039.5, by 14)
  const q = planClock({ ...SPEC, outputs: [{ port: 'a', mhz: 75 }] });
  assert.deepEqual([q.vco, q.div, q.mult, q.outputs[0].mhz], [1575, 2, 63, 75]);
  const h = planClock({ ...SPEC, inMHz: 27, outputs: [{ port: 'a', mhz: 74.25 }] });
  assert.deepEqual([h.errors, h.outputs[0].mhz], [[], 74.25]);
  assert.ok(h.vco >= 800 && h.vco <= 1600 && Math.abs(h.vco / h.mult * h.div - 27) < 1e-9);
  // the plan's frequencies the timing's (pllaFrequencies, from the parameters as Yosys writes them)
  const parms = Object.fromEntries(p.generics.map(([k, v]) => [k, /^"/.test(v) ? v.slice(1, -1) : b32(+v)]));
  assert.deepEqual(pllaFrequencies(parms), { CLKOUT0: 100, CLKOUT1: 25, CLKOUT2: 1600 / 48 });
});

test('every reference and VCO the planner reaches has gowin_pack\'s charge pump (calc_pll_pump finds a resistor for it)', () => {
  // (the planner checks none: the input 3 to 800 MHz by steps of 1 MHz, IDIV_SEL 1-64, the reference from 3.25 MHz, MDIV_SEL 2-128, the VCO 800-1600 MHz)
  let n = 0;
  for (let fin = 3; fin <= 800; fin++) for (let d = 1; d <= 64; d++) {
    const pfd = fin / d;
    if (pfd < 3.25) continue;
    for (let m = 2; m <= 128; m++) if (pfd * m >= 800 && pfd * m <= 1600) { assert.doesNotThrow(() => pllPump('GW5A-25A', pfd, pfd * m), `${fin} / ${d} x ${m}`); n++; }
  }
  assert.ok(n > 1000000, n);
});

test('the PLLA\'s refusals: its input, its outputs\' range, seven outputs at most, none at all', () => {
  const errs = s => planClock({ ...SPEC, ...s }).errors;
  assert.deepEqual(errs({ inMHz: 2 }), ['The PLL\'s input (2.000 MHz) is out of its range, 3 to 800 MHz.']);
  assert.deepEqual(errs({ inMHz: 0 }), ['Enter the input clock frequency.']);
  assert.deepEqual(errs({ outputs: [{ port: 'a', mhz: 2000 }, { port: 'b', mhz: 5 }] }),
    ['a (2000.000 MHz) is out of the PLL\'s output range, 6.25 to 1600 MHz.', 'b (5.000 MHz) is out of the PLL\'s output range, 6.25 to 1600 MHz.']);
  assert.deepEqual(errs({ outputs: [{ port: 'a' }] }), ['Enter the frequency of a.']);
  assert.deepEqual(errs({ outputs: [] }), ['Choose at least one output.']);
  assert.equal(PLLA_OUTPUTS, 7);
  assert.deepEqual(errs({ outputs: Array.from({ length: 8 }, (_, i) => ({ port: `o${i}`, mhz: 50 })) }), ['A PLL has 7 outputs.']);
});

test('the PLLA\'s module in VHDL and Verilog: Gowin\'s library, no global buffer, its spec in its header', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const { code } = clockModule({ ...SPEC, lang });
    assert.deepEqual(readWizardSpec(code), { ...SPEC, lang });
    assert.doesNotMatch(code, /BUFG|IBUFG|UNISIM/);
    if (lang === 'vhdl') {
      assert.match(code, /^library gw5a;\nuse gw5a\.components\.all;$/m);
      assert.match(code, /^      MDIV_SEL\s+=> 32,$/m);
      assert.match(code, /^      CLKOUT1\s+=> clk25,\n      CLKOUT2\s+=> open,$/m);
      assert.match(code, /^      RESET\s+=> '0',$/m);
    } else {
      assert.match(code, /^  PLLA #\($/m);
      assert.match(code, /^    \.LOCK\s+\(locked\)$/m);
    }
  }
});

// a test bench of the module (50 MHz in): its outputs' rising edges' mean period (ps) after LOCK
function simPeriods(lang) {
  const mod = clockModule({ ...SPEC, lang }).code;
  const tb = '`timescale 1ps / 1ps\nmodule tb;\n  reg clk = 0; wire a, b, lk;\n  always #10000 clk = ~clk;\n  clkgen g (.clk_in(clk), .clk100(a), .clk25(b), .locked(lk));\nendmodule\n';
  const srcs = [{ path: lang === 'vhdl' ? 'clkgen.vhd' : 'clkgen.v', lang, text: mod }, { path: 'tb.v', lang: 'verilog', text: tb }];
  const r = simulate([...primitiveSources(srcs), ...srcs], 'tb', { until: 1000000 });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map(d => d.message), [], lang);
  assert.deepEqual(r.sim.log.map(e => e.text), [], lang);
  const sig = n => r.design.signals.find(s => s.name.toLowerCase() === n);
  const rises = (n, from = 100000) => sig(n).wave.t.filter((t, i) => t > from && String(sig(n).wave.v[i].v ?? sig(n).wave.v[i]) === '1');
  const per = n => { const t = rises(n); return (t.at(-1) - t[0]) / (t.length - 1); };
  return { a: per('a'), b: per('b'), lock: rises('lk', 0)[0] ?? null };
}

test('the PLLA\'s module simulated, in VHDL and in Verilog: 100 MHz and 25 MHz, LOCK at the input\'s third rising edge', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const p = simPeriods(lang);
    assert.ok(Math.abs(p.a - 10000) <= 1, `${lang}: ${p.a}`);
    assert.ok(Math.abs(p.b - 40000) <= 1, `${lang}: ${p.b}`);
    assert.equal(p.lock, 50000, lang);   // (LOCK with the input's third rising edge: 10, 30, 50 ns)
  }
});

test('the PLLA\'s module built on the Tang Primer 25K, in VHDL and in Verilog: each output met at its own frequency, no warning, Apicula\'s .fs', { timeout: 300000 }, async () => {
  const top = 'module top(input clk, output reg [1:0] led);\n  wire a, b, lk;\n  clkgen g (.clk_in(clk), .clk100(a), .clk25(b), .locked(lk));\n'
    + '  reg [25:0] x = 0; reg [23:0] y = 0;\n  always @(posedge a) begin x <= x + 1; led[0] <= x[25] & lk; end\n  always @(posedge b) begin y <= y + 1; led[1] <= y[23]; end\nendmodule\n';
  const gowin = nextpnrGowinNode();
  for (const lang of ['vhdl', 'verilog']) {
    const srcs = [{ path: lang === 'vhdl' ? 'clkgen.vhd' : 'clkgen.v', lang, text: clockModule({ ...SPEC, lang }).code }, { path: 'top.v', lang: 'verilog', text: top }];
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => srcs, ucf: 'IO_LOC "clk" E2;\nIO_LOC "led[0]" E8;\nIO_LOC "led[1]" D7;\n', ucfName: 'top.cst',
      yosys: yosysNode, nextpnr: { gowin }, write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runOpenFlow({ top: 'top', family: 'gowin', device: 'gw5a-25a', pkg: 'mg121', speed: '-1', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['a', 100], ['b', 25]], lang);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), [], lang);
    assert.equal(sha(files['open/routed.json']), REF.clkwiz.routed, `${lang}: the routed design is not the reference's`);
    assert.equal(files['top.fs'].length, REF.clkwiz.fsBytes);
    assert.equal(sha(await asApicula032(files['top.fs'], files['open/routed.json'])), REF.clkwiz.fs, `${lang}: the .fs is not Apicula's`);
  }
});
