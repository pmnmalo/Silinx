// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PLLs of the iCE40 and the GateMate in the compiled cycle simulator (#10609), as the DCM and the PLL_BASE
// (core/compiled-prims.js): each a Verilog module around one black box, SILINX_PLL, whose output clocks are a schedule of
// their edges in the main clock's cycles. They follow Silinx's own simulation models (packages/silinx-hdl/src/ice40-prims.js,
// gatemate-prims.js), the event-driven simulator's: LOCKED at the reference's third rising edge; the iCE40's output from the
// fourth, the GateMate's from the third. Not compiled, and said: the iCE40's feedback modes but SIMPLE and its
// PLLOUT_SELECTs but GENCLK, the GateMate's doubled CLK180 and CLK270.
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

/** The PLLs' Verilog, by their names, as PRIMITIVE_MODELS'. */
export const PRIMITIVE_MODELS_PLL = Object.fromEntries([['SB_PLL40_CORE', ice40('SB_PLL40_CORE', 'REFERENCECLK')], ['SB_PLL40_PAD', ice40('SB_PLL40_PAD', 'PACKAGEPIN')], ['CC_PLL', CC_PLL]]
  .map(([n, v]) => [n, SILINX_PLL + v]));

const khz = (s) => Math.round(parseFloat(String(s ?? '').replace(/^"|"$/g, '')) * 1000);

/** SILINX_PLL as one of CLOCK_CELLS, with core/compiled-prims.js's fractions (F, add, mul) and waveforms (reg). */
export const pllCell = ({ F, add, mul, reg, num }) => ({ kind: 'PLL', outputs: OUTPUTS, waves(P, input, name) {
  if (input.pre.length || !input.s) throw new Error(`the PLL '${name}' has a clock input that is not a steady clock`);
  if (!num(P, 'OK', 1)) throw new Error(`the PLL '${name}' is in a mode the compiled simulator has no model of`);
  const text = khz(P.REF) > 0 || khz(P.OUT) > 0;
  const [m, d] = text ? [khz(P.OUT), khz(P.REF)] : [num(P, 'MULT', 1), num(P, 'DIV', 1)];
  if (!(m > 0 && d > 0)) throw new Error(`the PLL '${name}' has no frequency of its reference or its output`);
  const q = input.q, lock = add(input.s, mul(q, F(2))), t = mul(q, F(d, m)), from = add(lock, mul(q, F(num(P, 'LATE', 0))));
  return { ...Object.fromEntries([0, 1, 2, 3].map((k) => [OUTPUTS[k], reg(add(from, mul(t, F(k, 4))), t)])), LOCKED: { pre: [[lock, 1]], s: null, q: null } };
} });
