// Silinx - the Clocking Wizard's Cyclone V PLL (#9219), loaded on first use (core/clocking.js clockPlanner: its weight out of the
// start-up, #5093).
// The Cyclone V's (the DE0-CV's 5CEBA4F23C7, the DE1-SoC's 5CSEMA5F31C6, the DE10-Nano's 5CSEBA6U23I7): an altera_pll, Quartus Prime's generic PLL with the parameters its IP generator
// writes for a "General" PLL, so that the same module builds in Quartus Prime and in the Silinx toolchain, whose place and
// route (@silinx/nextpnr-mistral, the first two parts since 0.4.0) puts it on an FPLL. Its plan is core/pll-solver-intel.js's, the place and route's own
// solver (Quartus Prime 17.0.2's choices): up to nine outputs from one VCO (300 to 1600 MHz), each at most 550 MHz and within
// Quartus's tolerance of the one asked (500 Hz, 100 ppm below 5 MHz), the integer mode first (a reference of 5 to 320 MHz),
// the fractional-N one when that fails (50 to 100 MHz). No phase and a 50 % duty: the place and route takes no other yet. The
// outputs on global clock buffers (Yosys's synth_intel_alm puts them, nextpnr's packer gives each its own), the outputs'
// clocks constrained by the place and route at the frequencies made.
//
// Isomorphic ES module (browser + Node), no DOM.
import { solvePll, mhzParam, INTEGER_REF_HZ, FRACTIONAL_REF_HZ, MAX_OUTPUT_HZ, VCO_HZ } from './pll-solver-intel.js';
import { ALTERA_PLL_OUTPUTS } from './clocking.js';
import { projectToolchain } from './family-profile.js';
import { boardPllClocks } from '../packages/silinx-fpga/src/parts.js';

const round = (x, n = 6) => Math.round(x * 10 ** n) / 10 ** n;
const fmt = (x, n = 3) => (Number.isFinite(x) ? x.toFixed(n) : String(x));
const toHz = mhz => Math.round(+mhz * 1e6);

/** projectPllClocks's (core/clocking.js): the board's clock pins, when the project's toolchain is Silinx's. */
export const pllClocksOf = ({ device, synthTool }, board, opts) => (projectToolchain({ device, synthTool }, opts) === 'silinx'
  ? boardPllClocks(`${device.part}${device.package}${device.speed}`.toUpperCase(), board) : null);

/** The altera_pll's plan (core/clocking.js planClock's shape): spec { inMHz, outputs: [{ port, mhz }] }. pllClocks: the board's clock
 *  pins and the outputs the Silinx toolchain routes from each (projectPllClocks), when the project is implemented with it (#9614). */
export function planAlteraPll(spec, pllClocks = null) {
  const errors = [], notes = [];
  const fin = +spec.inMHz, refHz = toHz(fin);
  const plan = { family: 'cyclone5', primitive: 'altera_pll', generics: [], outputs: [], errors, notes, vco: null, mult: null, div: null, fractional: false };
  if (!(fin > 0)) { errors.push('Enter the input clock frequency.'); return plan; }
  if (refHz < INTEGER_REF_HZ[0] || refHz > INTEGER_REF_HZ[1]) errors.push(`The PLL's input (${fmt(fin)} MHz) is out of its range, ${INTEGER_REF_HZ[0] / 1e6} to ${INTEGER_REF_HZ[1] / 1e6} MHz.`);
  const outs = (spec.outputs || []).slice(0, ALTERA_PLL_OUTPUTS);
  if (!outs.length) errors.push('Choose at least one output.');
  if ((spec.outputs || []).length > ALTERA_PLL_OUTPUTS) errors.push(`A PLL has ${ALTERA_PLL_OUTPUTS} outputs.`);
  // (Quartus Prime takes nine; the Silinx toolchain what the pin's PLLs reach the global clocks with: the module knows no pin, so
  // more than any pin of the board is an error, more than its main clock's a note, and the flow judges the pin itself)
  const most = pllClocks?.length && spec.outputs.length <= ALTERA_PLL_OUTPUTS ? Math.max(...pllClocks.map(c => c.outputs)) : null;
  if (most && outs.length > most) errors.push(`${spec.name}: ${outs.length} outputs, and the Silinx toolchain routes ${most} of a PLL at most: share them between two modules, or implement the design with Intel Quartus Prime.`);
  for (const o of outs) {
    if (!(+o.mhz > 0)) errors.push(`Enter the frequency of ${o.port || 'each output'}.`);
    else if (toHz(o.mhz) > MAX_OUTPUT_HZ || toHz(o.mhz) * 512 < VCO_HZ[0]) errors.push(`${o.port} (${fmt(+o.mhz)} MHz) is out of the PLL's output range, ${fmt(VCO_HZ[0] / 512 / 1e6)} to ${MAX_OUTPUT_HZ / 1e6} MHz.`);
  }
  if (errors.length) return plan;
  // the integer mode, else the fractional-N one (its reference 50 to 100 MHz): the place and route's solver's answer
  const hz = outs.map(o => toHz(o.mhz));
  let r = solvePll(refHz, hz, false);
  if (!r.solution && refHz >= FRACTIONAL_REF_HZ[0] && refHz <= FRACTIONAL_REF_HZ[1]) {
    const f = solvePll(refHz, hz, true);
    if (f.solution) r = f;
  }
  if (!r.solution) {
    const vco = /VCO, ([\d.]+) MHz|VCO at ([\d.]+) MHz/.exec(r.error);
    errors.push(vco ? `Quartus Prime's settings for these frequencies were not measured (the VCO at ${fmt(+(vco[1] || vco[2]))} MHz): choose others near them.`
      : `No VCO frequency (${VCO_HZ[0] / 1e6} to ${VCO_HZ[1] / 1e6} MHz) makes every output within Quartus Prime's tolerance of the one asked: choose others near them.`);
    return plan;
  }
  const s = r.solution;
  Object.assign(plan, { vco: round(s.vco / 1e6), mult: s.fractional ? round(s.m + s.k / 2 ** 32, 9) : s.m, div: s.n, fractional: s.fractional });
  const g = plan.generics;
  g.push(['reference_clock_frequency', `"${mhzParam(refHz)}"`], ['operation_mode', '"direct"'], ['number_of_clocks', String(outs.length)]);
  outs.forEach((o, i) => g.push([`output_clock_frequency${i}`, `"${mhzParam(hz[i])}"`], [`phase_shift${i}`, '"0 ps"'], [`duty_cycle${i}`, '50']));
  g.push(['fractional_vco_multiplier', s.fractional ? '"true"' : '"false"'], ['pll_type', '"General"'], ['pll_subtype', '"General"']);
  outs.forEach((o, i) => {
    const c = s.outputs[i], mhz = round(c.achieved / 1e6);
    plan.outputs.push({ pin: `outclk[${i}]`, port: o.port, mhz, asked: +o.mhz, period: round(1000 / mhz, 3), note: `VCO / ${c.c}` });
  });
  notes.push(`VCO: ${fmt(fin)} MHz / ${s.n} x ${s.fractional ? fmt(plan.mult, 6) : s.m} = ${fmt(s.vco / 1e6)} MHz (its range ${VCO_HZ[0] / 1e6} to ${VCO_HZ[1] / 1e6} MHz).`);
  if (s.fractional) notes.push('Fractional-N: no whole multiplier makes these frequencies, a fractional one does.');
  if (most && outs.length > pllClocks[0].outputs) {
    const c = pllClocks.find(x => x.outputs >= outs.length);
    notes.push(`${outs.length} outputs: connect its input to ${c.port} (${c.pin}); from ${pllClocks[0].port} (${pllClocks[0].pin}) the Silinx toolchain routes ${pllClocks[0].outputs}.`);
  }
  return plan;
}

// the comment block of the module
function describe(spec, plan, c) {
  const fin = +spec.inMHz;
  return [
    `${c} Clocking Wizard (Silinx): an altera_pll of the Cyclone V (Quartus Prime's generic PLL), its outputs on global clock buffers.`,
    `${c} Do not edit: the module is generated from the line above; open it from the Design pane to change it.`,
    `${c}`,
    `${c}   ${spec.input.padEnd(12)} ${fmt(fin).padStart(9)} MHz (${fmt(1000 / fin)} ns)  the input`,
    ...plan.outputs.map(o => `${c}   ${o.port.padEnd(12)} ${fmt(o.mhz, 6).padStart(12)} MHz (${fmt(o.period)} ns)  ${o.pin}: ${o.note}${Math.abs(o.asked - o.mhz) > 1e-6 ? `; asked ${fmt(o.asked, 6)} MHz` : ''}`),
    ...(spec.locked ? [`${c}   ${spec.locked.padEnd(12)} 1 when the outputs are stable (locked)`] : []),
    ...(spec.reset ? [`${c}   ${spec.reset.padEnd(12)} 1 resets the PLL (rst)`] : []),
    ...plan.notes.map(n => `${c} ${n}`),
    `${c} The place and route constrains each output's clock at its frequency.`,
  ];
}

const ports = (spec, plan, inp, out) => [inp(spec.input), ...(spec.reset ? [inp(spec.reset)] : []), ...plan.outputs.map(o => out(o.port)), ...(spec.locked ? [out(spec.locked)] : [])];

/** The module's VHDL (Quartus's library altera_lnsim, its component altera_pll), with its header line (wizardLine). */
function intelVhdl(spec, plan, header) {
  const p = ports(spec, plan, n => `${n} : in  std_logic`, n => `${n} : out std_logic`);
  const w = Math.max(...p.map(x => x.indexOf(':')));
  const gw = Math.max(...plan.generics.map(([n]) => n.length)), n = plan.outputs.length;
  const pins = [['refclk', spec.input], ['rst', spec.reset || "'0'"], ['outclk', 'outclk'], ['locked', spec.locked || 'open']];
  return [
    header, ...describe(spec, plan, '--'),
    'library IEEE;', 'use IEEE.STD_LOGIC_1164.ALL;', 'library altera_lnsim;', 'use altera_lnsim.altera_lnsim_components.all;', '',
    `entity ${spec.name} is`,
    `  port (${p.map(x => { const [a, t] = x.split(/ : /); return `${a.padEnd(w)} : ${t}`; }).join(';\n        ')});`,
    `end ${spec.name};`, '',
    `architecture intel of ${spec.name} is`, `  signal outclk : std_logic_vector(${n - 1} downto 0);`, 'begin',
    '  u_pll : altera_pll', '    generic map (',
    plan.generics.map(([a, v]) => `      ${a.padEnd(gw)} => ${v}`).join(',\n'),
    '    )', '    port map (',
    pins.map(([a, v]) => `      ${a.padEnd(6)} => ${v}`).join(',\n'),
    '    );',
    ...plan.outputs.map((o, i) => `  ${o.port} <= outclk(${i});`),
    'end intel;', '',
  ].join('\n');
}

/** The module's Verilog, with its header line. */
function intelVerilog(spec, plan, header) {
  const gw = Math.max(...plan.generics.map(([a]) => a.length)), n = plan.outputs.length;
  const pins = [['refclk', spec.input], ['rst', spec.reset || "1'b0"], ['outclk', 'outclk'], ['locked', spec.locked || '']];
  return [
    header, ...describe(spec, plan, '//'), '`timescale 1ns / 1ps', '',
    `module ${spec.name} (`, `  ${ports(spec, plan, a => `input  wire ${a}`, a => `output wire ${a}`).join(',\n  ')}`, ');', '',
    `  wire [${n - 1}:0] outclk;`, '',
    '  altera_pll #(', plan.generics.map(([a, v]) => `    .${a.padEnd(gw)} (${v})`).join(',\n'), '  ) u_pll (',
    pins.map(([a, v]) => `    .${a.padEnd(6)} (${v})`).join(',\n'), '  );', '',
    ...plan.outputs.map((o, i) => `  assign ${o.port} = outclk[${i}];`), '', 'endmodule', '',
  ].join('\n');
}

/** The altera_pll's module (its plan's), VHDL or Verilog as spec.lang, its header line given. */
export const alteraPllModule = (spec, plan, header) => (spec.lang === 'verilog' ? intelVerilog : intelVhdl)(spec, plan, header);
