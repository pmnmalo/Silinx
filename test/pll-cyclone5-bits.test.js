// The bits of a Cyclone V PLL in the .rbf the Silinx toolchain writes (#9219's phase c): the Clocking Wizard's altera_pll
// built for the DE10-Nano, the DE1-SoC and the DE0-CV, its .rbf read back (cyclone5-pll-bits.mjs, checked against Mistral's own decompiler) and compared,
// field by field, with the settings Quartus Prime 17.0.2 chose for the same frequencies (test/fixtures/pll-intel-cases.txt)
// and with the wizard's solver (core/pll-solver-intel.js). Each output is followed from its clock's net to its lane of the
// global clock muxes, the lane's input, the PLL's counter and its division: two outputs exchanged fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MISTRAL_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';
import { readPllBits } from './cyclone5-pll-bits.mjs';
import { clockModule, clockPlanner } from '../core/clocking.js';
import { solvePll } from '../core/pll-solver-intel.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-pll-cyclone5-bits-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Quartus's settings of a case of the fixture, in the reader's shape
function quartusCase(name) {
  const line = fs.readFileSync(new URL('fixtures/pll-intel-cases.txt', import.meta.url), 'utf8').split('\n').find(l => l.startsWith(name + ' '));
  const [head, outs, settings, counters] = line.split('|').map(s => s.trim());
  const [, m, n, k, bwctrl, cpCurrent, preset, phase, vcoDiv, odd, bypass] = settings.split(/\s+/).map(Number);
  return { mhz: outs.split(/\s+/).filter((_, i) => i % 3 === 0).map(hz => hz / 1e6), plan: { m, n, k, bwctrl, cpCurrent, preset, phase, vcoDiv, odd, bypass, fractional: +head.split(/\s+/)[3],
    counters: counters.split(/\s+/).map(c => { const [, high, low, o, b, p, ph] = /:(\d+)\/(\d+)(o?)(b?)@(\d+)\.(\d+)/.exec(c); return { high: +high, low: +low, odd: +!!o, bypass: +!!b, preset: +p, phase: +ph }; }) } };
}
// the solver's plan for the board's 50 MHz, in the same shape
function solverPlan(mhz) {
  const hz = mhz.map(f => Math.round(f * 1e6)), s = solvePll(50e6, hz).solution ?? solvePll(50e6, hz, true).solution;
  return { m: s.m, n: s.n, k: s.k, bwctrl: s.bwctrl, cpCurrent: s.cpCurrent, preset: s.mLowPreset, phase: s.mPhasePreset, vcoDiv: s.vcoDiv === 1 ? 1 : 0, odd: +s.mOdd, bypass: +s.nBypass, fractional: +s.fractional,
    counters: s.outputs.map(o => ({ high: o.high, low: o.low, odd: +o.odd, bypass: +o.bypass, preset: 1, phase: 0 })) };
}
// the fields a plan's bits have (a counter's halves in 8 bits: 256 written 0)
const half = x => x & 255;
const fields = p => ({ m: { high: half((p.m + 1) >> 1), low: half(p.m >> 1), odd: p.odd, preset: p.preset, phase: p.phase },
  n: p.bypass ? { high: 0, low: 0, bypass: 1 } : { high: (p.n + 1) >> 1, low: p.n >> 1, bypass: 0 },
  k: p.k, fractional: p.fractional, vcoDiv: p.vcoDiv, bwctrl: p.bwctrl, cpCurrent: p.cpCurrent,
  counters: p.counters.map(c => ({ ...c, high: half(c.high), low: half(c.low), source: 0, on: 1 })) });

// each board's die, the FPLL its clk reaches and the global clocks' place in nextpnr-mistral's names
const BOARDS = { 'de10-nano': { die: 'sx120f', at: '0,14', gclk: /GCLK\.0\.36\.(\d)\./ }, 'de1-soc': { die: 'sx120f', at: '0,14', gclk: /GCLK\.0\.36\.(\d)\./ },
  'de0-cv': { die: 'e50f', at: '0,0', gclk: /GCLK\.0\.22\.(\d)\./ } };

// the wizard's PLL on a board, a counter on each output: the .rbf's bits, and each output's counter of the PLL
async function build(mhz, { lang = 'verilog', board = 'de10-nano' } = {}) {
  const spec = { wizard: 'clock', version: 1, name: 'clkgen', lang, family: 'cyclone5', inMHz: 50, input: 'clk_in', ibufg: false, reset: '', locked: 'locked', outputs: mhz.map((f, i) => ({ port: `c${i}`, mhz: f })) };
  await clockPlanner(spec);
  const clkgen = lang === 'vhdl' ? 'clkgen.vhd' : 'clkgen.v';
  const { dir, project } = exampleProject('blinky-fpga', MISTRAL_TARGETS.find(t => t.board === board), tmp);
  fs.rmSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, `src/${clkgen}`), clockModule(spec).code);
  fs.writeFileSync(path.join(dir, 'src/top.v'), `module top(input clk, output [7:0] led);\n  wire locked;\n${mhz.map((_, i) => `  wire c${i}; reg [4:0] r${i} = 0; always @(posedge c${i}) r${i} <= r${i} + 1;\n`).join('')}`
    + `  clkgen u (.clk_in(clk), .locked(locked)${mhz.map((_, i) => `, .c${i}(c${i})`).join('')});\n  assign led = {${Array.from({ length: 8 }, (_, i) => (7 - i < mhz.length ? `r${7 - i}[4]` : 'locked')).join(', ')}};\nendmodule\n`);
  project.files = [clkgen, 'top.v'].map(f => ({ path: 'src/' + f, lang: /vhd$/.test(f) ? 'vhdl' : 'verilog', role: 'design' }));
  project.top = 'top';
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
  assert.equal(job.status, 'ok', job.lines.slice(-20).join('\n'));
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
  const bits = readPllBits(fs.readFileSync(path.join(dir, 'build/top.rbf')), BOARDS[board].die);
  // (the net past the output's clock buffer, a single output's of its own name, its route from the global clock its mux's lane drives)
  const nets = JSON.parse(fs.readFileSync(path.join(dir, 'build/open/routed.json'), 'utf8')).modules.top.netnames;
  const counters = mhz.map((_, i) => {
    const net = nets[`u.outclk[${i}]`] ?? nets.c0, gclk = BOARDS[board].gclk.exec(net.attributes.ROUTING);
    assert.ok(gclk, `output ${i} on a global clock`);
    return bits.clockCounter(+gclk[1]);
  });
  return { bits, counters, at: BOARDS[board].at };
}

function check({ bits, counters, at }, plan) {
  assert.deepEqual(bits.plls.map(p => p.at), [at]);
  const pll = bits.plls[0], want = fields(plan);
  for (const f of ['m', 'n', 'k', 'fractional', 'vcoDiv', 'bwctrl', 'cpCurrent']) assert.deepEqual(pll[f], want[f], f);
  assert.deepEqual(counters.map(c => pll.counters[c]), want.counters);
  assert.equal(pll.counters.filter(c => c.on).length, plan.counters.length, 'no other counter on');
  // what Quartus writes with every PLL: the clock pin's dedicated input (CLKIN 0), the lock filters, the direct feedback, the
  // VCO's phases, and the unused auxiliary bandgap powered down, without which a PLL never locks on a board
  assert.deepEqual([pll.clkin, pll.lockFilter, pll.unlockFilter, pll.directFeedback, pll.phases, bits.auxBandgapOff], [4, 0x19, 2, 1, 255, 1]);
}

// (a1 pll4: an odd N, the M counter's preset and phase; g_000 pll1: N bypassed too; h_001 pll2: N even, no preset)
for (const [name, what] of [['a1 pll4', '108 MHz, N odd'], ['g_000 pll1', '148.5 MHz, fractional-N'], ['h_001 pll2', '250 MHz, N even']])
  test(`${what}: the .rbf's PLL has Quartus's settings and the solver's`, { timeout: 300000 }, async () => {
    const { mhz, plan } = quartusCase(name), built = await build(mhz);
    check(built, plan);
    check(built, solverPlan(mhz));
  });

// (nextpnr-mistral 0.4.0: the DE1-SoC's 5CSEMA5 and the DE0-CV's 5CEBA4, the same settings asked of each, integer and fractional-N)
for (const board of ['de1-soc', 'de0-cv']) for (const [name, what] of [['a1 pll4', '108 MHz, N odd'], ['g_000 pll1', '148.5 MHz, fractional-N']])
  test(`the ${board}, ${what}: the .rbf's PLL has Quartus's settings and the solver's`, { timeout: 300000 }, async () => {
    const { mhz, plan } = quartusCase(name), built = await build(mhz, { board });
    check(built, plan);
    check(built, solverPlan(mhz));
  });

test('the DE0-CV, eight outputs from clk: on the vertical and the horizontal clock muxes, each on the counter of its own division', { timeout: 300000 }, async () => {
  const mhz = [600, 300, 200, 150, 120, 100, 75, 60].map(f => f / 2), plan = solverPlan(mhz), built = await build(mhz, { board: 'de0-cv' });
  assert.equal(new Set(plan.counters.map(c => c.high + c.low)).size, 8);
  assert.equal(new Set(built.counters).size, 8);
  check(built, plan);
});

test('four outputs, a division by 512 among them: each on the counter of its own division', { timeout: 300000 }, async () => {
  const mhz = [100, 0.585938, 25, 150], plan = solverPlan(mhz), built = await build(mhz);
  assert.deepEqual(plan.counters.map(c => c.high + c.low), [3, 512, 12, 2]);
  assert.equal(new Set(built.counters).size, 4);
  check(built, plan);
});

// (phase e: the wizard's module in VHDL through the whole flow, the integer mode's three outputs and the fractional's audio clocks)
for (const [mhz, divs] of [[[25, 40, 100], [16, 10, 4]], [[22.5792, 11.2896], [18, 36]]])
  test(`the module in VHDL, ${mhz.join(', ')} MHz: the .rbf's PLL has the wizard's settings, each output its division`, { timeout: 300000 }, async () => {
    const plan = solverPlan(mhz);
    assert.deepEqual(plan.counters.map(c => c.high + c.low), divs);
    check(await build(mhz, { lang: 'vhdl' }), plan);
  });
