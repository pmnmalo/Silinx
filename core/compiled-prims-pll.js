// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PLLs of the iCE40, the GateMate, the MachXO2 / MachXO3, the ECP5 and the Gowin (its rPLL; #11068) and the 7-series' MMCM in the
// compiled cycle simulator (#10609), as the DCM and the PLL_BASE (core/compiled-prims.js): each a Verilog module around a black box whose output
// clocks are a schedule of their edges in the main clock's cycles. They follow Silinx's own simulation models
// (packages/silinx-hdl/src/ice40-prims.js, gatemate-prims.js, machxo-prims.js, ecp5-prims.js, gowin-prims.js, unisim-mmcm.js), the event-driven simulator's:
// LOCKED at the reference's third rising edge; the GateMate's outputs from the third, the others' from the fourth. Not
// compiled, and said: the iCE40's feedback modes but SIMPLE and its PLLOUT_SELECTs but GENCLK, the GateMate's doubled CLK180
// and CLK270, what the EHXPLLJ's model does not model, the rPLL's dynamic dividers and phase, the pins of its dynamic phase and clock enables driven by the design.
// Isomorphic module.

// MULT / DIV: the output's frequency by the reference's, or REF and OUT, the two in MHz as text; LATE: the reference's cycles
// from the lock to the first output edge; MODEL: the primitive, for the messages; OK 0: a mode not compiled
const OUTPUTS = ['CLK0', 'CLK90', 'CLK180', 'CLK270', 'LOCKED'];
// (written with each PLL, read once)
const SILINX_PLL = `\`ifndef SILINX_PLL_BOX
\`define SILINX_PLL_BOX
(* blackbox *)
module SILINX_PLL #(parameter integer MULT = 1, parameter integer DIV = 1, parameter REF = "", parameter OUT = "", parameter integer LATE = 0, parameter integer OK = 1)
  (input CLKIN, RST, output ${OUTPUTS.join(', ')});
endmodule
\`endif
`;

const ice40 = (name, ref) => `module ${name} #(parameter FEEDBACK_PATH = "SIMPLE", parameter DELAY_ADJUSTMENT_MODE_FEEDBACK = "FIXED", parameter DELAY_ADJUSTMENT_MODE_RELATIVE = "FIXED",
    parameter SHIFTREG_DIV_MODE = 1'b0, parameter [3:0] FDA_FEEDBACK = 0, parameter [3:0] FDA_RELATIVE = 0, parameter PLLOUT_SELECT = "GENCLK",
    parameter [3:0] DIVR = 0, parameter [6:0] DIVF = 0, parameter [2:0] DIVQ = 0, parameter [2:0] FILTER_RANGE = 0, parameter ENABLE_ICEGATE = 1'b0, parameter TEST_MODE = 1'b0, parameter integer EXTERNAL_DIVIDE_FACTOR = 1)
  (output PLLOUTCORE, PLLOUTGLOBAL, LOCK, SDO, input ${ref}, RESETB, BYPASS, EXTFEEDBACK, LATCHINPUTVALUE, SDI, SCLK, input [7:0] DYNAMICDELAY);
  wire c;
  SILINX_PLL #(.MULT(DIVF + 1), .DIV((DIVR + 1) * (1 << DIVQ)), .LATE(1), .OK(FEEDBACK_PATH == "SIMPLE" && PLLOUT_SELECT == "GENCLK")) pll (.CLKIN(${ref}), .RST(~RESETB), .CLK0(c), .LOCKED(LOCK));
  assign PLLOUTCORE = BYPASS ? ${ref} : c;
  assign PLLOUTGLOBAL = BYPASS ? ${ref} : c;
  assign SDO = 1'b0;
endmodule`;

const CC_PLL = `module CC_PLL #(parameter REF_CLK = "", parameter OUT_CLK = "", parameter PERF_MD = "", parameter integer LOCK_REQ = 0, parameter integer CLK270_DOUB = 0, parameter integer CLK180_DOUB = 0,
    parameter integer LOW_JITTER = 0, parameter integer CI_FILTER_CONST = 0, parameter integer CP_FILTER_CONST = 0)
  (output CLK0, CLK90, CLK180, CLK270, CLK_REF_OUT, USR_PLL_LOCKED, USR_PLL_LOCKED_STDY, input CLK_REF, CLK_FEEDBACK, USR_CLK_REF, USR_LOCKED_STDY_RST);
  SILINX_PLL #(.REF(REF_CLK), .OUT(OUT_CLK), .OK(CLK180_DOUB == 0 && CLK270_DOUB == 0)) pll (.CLKIN(CLK_REF), .RST(1'b0), .CLK0(CLK0), .CLK90(CLK90), .CLK180(CLK180), .CLK270(CLK270), .LOCKED(USR_PLL_LOCKED));
  assign USR_PLL_LOCKED_STDY = USR_PLL_LOCKED;
  assign CLK_REF_OUT = CLK_REF;
endmodule`;

// the MMCME2_BASE: its generics the black box's
const MMCM_N = [0, 1, 2, 3, 4, 5, 6], MMCM_OUTPUTS = ['CLKFBOUT', ...MMCM_N.map((n) => `CLKOUT${n}`), 'LOCKED'];
const MMCM = [['CLKFBOUT_MULT_F', 'real', '5.0'], ['CLKFBOUT_PHASE', 'real', '0.0'], ['CLKOUT0_DIVIDE_F', 'real', '1.0'], ...MMCM_N.slice(1).map((n) => [`CLKOUT${n}_DIVIDE`, 'integer', '1']),
  ...MMCM_N.flatMap((n) => [[`CLKOUT${n}_DUTY_CYCLE`, 'real', '0.5'], [`CLKOUT${n}_PHASE`, 'real', '0.0']]), ['CLKOUT4_CASCADE', '', '"FALSE"'], ['DIVCLK_DIVIDE', 'integer', '1']];
// the EHXPLLJ: the same
const XO_OUT = ['OP', 'OS', 'OS2', 'OS3'], XO_OUTPUTS = [...XO_OUT.map((x) => `CLK${x}`), 'LOCKED'];
const XO = [['CLKI_DIV', 'integer', '1'], ['CLKFB_DIV', 'integer', '1'], ['FEEDBK_PATH', '', '"CLKOP"'],
  ...XO_OUT.flatMap((x) => [[`CLK${x}_DIV`, 'integer', '8'], [`CLK${x}_CPHASE`, 'integer', '0'], [`CLK${x}_FPHASE`, 'integer', '0']]),
  ['FRACN_ENABLE', '', '"DISABLED"'], ['PLL_USE_WB', '', '"DISABLED"'], ['CLKOP_TRIM_DELAY', 'integer', '0'], ['CLKOS_TRIM_DELAY', 'integer', '0'],
  ...['A', 'B', 'C', 'D'].flatMap((x) => [[`VCO_BYPASS_${x}0`, '', '"DISABLED"'], [`PREDIVIDER_MUX${x}1`, 'integer', '0'], [`OUTDIVIDER_MUX${x}2`, '', `"DIV${x}"`]])];
const params = (list) => list.map(([n, t, d]) => `parameter ${t ? `${t} ` : ''}${n} = ${d}`).join(', ');
const same = (list) => list.map(([n]) => `.${n}(${n})`).join(', ');
const pins = (n, w) => Array.from({ length: w }, (_, i) => `${n}${i}`).join(', ');

const MMCME2_BASE = `(* blackbox *)
module SILINX_MMCM #(${params(MMCM)}) (input CLKIN, RST, output ${MMCM_OUTPUTS.join(', ')});
endmodule
module MMCME2_BASE #(${params(MMCM)}, parameter BANDWIDTH = "OPTIMIZED", parameter real CLKIN1_PERIOD = 0.0, parameter real REF_JITTER1 = 0.01, parameter STARTUP_WAIT = "FALSE")
  (output ${MMCM_OUTPUTS.join(', ')}, CLKFBOUTB, CLKOUT0B, CLKOUT1B, CLKOUT2B, CLKOUT3B, input CLKFBIN, CLKIN1, PWRDWN, RST);
  SILINX_MMCM #(${same(MMCM)}) pll (.CLKIN(CLKIN1), .RST(RST | PWRDWN), ${MMCM_OUTPUTS.map((o) => `.${o}(${o})`).join(', ')});
  assign CLKFBOUTB = ~CLKFBOUT;
${[0, 1, 2, 3].map((n) => `  assign CLKOUT${n}B = ~CLKOUT${n};`).join('\n')}
endmodule`;

const XO_ENA = ['STDBY_ENABLE', 'PLLRST_ENA', 'MRST_ENA', 'DCRST_ENA', 'DDRST_ENA'];
const EHXPLLJ = `(* blackbox *)
module SILINX_EHXPLLJ #(${params(XO)}) (input CLKIN, RST, input [6:0] STILL, output ${XO_OUTPUTS.join(', ')});
endmodule
module EHXPLLJ #(${params(XO)}, ${[...XO_OUT.map((x) => [`CLK${x}_ENABLE`, '', '"ENABLED"']), ...[...XO_ENA, 'DPHASE_SOURCE', 'INTFB_WAKE'].map((n) => [n, '', '"DISABLED"'])].map((p) => params([p])).join(', ')},
    parameter integer FRACN_DIV = 0, parameter integer PLL_LOCK_MODE = 0, parameter CLKOP_TRIM_POL = "RISING", parameter CLKOS_TRIM_POL = "RISING")
  (output CLKOP, CLKOS, CLKOS2, CLKOS3, LOCK, INTLOCK, REFCLK, ${pins('PLLDATO', 8)}, PLLACK, DPHSRC, CLKINTFB,
   input CLKI, CLKFB, PHASESEL1, PHASESEL0, PHASEDIR, PHASESTEP, LOADREG, STDBY, PLLWAKESYNC, RST, RESETM, RESETC, RESETD, ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3,
   PLLCLK, PLLRST, PLLSTB, PLLWE, ${pins('PLLDATI', 8)}, ${pins('PLLADDR', 5)});
  wire ${XO_OUT.map((x) => `c${x}`).join(', ')};
  SILINX_EHXPLLJ #(${same(XO)}) pll (.CLKIN(CLKI), .RST((PLLRST_ENA == "ENABLED" ? RST : 1'b0) | (MRST_ENA == "ENABLED" ? RESETM : 1'b0) | (STDBY_ENABLE == "ENABLED" ? STDBY : 1'b0)),
    .STILL({PHASESTEP, LOADREG, ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3, 1'b0}), ${XO_OUT.map((x) => `.CLK${x}(c${x})`).join(', ')}, .LOCKED(LOCK));
  generate
${XO_OUT.map((x, i) => { const ena = [null, null, 'DCRST_ENA', 'DDRST_ENA'][i], rst = i === 2 ? 'RESETC' : 'RESETD';
    return `    if (CLK${x}_ENABLE != "ENABLED") assign CLK${x} = 1'b0;${ena ? ` else if (${ena} == "ENABLED") assign CLK${x} = c${x} & ~${rst};` : ''} else assign CLK${x} = c${x};`; }).join('\n')}
    if (FEEDBK_PATH == "CLKOS" || FEEDBK_PATH == "INT_OS") assign CLKINTFB = cOS; else if (FEEDBK_PATH == "CLKOS2" || FEEDBK_PATH == "INT_OS2") assign CLKINTFB = cOS2;
    else if (FEEDBK_PATH == "CLKOS3" || FEEDBK_PATH == "INT_OS3") assign CLKINTFB = cOS3; else assign CLKINTFB = cOP;
  endgenerate
  assign INTLOCK = LOCK, REFCLK = CLKI, PLLACK = 1'b0, DPHSRC = 1'b0;
  assign {${pins('PLLDATO', 8)}} = 8'd0;
endmodule`;

// the ECP5's EHXPLLL: the EHXPLLJ's box, its coarse phase counted from 0 (the EHXPLLJ's from its divider less one)
const LL = XO.filter(([n]) => !/^(FRACN|PLL_USE|VCO_BYPASS|PREDIVIDER|OUTDIVIDER)/.test(n));
const EHXPLLL = `(* blackbox *)
module SILINX_EHXPLLJ #(${params(XO)}) (input CLKIN, RST, input [6:0] STILL, output ${XO_OUTPUTS.join(', ')});
endmodule
module EHXPLLL #(${params(LL)}, ${XO_OUT.map((x) => `parameter CLK${x}_ENABLE = "${x === 'OP' ? 'EN' : 'DIS'}ABLED"`).join(', ')}, ${['A', 'B', 'C', 'D'].map((x) => `parameter OUTDIVIDER_MUX${x} = "DIV${x}"`).join(', ')},
    parameter CLKOP_TRIM_POL = "RISING", parameter CLKOS_TRIM_POL = "RISING", parameter integer PLL_LOCK_MODE = 0, parameter integer PLL_LOCK_DELAY = 200, parameter INT_LOCK_STICKY = "ENABLED",
    ${['STDBY_ENABLE', 'REFIN_RESET', 'SYNC_ENABLE', 'DPHASE_SOURCE', 'PLLRST_ENA', 'INTFB_WAKE'].map((n) => `parameter ${n} = "DISABLED"`).join(', ')})
  (output CLKOP, CLKOS, CLKOS2, CLKOS3, LOCK, INTLOCK, REFCLK, CLKINTFB,
   input CLKI, CLKFB, PHASESEL1, PHASESEL0, PHASEDIR, PHASESTEP, PHASELOADREG, STDBY, PLLWAKESYNC, RST, ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3);
  wire ${XO_OUT.map((x) => `c${x}`).join(', ')};
  SILINX_EHXPLLJ #(${LL.map(([n]) => `.${n}(${n}${/_CPHASE$/.test(n) ? ` + ${n.replace('CPHASE', 'DIV')} - 1` : ''})`).join(', ')}) pll (.CLKIN(CLKI), .RST(RST),
    .STILL({PHASESTEP, PHASELOADREG, ENCLKOP, ENCLKOS, ENCLKOS2, ENCLKOS3, STDBY}), ${XO_OUT.map((x) => `.CLK${x}(c${x})`).join(', ')}, .LOCKED(LOCK));
${XO_OUT.map((x) => `  assign CLK${x} = CLK${x}_ENABLE == "ENABLED" ? c${x} : 1'b0;`).join('\n')}
  generate
    if (FEEDBK_PATH == "CLKOS" || FEEDBK_PATH == "INT_OS") assign CLKINTFB = cOS; else if (FEEDBK_PATH == "CLKOS2" || FEEDBK_PATH == "INT_OS2") assign CLKINTFB = cOS2;
    else if (FEEDBK_PATH == "CLKOS3" || FEEDBK_PATH == "INT_OS3") assign CLKINTFB = cOS3; else assign CLKINTFB = cOP;
  endgenerate
  assign INTLOCK = LOCK, REFCLK = CLKI;
endmodule`;

// the Gowin's rPLL: its generics the black box's
const R_OUTPUTS = ['CLKOUT', 'CLKOUTP', 'CLKOUTD', 'CLKOUTD3', 'LOCKED'];
const R = [['IDIV_SEL', 'integer', '0'], ['FBDIV_SEL', 'integer', '0'], ['DYN_SDIV_SEL', 'integer', '2'], ['PSDA_SEL', '', '"0000"'], ['DUTYDA_SEL', '', '"1000"'], ['CLKOUTD_SRC', '', '"CLKOUT"'],
  ['CLKOUTD3_SRC', '', '"CLKOUT"'], ...['IDIV_SEL', 'FBDIV_SEL', 'ODIV_SEL', 'DA_EN'].map((n) => [`DYN_${n}`, '', '"false"'])];
const yes = (n) => `(${n} == "true" || ${n} == "TRUE" || ${n} == "True")`;
const rPLL = `(* blackbox *)
module SILINX_RPLL #(${params(R)}) (input CLKIN, RST, output ${R_OUTPUTS.join(', ')});
endmodule
module rPLL #(${params(R)}, parameter FCLKIN = "100.0", parameter integer ODIV_SEL = 8, parameter CLKOUT_FT_DIR = 1'b1, parameter CLKOUTP_FT_DIR = 1'b1, parameter integer CLKOUT_DLY_STEP = 0,
    parameter integer CLKOUTP_DLY_STEP = 0, parameter CLKFB_SEL = "internal", parameter CLKOUT_BYPASS = "false", parameter CLKOUTP_BYPASS = "false", parameter CLKOUTD_BYPASS = "false", parameter DEVICE = "GW1N-1")
  (output CLKOUT, LOCK, CLKOUTP, CLKOUTD, CLKOUTD3, input CLKIN, CLKFB, RESET, RESET_P, input [5:0] FBDSEL, IDSEL, ODSEL, input [3:0] PSDA, FDLY, DUTYDA);
  wire co, cp, cd;
  SILINX_RPLL #(${same(R)}) pll (.CLKIN(CLKIN), .RST(RESET | RESET_P), .CLKOUT(co), .CLKOUTP(cp), .CLKOUTD(cd), .CLKOUTD3(CLKOUTD3), .LOCKED(LOCK));
${[['CLKOUT', 'co'], ['CLKOUTP', 'cp'], ['CLKOUTD', 'cd']].map(([o, w]) => `  assign ${o} = ${yes(`${o}_BYPASS`)} ? CLKIN : ${w};`).join('\n')}
endmodule`;

/** The PLLs' Verilog, by their names, as PRIMITIVE_MODELS'. */
export const PRIMITIVE_MODELS_PLL = { ...Object.fromEntries([['SB_PLL40_CORE', ice40('SB_PLL40_CORE', 'REFERENCECLK')], ['SB_PLL40_PAD', ice40('SB_PLL40_PAD', 'PACKAGEPIN')], ['CC_PLL', CC_PLL]]
  .map(([n, v]) => [n, SILINX_PLL + v])), MMCME2_BASE, EHXPLLJ, EHXPLLL, rPLL };

const khz = (s) => Math.round(parseFloat(String(s ?? '').replace(/^"|"$/g, '')) * 1000);

const textOf = (P, k, d) => String(P[k] ?? d).replace(/^"|"$/g, '').trim().toUpperCase();
const steady = (input, name) => { if (input.pre.length || !input.s) throw new Error(`the PLL '${name}' has a clock input that is not a steady clock`); };
const wrap = (n, m) => ((n % m) + m) % m;

/** The PLLs' black boxes as CLOCK_CELLS' entries, with core/compiled-prims.js's fractions (F, add, mul) and waveforms (reg). */
export const pllCells = (tools) => [['SILINX_PLL', simplePll(tools)], ['SILINX_MMCM', mmcm(tools)], ['SILINX_EHXPLLJ', ehxpllj(tools)], ['SILINX_RPLL', rpll(tools)]];

const simplePll = ({ F, add, mul, reg, num }) => ({ kind: 'PLL', outputs: OUTPUTS, waves(P, input, name) {
  steady(input, name);
  if (!num(P, 'OK', 1)) throw new Error(`the PLL '${name}' is in a mode the compiled simulator has no model of`);
  const text = khz(P.REF) > 0 || khz(P.OUT) > 0;
  const [m, d] = text ? [khz(P.OUT), khz(P.REF)] : [num(P, 'MULT', 1), num(P, 'DIV', 1)];
  if (!(m > 0 && d > 0)) throw new Error(`the PLL '${name}' has no frequency of its reference or its output`);
  const q = input.q, lock = add(input.s, mul(q, F(2))), t = mul(q, F(d, m)), from = add(lock, mul(q, F(num(P, 'LATE', 0))));
  return { ...Object.fromEntries([0, 1, 2, 3].map((k) => [OUTPUTS[k], reg(add(from, mul(t, F(k, 4))), t)])), LOCKED: { pre: [[lock, 1]], s: null, q: null } };
} });

// (what follows the lock: LOCKED at r3, the outputs from r4; each `m` periods every `k` of the input's, late by `ph` / `per` of its period, high `duty` thousandths)
const timed = ({ F, add, mul, reg }, input) => {
  const q = input.q, r4 = add(input.s, mul(q, F(3)));
  return { LOCKED: { pre: [[add(input.s, mul(q, F(2))), 1]], s: null, q: null }, clock(m, k, ph = 0, per = 1, duty = 500) { const t = mul(q, F(k, m)); return reg(add(r4, mul(t, F(ph, per))), t, mul(t, F(duty, 1000))); } };
};

const mmcm = (tools) => ({ kind: 'MMCM', outputs: MMCM_OUTPUTS, waves(P, input, name) {
  steady(input, name);
  const { num } = tools, { LOCKED, clock } = timed(tools, input), D = num(P, 'DIVCLK_DIVIDE', 1), m8 = Math.round(num(P, 'CLKFBOUT_MULT_F', 5, true) * 8), fb = num(P, 'CLKFBOUT_PHASE', 0, true);
  const cascade = !/^(FALSE|0*)$/.test(textOf(P, 'CLKOUT4_CASCADE', 'FALSE')), waves = { CLKFBOUT: clock(1, D), LOCKED };
  for (const n of MMCM_N) {
    const o8 = n === 0 ? Math.round(num(P, 'CLKOUT0_DIVIDE_F', 1, true) * 8) : num(P, `CLKOUT${n}_DIVIDE`, 1) * 8 * (n === 4 && cascade ? num(P, 'CLKOUT6_DIVIDE', 1) : 1);
    const duty = Math.round(num(P, `CLKOUT${n}_DUTY_CYCLE`, 0.5, true) * 1000);
    if (!(m8 > 0 && D > 0 && o8 > 0 && duty > 0 && duty < 1000)) throw new Error(`the MMCM '${name}' has a multiplier, a divider or a duty cycle out of its range`);
    waves[`CLKOUT${n}`] = clock(m8, D * o8, wrap(Math.round(num(P, `CLKOUT${n}_PHASE`, 0, true) * 1000 - (fb * 1000 * m8) / o8), 360000), 360000, duty);
  }
  return waves;
} });

const ehxpllj = (tools) => ({ kind: 'PLL', outputs: XO_OUTPUTS, waves(P, input, name, C) {
  steady(input, name);
  const { num } = tools, { LOCKED, clock } = timed(tools, input), div = (x) => num(P, `CLK${x}_DIV`, 8);
  const no = (what) => { throw new Error(`the PLL '${name}' has ${what}: the compiled simulator has no model of it`); };
  if (textOf(P, 'FRACN_ENABLE', 'DISABLED') === 'ENABLED' || textOf(P, 'PLL_USE_WB', 'DISABLED') === 'ENABLED' || num(P, 'CLKOP_TRIM_DELAY', 0) || num(P, 'CLKOS_TRIM_DELAY', 0)
    || ['A', 'B', 'C', 'D'].some((x) => textOf(P, `VCO_BYPASS_${x}0`, 'DISABLED') !== 'DISABLED' || num(P, `PREDIVIDER_MUX${x}1`, 0) || textOf(P, `OUTDIVIDER_MUX${x}2`, `DIV${x}`) !== `DIV${x}`)) no('a fractional-N divider, a trim, a WISHBONE port or an output from elsewhere than its own divider');
  if ((C.STILL || []).some((b) => typeof b === 'number')) no('its dynamic phase or its clock enables driven by the design');
  if (![num(P, 'CLKI_DIV', 1), num(P, 'CLKFB_DIV', 1), ...XO_OUT.map(div)].every((d) => d > 0)) no('a divider of 0');
  const fed = XO_OUT.find((x) => textOf(P, 'FEEDBK_PATH', 'CLKOP').replace(/^(CLK|INT_)/, '') === x) ?? 'OP';
  const late = (x) => (num(P, `CLK${x}_CPHASE`, 0) - (div(x) - 1)) * 8 + num(P, `CLK${x}_FPHASE`, 0), vco = num(P, 'CLKFB_DIV', 1) * div(fed);
  return { LOCKED, ...Object.fromEntries(XO_OUT.map((x) => [`CLK${x}`, clock(vco, num(P, 'CLKI_DIV', 1) * div(x), wrap(late(x) - late(fed), 8 * div(x)), 8 * div(x))])) };
} });

const rpll = (tools) => ({ kind: 'PLL', outputs: R_OUTPUTS, waves(P, input, name) {
  steady(input, name);
  const { num } = tools, { LOCKED, clock } = timed(tools, input), bits = (k, d) => parseInt(textOf(P, k, d), 2);
  if (['IDIV_SEL', 'FBDIV_SEL', 'ODIV_SEL', 'DA_EN'].some((k) => textOf(P, `DYN_${k}`, 'FALSE') === 'TRUE')) throw new Error(`the PLL '${name}' has a dynamic divider or phase: the compiled simulator has no model of it`);
  const m = num(P, 'FBDIV_SEL', 0) + 1, d = num(P, 'IDIV_SEL', 0) + 1, sdiv = num(P, 'DYN_SDIV_SEL', 2), phase = (bits('PSDA_SEL', '0000') % 16) * 22500, duty = Math.floor((bits('DUTYDA_SEL', '1000') * 1000) / 16);
  if (!(m > 0 && d > 0 && sdiv > 0 && duty > 0 && duty < 1000)) throw new Error(`the PLL '${name}' has a divider or a duty cycle out of its range`);
  const from = (k) => (textOf(P, k, 'CLKOUT') === 'CLKOUTP' ? phase : 0), divided = (k, by) => clock(m, d * by, Math.floor(from(k) / by), 360000);
  return { LOCKED, CLKOUT: clock(m, d), CLKOUTP: clock(m, d, phase, 360000, duty), CLKOUTD: divided('CLKOUTD_SRC', sdiv), CLKOUTD3: divided('CLKOUTD3_SRC', 3) };
} });
