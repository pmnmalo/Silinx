// The simulation models of the 7-series' MMCME2_BASE and the MachXO2's / MachXO3's EHXPLLJ (#10609: packages/silinx-hdl/src/
// unisim-mmcm.js, machxo-prims.js, pll-model.js): each output's period, delay and duty cycle measured on the waveforms, from
// Verilog and from VHDL, against the formulas of the makers' guides worked out here (AMD's UG472, Tables 3-5 and 3-7; Lattice's
// FPGA-TN-02058, section 14 and MC1_DELx, MC1_PHIx); the lock, the resets, a clock that stops or changes; the exact warnings
// of what is not modelled. The toolchain's own figures for the same parameters: test/pll-models-flow.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';

const LIB = { MMCME2_BASE: 'library UNISIM; use UNISIM.VComponents.all;', EHXPLLJ: 'library machxo3l; use machxo3l.components.all;' };
const SOURCE = { MMCME2_BASE: '<silinx>/unisim.vhd', EHXPLLJ: '<silinx>/machxo.vhd' };
const HALF = 40000, T = 2 * HALF, FIRST = HALF;   // (ps: 12.5 MHz, its first rising edge)
const BOOL = /^(TRUE|FALSE)$/;
const real = (k, v) => (/_F$|PHASE$|DUTY|PERIOD|JITTER/.test(k) && !/[CF]PHASE$/.test(k) ? Number(v).toFixed(3) : String(v));

// a test bench of one instance: `params` its generics, `conns` its pins (a signal, 0 or 1), `drive` [[ps, signal, value]] of its
// inputs, the clock stopped at `stop` ps or slower from `slow` on
function bench(lang, cell, params, conns, { drive = [], stop = null, slow = null } = {}) {
  const sigs = [...new Set(Object.values(conns).filter((s) => typeof s === 'string' && s !== 'clk'))], inputs = new Set(drive.map((d) => d[1]));
  const byTime = drive.map(([t, s, v], i) => [t - (i ? drive[i - 1][0] : 0), s, v]);
  if (lang === 'verilog') {
    const ps = Object.entries(params).map(([k, v]) => `.${k}(${typeof v === 'string' ? `"${v}"` : real(k, v)})`).join(', ');
    return `\`timescale 1ps / 1ps
module tb;
  reg clk = 0;
${sigs.map((s) => (inputs.has(s) ? `  reg ${s} = 0;` : `  wire ${s};`)).join('\n')}
  always begin #((${slow ?? -1} >= 0 && $time >= ${slow ?? 0}) ? ${2 * HALF} : ${HALF}) if (!(${stop ?? -1} >= 0 && $time >= ${stop ?? 0})) clk = ~clk; end
  initial begin ${byTime.map(([d, s, v]) => `#${d} ${s} = ${v};`).join(' ')} end
  ${cell} #(${ps}) u (${Object.entries(conns).map(([p, s]) => `.${p}(${typeof s === 'string' ? s : `1'b${s}`})`).join(', ')});
endmodule
`;
  }
  const gm = Object.entries(params).map(([k, v]) => `${k} => ${typeof v === 'string' ? (BOOL.test(v) ? v : `"${v}"`) : real(k, v)}`).join(', ');
  return `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
${LIB[cell]}
entity tb is end tb;
architecture t of tb is
  signal clk : std_logic := '0';
${sigs.map((s) => `  signal ${s} : std_logic${inputs.has(s) ? " := '0'" : ''};`).join('\n')}
begin
  process begin
    ${slow === null ? '' : `if now >= ${slow} ps then wait for ${2 * HALF} ps; else`} wait for ${HALF} ps; ${slow === null ? '' : 'end if;'}
    ${stop === null ? '' : `if now >= ${stop} ps then wait; end if;`}
    clk <= not clk;
  end process;
  process begin ${byTime.map(([d, s, v]) => `wait for ${d} ps; ${s} <= '${v}';`).join(' ')} wait; end process;
  u : ${cell} generic map (${gm}) port map (${Object.entries(conns).map(([p, s]) => `${p} => ${typeof s === 'string' ? s : `'${s}'`}`).join(', ')});
end t;
`;
}
// its simulation: the rising and falling edges (ps) of a signal, the log's texts, the warnings of the check
function run(lang, cell, params, conns, until, opts) {
  const srcs = [{ path: lang === 'verilog' ? 'tb.v' : 'tb.vhd', lang, text: bench(lang, cell, params, conns, opts) }], prims = primitiveSources(srcs);
  assert.deepEqual(prims.map((s) => s.path), [SOURCE[cell]]);
  const r = simulate([...prims, ...srcs], 'tb', { until });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map((d) => d.message), [], lang);
  const edges = (n) => {
    const w = r.design.signals.find((s) => s.name.toLowerCase() === n).wave, at = (v) => w.t.filter((t, i) => w.v[i].v === v && !w.v[i].x && (i === 0 || w.v[i - 1].v !== v));
    return { rise: at(1n), fall: at(0n) };
  };
  return { edges, log: r.sim.log.map((l) => `${l.kind}: ${l.text}`) };
}
const LANGS = ['verilog', 'vhdl'];
const mod1 = (x) => ((x % 1) + 1) % 1;
// an output of `want` { period, delay (a fraction of its period after the input's edge), duty }, from the edge after the lock on
function clockIs({ rise, fall }, want, what) {
  const start = FIRST + 3 * T, near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${w} ${a}, expected ${b}`);
  const n = rise.length - 1;
  assert.ok(n >= 3, `${what}: ${rise.length} edges`);
  near((rise[n] - rise[0]) / n, want.period, want.period * 1e-5 + 2 / n, 'period');
  near(rise[0] - start, want.delay * want.period, 3, 'delay');
  const last = start + want.delay * want.period + n * want.period;   // (no error adds up)
  near(rise[n], last, 3, 'last edge');
  near(fall.find((t) => t > rise[0]) - rise[0], want.period * want.duty, 3 + want.period * 1e-3, 'high');
}

test('#10609 MMCME2_BASE: each output at CLKIN1 × CLKFBOUT_MULT_F / (DIVCLK_DIVIDE × its divider), its phase and duty cycle; the feedback\'s phase takes from every output', () => {
  const N = [0, 1, 2, 3, 4, 5, 6];
  const conns = { CLKIN1: 'clk', CLKFBIN: 'fb', CLKFBOUT: 'fb', RST: 0, PWRDWN: 0, LOCKED: 'lock', CLKFBOUTB: 'fbb', CLKOUT0B: 'b0', CLKOUT3B: 'b3', ...Object.fromEntries(N.map((n) => [`CLKOUT${n}`, `o${n}`])) };
  for (const [mult, d, div, ph, duty, fbph] of [
    [63, 1, [30, 60, 100, 1, 2, 64, 128], [0, 90, 180, 0, 0, 270, 0], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], 0],
    [50.125, 1, [8.625, 5, 10, 20, 40, 7, 3], [0, -90, 45, 360, 22.5, 120, 0], [0.5, 0.25, 0.75, 0.1, 0.9, 0.5, 0.4], 0],
    [62.5, 5, [2.125, 4, 8, 16, 32, 5, 9], [0, 0, 90, 0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], 90],
  ]) {
    const params = { CLKFBOUT_MULT_F: mult, DIVCLK_DIVIDE: d, CLKFBOUT_PHASE: fbph, CLKIN1_PERIOD: T / 1000, CLKOUT0_DIVIDE_F: div[0],
      ...Object.fromEntries(N.slice(1).map((n) => [`CLKOUT${n}_DIVIDE`, div[n]])), ...Object.fromEntries(N.flatMap((n) => [[`CLKOUT${n}_PHASE`, ph[n]], [`CLKOUT${n}_DUTY_CYCLE`, duty[n]]])) };
    for (const lang of LANGS) {
      const { edges, log } = run(lang, 'MMCME2_BASE', params, conns, 45 * T);
      assert.deepEqual(log, [], lang);
      assert.deepEqual(edges('lock').rise, [FIRST + 2 * T]);
      clockIs(edges('fb'), { period: T * d, delay: 0, duty: 0.5 }, `${lang} CLKFBOUT`);
      for (const n of N) {
        const period = (T * d * div[n]) / mult;
        clockIs(edges(`o${n}`), { period, delay: mod1(ph[n] / 360 - ((fbph / 360) * T * d) / period + 1e-9) - 1e-9, duty: duty[n] }, `${lang} × ${mult} / ${d} / ${div[n]} CLKOUT${n}`);
      }
      for (const [b, o] of [['b0', 'o0'], ['b3', 'o3'], ['fbb', 'fb']]) assert.deepEqual(edges(b).fall.filter((t) => t > 0), edges(o).rise, `${lang} ${b}`);
    }
  }
});

test('#10609 MMCME2_BASE: RST and PWRDWN stop it at once, its outputs low; LOCKED low when CLKIN1 stops or changes, until RST', () => {
  const conns = { CLKIN1: 'clk', CLKFBIN: 'fb', CLKFBOUT: 'fb', RST: 'r', PWRDWN: 'd', LOCKED: 'lock', CLKOUT0: 'o' }, params = { CLKFBOUT_MULT_F: 63, CLKOUT0_DIVIDE_F: 30, CLKIN1_PERIOD: 80 };
  for (const lang of LANGS) {
    for (const pin of ['r', 'd']) {
      const { edges, log } = run(lang, 'MMCME2_BASE', params, conns, 30 * T, { drive: [[10 * T + 100, pin, 1], [12 * T + 100, pin, 0]] });
      assert.deepEqual(log, [], lang);
      assert.deepEqual([edges('lock').rise, edges('lock').fall.filter(Boolean)], [[FIRST + 2 * T, FIRST + 14 * T], [10 * T + 100]], `${lang} ${pin}`);
      assert.deepEqual(edges('o').rise.filter((t) => t > 10 * T + 100 && t < FIRST + 15 * T), []);
    }
    const stopped = run(lang, 'MMCME2_BASE', params, conns, 40 * T, { stop: 10 * T });
    assert.deepEqual([stopped.log, stopped.edges('lock').rise.length, stopped.edges('lock').fall.filter(Boolean).length], [[], 1, 1], lang);
    const slower = run(lang, 'MMCME2_BASE', params, conns, 60 * T, { slow: 10 * T, drive: [[30 * T + 100, 'r', 1], [31 * T, 'r', 0]] });
    assert.equal(slower.edges('lock').rise.length, 2, lang);
    assert.ok(slower.edges('lock').fall.filter(Boolean)[0] <= 13 * T && slower.edges('lock').rise[1] > 31 * T, `${lang} ${JSON.stringify(slower.edges('lock'))}`);
  }
});

test('#10609 MMCME2_BASE: what is out of the guide\'s range, not modelled or fed back wrong is said, exactly', () => {
  const conns = { CLKIN1: 'clk', CLKFBIN: 'fb', CLKFBOUT: 'fb', CLKOUT0: 'o', CLKOUT4: 'o4' }, ok = { CLKFBOUT_MULT_F: 60, CLKIN1_PERIOD: 80 }, W = 'warning: MMCME2_BASE: ';
  for (const lang of LANGS) {
    const said = (p, c = conns) => run(lang, 'MMCME2_BASE', { ...ok, ...p }, c, 20 * T).log;
    assert.deepEqual(said({}), []);
    assert.deepEqual(said({ CLKFBOUT_MULT_F: 65 }), [`${W}CLKFBOUT_MULT_F is not from 2.000 to 64.000`]);
    assert.deepEqual(said({ CLKOUT0_DIVIDE_F: 1.5 }), [`${W}CLKOUT0_DIVIDE_F is not 1 nor from 2.000 to 128.000`]);
    assert.deepEqual(said({ CLKOUT3_DIVIDE: 129, CLKOUT2_DUTY_CYCLE: 1, CLKOUT5_PHASE: 400 }),
      [`${W}CLKOUT3_DIVIDE is not from 1 to 128`, `${W}CLKOUT2_DUTY_CYCLE is not from 0.01 to 0.99`, `${W}CLKOUT5_PHASE is not from -360 to 360`]);
    assert.deepEqual(said({}, { ...conns, CLKFBIN: 0 }), [`${W}its CLKFBIN has no clock: it must have its CLKFBOUT's clock, or the device's does not lock`]);
    assert.deepEqual(said({ CLKOUT0_DIVIDE_F: 10 }, { ...conns, CLKFBIN: 'o' }), [`${W}its CLKFBIN is not its CLKFBOUT's clock: the frequencies here are those with that feedback`]);
    // (CLKOUT4 through CLKOUT6's divider: 60 / (100 × 6), a tenth of CLKIN1's)
    const c = run(lang, 'MMCME2_BASE', { ...ok, CLKOUT4_CASCADE: 'TRUE', CLKOUT4_DIVIDE: 100, CLKOUT6_DIVIDE: 6 }, conns, 60 * T);
    assert.deepEqual(c.log, [`${W}the phase of a cascaded CLKOUT4 (CLKOUT4_CASCADE) is not modelled, its frequency is`]);
    clockIs(c.edges('o4'), { period: 10 * T, delay: 0, duty: 0.5 }, `${lang} cascaded`);
  }
});

test('#10609 EHXPLLJ: the fed back output at CLKI × CLKFB_DIV / CLKI_DIV, the others the VCO\'s frequency divided, each delay its CPHASE and FPHASE less the fed back one\'s', () => {
  const O = ['CLKOP', 'CLKOS', 'CLKOS2', 'CLKOS3'];
  for (const [m, n, div, cph, fph, path] of [
    [10, 21, [20, 40, 10, 5], [19, 49, 9, 4], [0, 0, 0, 0], 'CLKOP'],      // (CLKOS 10 VCO cycles of 40 after: 90°)
    [1, 3, [14, 20, 128, 1], [13, 19, 127, 0], [0, 4, 0, 0], 'CLKOP'],     // (half a VCO cycle)
    [1, 2, [8, 16, 24, 32], [7, 15, 23, 31], [0, 0, 0, 0], 'INT_OS'],
    [2, 5, [8, 8, 8, 8], [0, 0, 7, 3], [0, 0, 0, 6], 'CLKOS2'],            // (CLKOP and CLKOS a cycle early: 7 VCO cycles before)
  ]) {
    const fb = O.findIndex((x) => x.slice(3) === path.replace(/^(CLK|INT_)/, '')), vco = (T * m) / (n * div[fb]);   // (its period)
    const params = { CLKI_DIV: m, CLKFB_DIV: n, FEEDBK_PATH: path, ...Object.fromEntries(O.flatMap((x, i) => [[`${x}_DIV`, div[i]], [`${x}_CPHASE`, cph[i]], [`${x}_FPHASE`, fph[i]]])) };
    const conns = { CLKI: 'clk', CLKFB: path.startsWith('INT') ? 0 : `o${fb}`, LOCK: 'lock', INTLOCK: 'ilock', CLKINTFB: 'ifb', RST: 0, STDBY: 0, ENCLKOP: 0, ...Object.fromEntries(O.map((x, i) => [x, `o${i}`])) };
    const late = (i) => cph[i] - (div[i] - 1) + fph[i] / 8;   // (VCO cycles)
    for (const lang of LANGS) {
      const { edges, log } = run(lang, 'EHXPLLJ', params, conns, 45 * T);
      assert.deepEqual(log, [], lang);
      assert.deepEqual([edges('lock').rise, edges('ilock').rise], [[FIRST + 2 * T], [FIRST + 2 * T]]);
      O.forEach((x, i) => clockIs(edges(`o${i}`), { period: vco * div[i], delay: mod1((late(i) - late(fb)) / div[i]), duty: 0.5 }, `${lang} ${path} ${m} ${n} ${x}`));
      assert.deepEqual(edges('ifb').rise, edges(`o${fb}`).rise);
    }
  }
});

test('#10609 EHXPLLJ: a disabled output low; RST, RESETM, STDBY, RESETC and RESETD where their generic enables them, said where not; the lock back when CLKI runs again', () => {
  const params = { CLKFB_DIV: 4, CLKOP_CPHASE: 7, CLKOS_CPHASE: 7, CLKOS2_CPHASE: 7, CLKOS3_CPHASE: 7 }, conns = { CLKI: 'clk', CLKFB: 'o', CLKOP: 'o', CLKOS: 's', CLKOS2: 's2', CLKOS3: 's3', LOCK: 'lock' };
  const drive = [[10 * T + 100, 'r', 1], [12 * T + 100, 'r', 0]], during = ({ rise }) => rise.filter((t) => t > 10 * T + 100 && t < 12 * T).length;
  for (const lang of LANGS) {
    const off = run(lang, 'EHXPLLJ', { ...params, CLKOS_ENABLE: 'DISABLED' }, conns, 20 * T);
    assert.deepEqual([off.log, off.edges('s').rise, off.edges('s2').rise.length > 9], [[], [], true]);
    for (const [pin, gen, held] of [['RST', 'PLLRST_ENA', 'all'], ['RESETM', 'MRST_ENA', 'all'], ['STDBY', 'STDBY_ENABLE', 'all'], ['RESETC', 'DCRST_ENA', 's2'], ['RESETD', 'DDRST_ENA', 's3']]) {
      const on = run(lang, 'EHXPLLJ', { ...params, [gen]: 'ENABLED' }, { ...conns, [pin]: 'r' }, 30 * T, { drive });
      assert.deepEqual(on.log, [], pin);
      for (const s of ['o', 's', 's2', 's3']) assert.equal(during(on.edges(s)) === 0, held === 'all' || held === s, `${lang} ${pin} ${s}`);
      assert.equal(on.edges('lock').rise.length, held === 'all' ? 2 : 1, `${lang} ${pin}`);
      const not = run(lang, 'EHXPLLJ', params, { ...conns, [pin]: 'r' }, 30 * T, { drive });
      assert.deepEqual([not.log, not.edges('lock').rise.length], [[`warning: EHXPLLJ: its ${pin} has no effect: ${gen} is not "ENABLED"`], 1], lang);
    }
    const slower = run(lang, 'EHXPLLJ', params, conns, 60 * T, { slow: 10 * T }).edges('lock');
    assert.deepEqual([slower.rise.length, slower.fall.filter(Boolean).length], [2, 1], lang);
  }
});

test('#10609 EHXPLLJ: what is out of range, not modelled or fed back wrong is said, exactly', () => {
  const conns = { CLKI: 'clk', CLKFB: 'o', CLKOP: 'o' }, ok = { CLKFB_DIV: 4 }, W = 'warning: EHXPLLJ: ';
  const other = `${W}an output from elsewhere than its own divider (VCO_BYPASS, PREDIVIDER_MUX, OUTDIVIDER_MUX) is not modelled: each is the VCO divided by its own`;
  for (const lang of LANGS) {
    const said = (p, c = conns, o = {}) => run(lang, 'EHXPLLJ', { ...ok, ...p }, c, 20 * T, o).log;
    assert.deepEqual(said({}), []);
    assert.deepEqual(said({ CLKOS2_DIV: 200 }), [`${W}CLKOS2_DIV is not from 1 to 128`]);
    assert.deepEqual(said({ FRACN_ENABLE: 'ENABLED', FRACN_DIV: 100 }), [`${W}its fractional-N divider (FRACN_ENABLE) is not modelled: the frequencies are those of CLKFB_DIV alone`]);
    for (const p of [{ VCO_BYPASS_B0: 'ENABLED' }, { PREDIVIDER_MUXC1: 1 }, { OUTDIVIDER_MUXD2: 'REFCLK' }]) assert.deepEqual(said(p), [other]);
    assert.deepEqual(said({ CLKOS_TRIM_DELAY: 1 }), [`${W}its trims (CLKOP_TRIM_DELAY, CLKOS_TRIM_DELAY) are not modelled`]);
    assert.deepEqual(said({ PLL_USE_WB: 'ENABLED' }), [`${W}its WISHBONE port (PLL_USE_WB) is not modelled`]);
    const pulse = { drive: [[8 * T, 'x', 1], [9 * T, 'x', 0], [10 * T, 'x', 1], [11 * T, 'x', 0]] };
    assert.deepEqual(said({}, { ...conns, PHASESTEP: 'x' }, pulse), [`${W}a dynamic phase step (PHASESTEP, LOADREG) is not modelled: its outputs keep their phases`]);
    assert.deepEqual(said({}, { ...conns, ENCLKOS: 'x' }, pulse), [`${W}its clock enables (ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3) are not modelled: its outputs stay on`]);
    assert.deepEqual(said({}, { ...conns, CLKFB: 0 }), [`${W}its CLKFB has no clock: it must have the output FEEDBK_PATH names, or the device's does not lock`]);
    assert.deepEqual(said({ CLKOS_DIV: 16 }, { ...conns, CLKFB: 's', CLKOS: 's' }), [`${W}its CLKFB is not the output FEEDBK_PATH names: the frequencies here are those with that feedback`]);
  }
});
