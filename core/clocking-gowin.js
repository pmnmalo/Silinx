// Silinx - the Clocking Wizard's GW5A PLL (#7041), loaded on first use (core/clocking.js clockPlanner: its weight out of the
// start-up, #5093).
// The Gowin GW5A-25A's (the Tang Primer 25K's): a PLLA for the frequencies asked, up to seven outputs from one VCO frequency, its
// feedback internal:
//   VCO = FCLKIN / IDIV_SEL x MDIV_SEL (FBDIV_SEL 1), CLKOUTn = VCO / ODIVn_SEL,
// as packages/silinx-fpga/src/gowin-clocks.js pllaFrequencies computes them for the timing and the simulation's model
// (packages/silinx-hdl/src/gowin-prims.js PLLA) makes them. The limits are Apicula's (gowin_pack's _permitted_freqs: the input
// 3 to 800 MHz, the VCO 800 to 1600 MHz, an output from 6.25 MHz; the reference above 3.24 MHz, where its charge pump has a
// resistor: gowin_pack's calc_pll_pump finds one for every reference and VCO reachable so, test/clocking-gowin.test.js); the
// dividers' ranges (IDIV_SEL 1-64, MDIV_SEL 2-128, ODIVn_SEL 1-128) the rPLL's and the PLL_BASE's, Gowin's datasheet not public.
// No phase (its CLKOUTn_PE_COARSE and _FINE not checked on a board), no global buffer (nextpnr routes the outputs on the clock
// network), every output's CLKOUTn_EN written (gowin_pack's default is on), every ODIVn_SEL and MDIV_SEL (gowin_pack fails
// without them).
//
// Isomorphic ES module (browser + Node), no DOM.
import { PLLA_OUTPUTS } from './clocking.js';

const round = (x, n = 6) => Math.round(x * 10 ** n) / 10 ** n;
const inRange = (x, [lo, hi]) => x >= lo - 1e-9 && x <= hi + 1e-9;
const fmt = (x, n = 3) => (Number.isFinite(x) ? x.toFixed(n) : String(x));


/** The PLLA's ranges (MHz) and its dividers'. */
const PLLA_LIMITS = { in: [3, 800], vco: [800, 1600], pfd: [3.25, 800], out: [6.25, 1600], idiv: [1, 64], mdiv: [2, 128], odiv: [1, 128] };


/** The PLLA's plan (core/clocking.js planClock's shape): spec { inMHz, outputs: [{ port, mhz }] }. */
export function planPlla(spec) {
  const errors = [], notes = [], L = PLLA_LIMITS;
  const fin = +spec.inMHz;
  const plan = { family: 'gowin', primitive: 'PLLA', generics: [], outputs: [], errors, notes, vco: null, mult: null, div: null };
  if (!(fin > 0)) { errors.push('Enter the input clock frequency.'); return plan; }
  if (!inRange(fin, L.in)) errors.push(`The PLL's input (${fmt(fin)} MHz) is out of its range, ${L.in[0]} to ${L.in[1]} MHz.`);
  const outs = (spec.outputs || []).slice(0, PLLA_OUTPUTS);
  if (!outs.length) errors.push('Choose at least one output.');
  if ((spec.outputs || []).length > PLLA_OUTPUTS) errors.push(`A PLL has ${PLLA_OUTPUTS} outputs.`);
  for (const o of outs) {
    if (!(+o.mhz > 0)) errors.push(`Enter the frequency of ${o.port || 'each output'}.`);
    else if (!inRange(+o.mhz, L.out)) errors.push(`${o.port} (${fmt(+o.mhz)} MHz) is out of the PLL's output range, ${L.out[0]} to ${L.out[1]} MHz.`);
  }
  if (errors.length) return plan;
  // the VCO with the smallest error over every output (the largest relative error, then their sum), then the fastest VCO,
  // then the smallest IDIV_SEL (as the Spartan-6's PLL_BASE's, core/clocking.js)
  let best = null;
  for (let d = L.idiv[0]; d <= L.idiv[1]; d++) {
    const pfd = fin / d;
    if (!inRange(pfd, L.pfd)) continue;
    for (let m = L.mdiv[0]; m <= L.mdiv[1]; m++) {
      const vco = pfd * m;
      if (!inRange(vco, L.vco)) continue;
      let worst = 0, sum = 0;
      const divs = [];
      for (const o of outs) {
        let k = Math.min(L.odiv[1], Math.max(L.odiv[0], Math.round(vco / +o.mhz)));
        while (vco / k > L.out[1] + 1e-9 && k < L.odiv[1]) k++;
        while (vco / k < L.out[0] - 1e-9 && k > L.odiv[0]) k--;
        const e = Math.abs(vco / k - +o.mhz) / +o.mhz;
        worst = Math.max(worst, e); sum += e; divs.push(k);
      }
      const key = [round(worst, 9), round(sum, 9), -round(vco, 9), d];
      const i = best ? key.findIndex((x, j) => x !== best.key[j]) : -1;
      if (!best || (i >= 0 && key[i] < best.key[i])) best = { key, m, d, vco, divs };
    }
  }
  if (!best) { errors.push(`No VCO frequency (${L.vco[0]} to ${L.vco[1]} MHz) can be made from ${fmt(fin)} MHz.`); return plan; }
  Object.assign(plan, { vco: round(best.vco), mult: best.m, div: best.d });
  const g = plan.generics;
  g.push(['FCLKIN', `"${round(fin, 3)}"`], ['IDIV_SEL', String(best.d)], ['FBDIV_SEL', '1'], ['MDIV_SEL', String(best.m)]);
  for (let i = 0; i < PLLA_OUTPUTS; i++) g.push([`ODIV${i}_SEL`, String(outs[i] ? best.divs[i] : 8)]);
  for (let i = 0; i < PLLA_OUTPUTS; i++) g.push([`CLKOUT${i}_EN`, outs[i] ? '"TRUE"' : '"FALSE"']);
  outs.forEach((o, i) => {
    const k = best.divs[i], mhz = round(best.vco / k);
    plan.outputs.push({ pin: `CLKOUT${i}`, port: o.port, mhz, asked: +o.mhz, period: round(1000 / mhz, 3), note: `VCO / ${k}` });
  });
  notes.push(`VCO: ${fmt(fin)} MHz / ${best.d} x ${best.m} = ${fmt(best.vco)} MHz (its range ${L.vco[0]} to ${L.vco[1]} MHz).`);
  return plan;
}

// the comment block of the module
function describePlla(spec, plan, c) {
  const fin = +spec.inMHz;
  return [
    `${c} Clocking Wizard (Silinx): a PLLA of the Gowin GW5A, its outputs on the clock network.`,
    `${c} Do not edit: the module is generated from the line above; open it from the Design pane to change it.`,
    `${c}`,
    `${c}   ${spec.input.padEnd(12)} ${fmt(fin).padStart(9)} MHz (${fmt(1000 / fin)} ns)  the input`,
    ...plan.outputs.map(o => `${c}   ${o.port.padEnd(12)} ${fmt(o.mhz).padStart(9)} MHz (${fmt(o.period)} ns)  ${o.pin}: ${o.note}${Math.abs(o.asked - o.mhz) > 1e-6 ? `; asked ${fmt(o.asked)} MHz` : ''}`),
    ...(spec.locked ? [`${c}   ${spec.locked.padEnd(12)} 1 when the outputs are stable (LOCK)`] : []),
    ...(spec.reset ? [`${c}   ${spec.reset.padEnd(12)} 1 resets the PLL (RESET)`] : []),
    ...plan.notes.map(n => `${c} ${n}`),
    `${c} The input's clock constraint (CST) gives each output its own for the timing.`,
  ];
}

// the PLLA's ports: [pin, signal | null (open) | constant]
function pllaPins(spec, plan, zero) {
  const used = new Map(plan.outputs.map(o => [o.pin, o.port]));
  return [['CLKIN', spec.input], ['CLKFB', zero], ['RESET', spec.reset || zero], ['PLLPWD', zero],
    ...Array.from({ length: PLLA_OUTPUTS }, (_, i) => [`CLKOUT${i}`, used.get(`CLKOUT${i}`) || null]), ['LOCK', spec.locked || null]];
}
const pllaPorts = (spec, plan, inp, out) => [inp(spec.input), ...(spec.reset ? [inp(spec.reset)] : []), ...plan.outputs.map(o => out(o.port)), ...(spec.locked ? [out(spec.locked)] : [])];

/** The module's VHDL (Gowin's library gw5a), with its header line (wizardLine). */
function gowinVhdl(spec, plan, header) {
  const p = pllaPorts(spec, plan, n => `${n} : in  std_logic`, n => `${n} : out std_logic`);
  const w = Math.max(...p.map(x => x.indexOf(':')));
  const gw = Math.max(...plan.generics.map(([n]) => n.length)), pins = pllaPins(spec, plan, "'0'"), pw = Math.max(...pins.map(([n]) => n.length));
  return [
    header, ...describePlla(spec, plan, '--'),
    'library IEEE;', 'use IEEE.STD_LOGIC_1164.ALL;', 'library gw5a;', 'use gw5a.components.all;', '',
    `entity ${spec.name} is`,
    `  port (${p.map(x => { const [n, t] = x.split(/ : /); return `${n.padEnd(w)} : ${t}`; }).join(';\n        ')});`,
    `end ${spec.name};`, '',
    `architecture gowin of ${spec.name} is`, 'begin',
    '  u_pll : PLLA', '    generic map (',
    plan.generics.map(([n, v]) => `      ${n.padEnd(gw)} => ${v}`).join(',\n'),
    '    )', '    port map (',
    pins.map(([n, v]) => `      ${n.padEnd(pw)} => ${v ?? 'open'}`).join(',\n'),
    '    );', 'end gowin;', '',
  ].join('\n');
}

/** The module's Verilog, with its header line. */
function gowinVerilog(spec, plan, header) {
  const gw = Math.max(...plan.generics.map(([n]) => n.length)), pins = pllaPins(spec, plan, "1'b0"), pw = Math.max(...pins.map(([n]) => n.length));
  return [
    header, ...describePlla(spec, plan, '//'), '`timescale 1ns / 1ps', '',
    `module ${spec.name} (`, `  ${pllaPorts(spec, plan, n => `input  wire ${n}`, n => `output wire ${n}`).join(',\n  ')}`, ');', '',
    '  PLLA #(', plan.generics.map(([n, v]) => `    .${n.padEnd(gw)} (${v})`).join(',\n'), '  ) u_pll (',
    pins.map(([n, v]) => `    .${n.padEnd(pw)} (${v ?? ''})`).join(',\n'), '  );', '', 'endmodule', '',
  ].join('\n');
}

/** The PLLA's module (its plan's), VHDL or Verilog as spec.lang, its header line given. */
export const pllaModule = (spec, plan, header) => (spec.lang === 'verilog' ? gowinVerilog : gowinVhdl)(spec, plan, header);
