// Silinx - timing of a placed and routed Spartan-3E design (browser + Node): a delay model of the
// wires and the logic of the XC3S250E speed grade -4, and a static timing analysis (STA) over it.
//
// The delay model is our own: fitted to what Xilinx ISE's timing analyzer (trce) and delay report
// (reportgen -delay) say about designs placed and routed by Silinx (research/s3e-route/timing-fit.mjs,
// method and errors in research/s3e-route/README.md, "Timing"). No Xilinx data file is read or copied:
// only the fitted numbers below.
//
// - Wires: every routing node of the device graph (fpga/device.js) gets a class from the names
//   of its wires (OMUX, double, hex, long line, input multiplexer, clock, site pin…); the delay of a
//   connection (driver pin -> load pin) is the sum of the delays of the nodes it goes through after
//   the driver's pin, each node's delay growing with the number of branches the net takes off it.
// - Logic: the delay of each path through a slice (an input pin to an output pin: a LUT, the F5 / F6
//   multiplexers, the carry chain), the clock-to-out of the flip-flops and the setup time of each way
//   into them, from the slice's configuration (its cfg string), for SLICEL and SLICEM.
//
//   const sta = analyzeTiming(design, device)       // design: parseXdl() of a routed (or placed) XDL
//   sta.period                                      // the minimum clock period (ns), the worst clock
//   sta.clocks                                      // [{ clock (net name), period, path: [{ inst, pin, kind, delay, arrival }] }]
//   sta.conns                                       // every connection: { net, from, to, delay, slack, crit }
//
// The router (fpga/route.js) uses nodeDelays() for its timing-driven cost and timingGraph() to
// recompute the criticalities of the connections as the routing changes.
import { clockSources } from './timing-checks.js';
import { instArcs, padDelays } from './timing-arcs.js';
import { derivedClocks, derivedSkew, isConstNet } from './timing-clocks.js';
import { reachDelay } from './timing-reach.js';
export { instArcs } from './timing-arcs.js';
export {
  checkCross, checkOffsets, checkPeriods, checkSwitching, clockPort, clockRequirement, clockSources, parseOffsets,
  switchingLine, timingReport, untimedClocks, clockNamer,
} from './timing-checks.js';

// ------------------------------------------------------------------ the model (ns, XC3S250E -4)
/** Classes of routing nodes. */
export const WIRE = { PIN: 0, OUT: 1, OMUX: 2, DOUBLE: 3, HEX: 4, LONG: 5, IMUX: 6, GCLK: 7, IO: 8, OTHER: 9, HARD_IN: 10, HARD_OUT: 11, HARD_ADDR: 12 };
export const WIRE_NAMES = ['pin', 'out', 'omux', 'double', 'hex', 'long', 'imux', 'gclk', 'io', 'other', 'hard_in', 'hard_out', 'hard_addr'];

// a multiplier's A / B -> P[j], trce's (#457)
const MULT_P = [3.657, 3.657, 3.657, 3.657, 3.657, 3.657, 4.086, 4.344, 4.447, 4.525, 4.602, 4.654, 4.705, 4.757, 4.808, 4.834, 4.860,
  ...new Array(19).fill(4.873)];

/**
 * The fitted model (research/s3e-route/timing-fit.mjs on 10 486 connections of seven placements of
 * blinky and lab11 routed by Silinx, with and without timing, ISE 14.7 reportgen -delay as the
 * reference: rms error 0.099 ns per connection, 95% within 0.19 ns). wire[c]: delay of a node of
 * class c on the path (indexed by WIRE); branch[c]: added per extra branch the net takes off that node (its load); source: the same at the driver's pin, up to sourceMax; base:
 * the fixed part of every routed connection. dist: the estimate of an unrouted connection from the
 * Manhattan distance d in tiles: base + perTile x min(d, knee) + far x (d - knee) beyond the knee (long
 * lines). slice / pad: the logic, from trce's reports of the same designs (the delay of each kind of
 * path through a slice, SLICEL and SLICEM; the values not seen in a report are marked "est.":
 * derived from those that are).
 */
export const SPEED_4 = {
  base: -0.103,
  // (sourceMax: the most the driver's branches add, but at a flip-flop's XQ / YQ, whose delay goes on growing: ISE's stops at a
  // LUT's output, whose wires were up to 0.5 ns long on a net of 13 branches, #10074: fitted on 973 connections of eight designs)
  source: 0.049, sourceMax: 0.108,
  // (hard_in / hard_out: the block-RAM interconnect wires into and out of a block RAM or multiplier, BRAM_DIA_B…,
  // BRAM_DOA…, BRAM_MOUT…: fitted on their own, #457: 1 108 and 853 connections of the designs of the bram /
  // mult arcs below, rms error 0.167 and 0.095 ns; out of a block, ISE's delay is that of the wires after it.
  // hard_addr: those into a block RAM's address, BRAM_ADDRA_B…, 0.18 ns short with the delay of the others, #10069: fitted on
  // 198 connections of two designs, rms error 0.08 ns, and 0.08 on the 39 of two others. The others' is about 0.1 ns long for
  // the data and a multiplier's operands, kept: without it the periods through a multiplier are shorter than trce's)
  wire: [0, 0, 0.345, 0.269, 0.350, 0.445, 0.208, 0.414, 0.116, 0.3, 0.240, 0, 0.423],
  branch: [0, 0, 0.027, 0.013, 0.018, 0, 0.213, 0.033, 0, 0, 0, 0, 0],
  // added at a LUT's input pin 1..4 (F1 / G1 … F4 / G4): ISE's delay differs by the pin (#1359: fitted on the residuals
  // of 31 748 connections of 9 designs, reportgen -delay; the same in every design, inputs 3 and 4 the fastest; the
  // common offset set on trce's periods of 114 routings: mean −0.37 % → +0.09 %)
  lutPin: [0.06, 0, -0.06, -0.05],
  // what the part of a wire the path goes along adds to its class's figure (#11024): a hex that crosses a block RAM column
  // (hexBram) or the DCMs' (hexDcm), or that turns at the die's edge (hexTurn), the clock spine adding nothing; a long line, by the
  // tile (longTile; one net has it the other way, #11072). Fitted with pad.wire and the pads' input wire (wire[WIRE.IO], 0.162 before)
  // on 27 179 connections of eight designs on the four boards' dies; of the 10 703 of the four designs left out (blinky, lock,
  // selftest, uart), 62 were more than 0.3 ns from ISE's, 25 with it
  reach: { hexBram: 0.105, hexDcm: 0.307, hexTurn: 0.28, longTile: 0.01 },
  dist: { base: 0.55, perTile: 0.1, knee: 12, far: 0.03 },
  // logic: [SLICEL, SLICEM]
  slice: {
    Tilo: [0.704, 0.759],      // F1-4 -> X, G1-4 -> Y (LUT)
    Tif5: [0.875, 1.033],      // F1-4 / G1-4 -> F5 (LUT and F5 multiplexer)
    Tif5x: [1.025, 1.152],     // F1-4 / G1-4 -> X through the F5 multiplexer
    Tbxf5: [0.589, 0.687],     // BX (select) -> F5
    Tbxx: [0.739, 0.806],      // BX (select) -> X through F5 (est.)
    Tinafx: [0.463, 0.364],    // FXINA / FXINB -> FX (F6..F8 multiplexer)
    Tif6y: [0.521, 0.409],     // FXINA / FXINB -> Y
    Tbyfx: [0.589, 0.687],     // BY (select) -> FX (est.)
    Tbyy: [0.850, 0.850],      // BY (select) -> Y
    Topcyf: [1.162, 1.162],    // F1-4 -> COUT (trce's, #2286)
    Topcyg: [1.001, 1.131],    // G1-4 -> COUT (trce's, #2286)
    // a LUT pin that feeds the carry's data input alone (CY0F / CY0G), the LUT's equation not reading it (trce's, #11021); one
    // the LUT reads too takes the way through it, above, the slower
    TopcyfDI: [0.953, 0.953],  // F1 / F2 -> COUT
    TopcygDI: [0.888, 0.888],  // G1 / G2 -> COUT (the SLICEM's est., as the SLICEL's: F's are the same on both)
    Tbycy: [0.972, 0.945],     // BY (CY0G) -> COUT
    Tbxcy: [1.095, 1.106],     // BX (CYINIT) -> COUT
    Tbyp: [0.118, 0.130],      // CIN -> COUT
    Tcinx: [0.462, 0.497],     // CIN -> X (XOR)
    Tciny: [0.869, 0.883],     // CIN -> Y (through the F stage and the G XOR)
    Topx: [1.060, 1.118],      // F1-4 -> X (XOR) (trce's, #2286)
    Topy: [1.641, 1.732],      // F1-4 -> Y (carry of the F stage, G XOR)
    TopyDI: [1.432, 1.523],    // F1 / F2 -> Y when it feeds the carry's data input alone (trce's, #11021; the SLICEL's est.)
    Togy: [1.231, 1.288],      // G1-4 -> Y (XOR) (trce's Topgy, #2286)
    Tbxxor: [1.0, 1.0],        // BX (CYINIT) -> X / Y through the XOR (est.)
    Tbxy: [1.574, 1.676],      // BX (CY0F, the F stage's carry data input) -> Y (the G XOR)
    TckoX: [0.591, 0.592],     // CLK -> XQ
    TckoY: [0.587, 0.652],     // CLK -> YQ
    // the carry out on YB (#10132, #10388): trce's from CIN; from the others 0.152 later than on COUT, trce's too from BX, BY
    // and the LUT pins (from one that feeds the carry's data input alone too: 0.953 + 0.152, trce's 1.105, #11021)
    Tcinyb: [0.542, 0.465],    // CIN -> YB
    Tcyyb: [0.152, 0.152],     // added to a way into the chain to COUT, for the same way to YB
    // the F stage's carry out on XB (#591, #2286, #10388: trce's)
    Tcinxb: [0.404, 0.495],    // CIN -> XB
    Topxb: [1.176, 1.344],     // F1-4 -> XB
    TopxbDI: [0.967, 1.135],   // F1 / F2 -> XB when it is also the carry's data input (CY0F)
    Tbxxb: [1.288, 1.288],     // BX (CY0F) -> XB (the SLICEL's taken the SLICEM's, est.)
    Tdxck: [0.133, 0.133],     // setup of the flip-flop from the X / Y path (added to the path to X / Y)
    Tdick: [0.308, 0.360],     // BX -> flip-flop X (DXMUX = 0)
    Tdyck: [0.361, 0.382],     // BY -> flip-flop Y (DYMUX = 0)
    Tceck: [0.555, 0.555],     // CE (est.)
    Tsrck: [0.910, 0.910],     // SR
    // the hold of the flip-flops, trce's (-Th) of its hold paths (#2226, research/s3e-route/ff-hold.mjs): from the X / Y
    // path (after the way through the slice at its earliest), BX, BY, CE, SR
    Tckdx: [0.047, 0.047], Tckdi: [0.093, 0.134], Tckdy: [0.135, 0.152], Tckce: [0.069, 0.069], Tcksr: [0.491, 0.491],
  },
  // Tiopi pad -> I (early: less by this at its earliest), Tioop O1 -> pad: trce's (#10075), those of LVCMOS25 at
  // 12 mA, SLOW for an I/O standard not in std and a drive not in drives (mA: [SLOW, FAST], #10164: each as trce gives it; no
  // output on 1.8, 1.5 or 1.2 V was measured: the bit database has none); wire: added to a wire into an output
  // pad's O1, which the wires' classes have short (fitted with reach, #11024; 0.170 before it). The IOB's registers' (#96, #10164): trce's, one value each on ten routings: Tiockiq clock -> IQ1 / IQ2, Tioock the
  // setup at O1, Tioock2 at O2, Tiotck at T1 (T2, which the flow never uses, taken the same), Tioceck at ICE, OCE and TCE, Tiosrck at SR of the
  // input registers and of the output and output-enable ones (synchronous); wireIQ, wireT: added to a wire out of IQ1 / IQ2 and into T1;
  // wireO2, wireCtl: into O2, and into SR, REV and the enables. The four are the medians of 40, 5, 8 and 38 connections of four designs,
  // over reach's (#11024; 0.271, 0.243, 0.137 and 0.173 before it); on 33, 16, 14 and 110 of four designs held out the rms error is 0.08,
  // 0.13, 0.13 and 0.17 ns
  pad: {
    Tiopi: 1.300, Tioop: 3.248, early: 0.260, wire: 0.138, wireIQ: 0.228, wireT: 0.168, wireO2: 0.164, wireCtl: 0.121,
    Tiockiq: 0.508, Tioock: 0.684, Tioock2: 0.650, Tiotck: 0.483, Tioceck: 0.737, Tiosrck: { I: 1.259, O: 0.952, T: 0.952 },
    std: {
      LVCMOS33: { Tiopi: 1.726, Tioop: 2.983, drives: { 2: [7.853, 7.438], 4: [4.460, 4.083], 6: [3.603, 2.959], 8: [3.260, 2.912], 12: [2.983, 2.864], 16: [2.996, 2.864] } },
      LVTTL: { Tiopi: 1.726, Tioop: 3.272, drives: { 2: [7.982, 7.570], 4: [4.980, 4.527], 6: [4.472, 4.015], 8: [3.236, 2.904], 12: [3.272, 2.864], 16: [2.996, 2.864] } },
      LVCMOS25: { Tiopi: 1.300, Tioop: 3.248, drives: { 2: [6.774, 6.242], 4: [4.828, 4.284], 6: [4.083, 3.024], 8: [3.652, 2.780], 12: [3.248, 2.572] } },
      LVCMOS18: { Tiopi: 2.280, Tioop: 3.248 }, LVCMOS15: { Tiopi: 1.928, Tioop: 3.248 }, LVCMOS12: { Tiopi: 1.564, Tioop: 3.248 },
    },
  },
  // the global clocks (#26, #10075; research/s3e-route/README.md, "Pad paths"): a global clock reaches every flip-flop at once
  // (trce's clock skew 0.000 ns); buffer: from the pad's I to the flip-flops, the global buffer and its line, [latest, earliest],
  // trce's
  clock: {
    buffer: [1.593, 1.279],
    // a DCM's clocks (#601), each on a global buffer: from the arrival at its CLKIN to the flip-flops' (trce's clock path:
    // the input, Tdcmino, the buffer and the global line), fitted with the model's data paths to trce's
    // data sheet of Silinx's routing of six DCM designs (research/s3e-route/dcm-timing.mjs, dcm-timing-compare.mjs:
    // 27 setup, 27 hold, 27 clock to pad; pad again with reach, #11024: -1.466, -2.195, -1.513 before it). [latest (clock to pad), earliest (setup), hold] ns: pad, CLKIN from a pad
    // (deskewed, DESKEW_ADJUST 7, SYSTEM_SYNCHRONOUS); global, CLKIN from a global line (a cascade: after the first
    // DCM's clock); tap, each tap of DESKEW_ADJUST below 7 later (0: SOURCE_SYNCHRONOUS), from trce's Tdcmino. Between
    // two outputs trce counts no skew (within ±0.02 ns) and no uncertainty (0 on the Spartan-3E).
    dcm: { pad: [-1.357, -2.025, -1.345], global: [0.02, 0.015, 0.02], tap: [0.176, 0.26, 0.176] },
    // a global clock's load reached through general routing (#2224): later than on the global lines by a + b x the model's
    // delay of the general wires from where it leaves them (clockDetour), fitted to ISE's delay of the clock net's
    // connections (reportgen -delay, as trce's clock paths: 0.07-0.12 ns on the global lines) on 129 such loads of nine
    // routings of blinky and stopwatch (research/s3e-route/clock-detour.mjs): rms error 0.100 ns, 0.220 at most
    detour: [-0.708, 1.188],
    // the hold check of two flip-flops (#2226): trce's earliest delays, minLogic x the model's through the logic (its
    // clock-to-out, a slice's ways, a block RAM's: 0.80 in every arc trce shows) and minNet x the model's on the wires
    // (4 410 connections of trce's hold paths of nine routings of blinky and stopwatch: rms error 0.053 ns)
    minLogic: 0.8, minNet: 0.784,
  },
  // the SLICEM's RAMs and shift registers: trce's values (research/s3e-route/timing-fit.mjs --arcs, #443: the srl
  // and dram fixtures, feat_srl, feat_srl_var, hard_prim; the same on either clock edge)
  mem: {
    Treg: 3.762,      // CLK -> X / Y of a shift register (the stage at the address after the shift)
    Tshcko: 1.956,    // CLK -> X / Y of a RAM (the word written, at the read address)
    Tshckof5: 2.349,  // CLK -> X of a RAM32X1S through the F5 multiplexer
    TdsX: 0.414,      // BX (data in) setup
    TdsY: 0.442,      // BY (data in) setup, into G
    TdsAlt: 0.461,    // BY setup into F too (DIF_MUX = ALTDIF: a dual-port RAM's, a RAM32X1S's)
    Tbxs: 0.619,      // BX (a RAM32X1S's write address A4, SLICEWE0) setup
    Tas: 0.522,       // F1-4 / G1-4 (address) setup of a write
    Tws: 0.392,       // SR (write / shift enable) setup
  },
  // block RAMs and multipliers: trce's values (research/s3e-route/timing-fit.mjs --arcs, #457: hard_prim, feat_bram,
  // feat_const_bram, feat_mult, feat_const_mult, feat_constmult, stopwatch and two designs of multipliers with input
  // registers); a block RAM's are the same at every width and write mode, a multiplier's through it grow with the
  // product bit (P0..P5 the same, P17..P35 the same)
  bram: {
    Tbcko: 2.812,     // CLKA / CLKB -> DO / DOP
    Tback: 0.377,     // ADDR setup
    Tbdck: 0.227,     // DI / DIP setup
    Tbeck: 0.770,     // EN setup
    Tbwck: 1.253,     // WE setup
    Tbrck: 0.705,     // SSR setup
    // the hold (#10164): what each pin's data may leave before (less than 0: must stay after) the clock edge, from trce's data
    // sheet of two block RAMs fed from the pads, with ISE's own wires (62 pins, within 0.04 ns; WE's two through a LUT). EN's, about 0.3, is
    // left out: with the model's wires a hold came out 0.19 ns short
    hold: { ADDR: -0.09, DI: -0.08, WE: 0.71, SSR: 0.47 },
  },
  mult: {
    Tmult: MULT_P,                                                     // A / B -> P[j] (no register on the way)
    Tmsckp: MULT_P.map((d, j) => +(d + (j < 6 ? 0.26 : 0.089)).toFixed(3)),   // CLK -> P[j] from the input registers (AREG / BREG)
    TmsckpP: 1.100,   // CLK -> P from the product register (PREG)
    TmsdckP: 3.980,   // A / B setup into the product register (PREG, the input not registered)
    TmsdckA: 0.223,   // A setup into AREG
    TmsdckB: 0.384,   // B setup into BREG
    Tmscck: 0.735,    // CEA / CEB / CEP setup
    Tmsrck: 0.736,    // RSTA / RSTB / RSTP setup
  },
};

// ------------------------------------------------------------------ wire classes
const RE_LONG = /(^|_)L[HV]\d+$/, RE_HEX = /(^|_)[NSEW]6(BEG|A|B|MID|C|D|END)(_[NSEW])?\d+$/, RE_DOUBLE = /(^|_)[NSEW]2(BEG|MID|END)(_[NSEW])?\d+$/;
const RE_IMUX = /(^|_)([FG][1-4]_B|B[XY]|CE_B|SR|CLK)\d+$/;
const RE_HARD_IN = /^BRAM_(DI[AB]_B\d+|DIP[AB]_B(\d+|_INT\d+)?|MULTIN[AB]_B\d+)$/, RE_HARD_ADDR = /^BRAM_ADDR[AB]_B\d+$/, RE_HARD_OUT = /^BRAM_(DO[AB]\d+|DOP[AB](\d+|_INT\d+)?|MOUT\d+)$/;

/** The class of a node from the names of its wires and whether it is a site pin (WIRE.*). */
export function classOfWires(names, isPin = false, isOutPin = false) {
  if (isOutPin) return WIRE.OUT;
  if (isPin) return WIRE.PIN;
  let c = WIRE.OTHER;
  for (const n of names) {
    if (/TESTWIRE/.test(n)) continue;
    if (RE_LONG.test(n)) return WIRE.LONG;
    if (RE_HEX.test(n)) c = WIRE.HEX;
    else if (RE_DOUBLE.test(n) && c !== WIRE.HEX) c = WIRE.DOUBLE;
    else if (/OMUX/.test(n) && c === WIRE.OTHER) c = WIRE.OMUX;
    else if (/GCLK/.test(n) && c === WIRE.OTHER) c = WIRE.GCLK;
    else if (RE_IMUX.test(n) && c === WIRE.OTHER) c = WIRE.IMUX;
    else if (/^IOIS_/.test(n) && c === WIRE.OTHER) c = WIRE.IO;
    else if (RE_HARD_IN.test(n) && c === WIRE.OTHER) c = WIRE.HARD_IN;
    else if (RE_HARD_ADDR.test(n) && c === WIRE.OTHER) c = WIRE.HARD_ADDR;
    else if (RE_HARD_OUT.test(n) && c === WIRE.OTHER) c = WIRE.HARD_OUT;
  }
  return c;
}

/** The class of every node of the device (cached on it): Uint8Array. */
export function nodeClasses(device) {
  if (device._wireClass) return device._wireClass;
  const N = device.nodeCount;
  const pin = new Uint8Array(N);    // 1 input pin, 2 output pin
  for (let k = 0; k < device.tileCount; k++) {
    const tp = device.templates[device.tileTemplate[k]];
    for (const s of tp.sites) for (const p of s.pins.values()) {
      const n = device.nodeOf[device.tileWireBase[k] + p.wire];
      pin[n] = p.dir === 'o' ? 2 : pin[n] || 1;
    }
  }
  const cls = new Uint8Array(N);
  for (let n = 0; n < N; n++) {
    const names = [];
    for (let j = device.nodeStart[n]; j < device.nodeStart[n + 1]; j++) {
      const w = device.nodeWires[j], k = device.wireTile[w];
      names.push(device.names[device.templates[device.tileTemplate[k]].wires[w - device.tileWireBase[k]]]);
    }
    cls[n] = classOfWires(names, pin[n] === 1, pin[n] === 2);
  }
  return (device._wireClass = cls);
}

/** The LUT input of every node that is a slice's F1-F4 / G1-G4 pin: 1..4, 0 for any other node (cached on the
 *  device): Uint8Array. */
export function lutPinIndex(device) {
  if (device._lutPin) return device._lutPin;
  const idx = new Uint8Array(device.nodeCount);
  for (let k = 0; k < device.tileCount; k++) {
    const tp = device.templates[device.tileTemplate[k]];
    for (const s of tp.sites) {
      if (!/^SLICE/.test(s.type)) continue;
      for (const [name, p] of s.pins) if (p.dir !== 'o' && /^[FG][1-4]$/.test(name)) idx[device.nodeOf[device.tileWireBase[k] + p.wire]] = +name[1];
    }
  }
  return (device._lutPin = idx);
}

/** Every node that is one of some pins (pin) of some sites (site: their types): 1, 0 for any other node (cached on the device, as key): Uint8Array. */
function pinNodes(device, key, site, pin) {
  if (device[key]) return device[key];
  const idx = new Uint8Array(device.nodeCount);
  for (let k = 0; k < device.tileCount; k++) {
    for (const s of device.templates[device.tileTemplate[k]].sites) {
      if (!site.test(s.type)) continue;
      for (const [name, p] of s.pins) if (pin.test(name)) idx[device.nodeOf[device.tileWireBase[k] + p.wire]] = 1;
    }
  }
  return (device[key] = idx);
}
/** Every node that is a slice's flip-flop output. */
const regOutputs = device => pinNodes(device, '_regOut', /^SLICE/, /^[XY]Q$/);
/** Every node that is an output pad's data pin, its output enable, an IOB's input register's output. */
const IOB_SITE = /^(IOB|IBUF|DIFF[MS]I?)$/;
const padOutputs = device => pinNodes(device, '_padOut', IOB_SITE, /^O1$/), padEnables = device => pinNodes(device, '_padT', IOB_SITE, /^T1$/);
const padSeconds = device => pinNodes(device, '_padO2', IOB_SITE, /^O2$/), padControls = device => pinNodes(device, '_padCtl', IOB_SITE, /^(SR|REV|[IOT]CE)$/);
const padRegOutputs = device => pinNodes(device, '_padIQ', IOB_SITE, /^IQ[12]$/);

/** What a model adds to a wire into each node that is an IOB's pin (0 of any other): node -> ns. */
function padWires(device, P) {
  const into = [[P?.wire, padOutputs], [P?.wireT, padEnables], [P?.wireO2, padSeconds], [P?.wireCtl, padControls]].filter(([ns]) => ns).map(([ns, nodes]) => [ns, nodes(device)]);
  return n => into.reduce((sum, [ns, nodes]) => sum + (nodes[n] ? ns : 0), 0);
}

/** The delay of each node of the device for a model (ns): Float32Array (cached per model). */
export function nodeDelays(device, model = SPEED_4) {
  device._nodeDelay ||= new Map();
  if (device._nodeDelay.has(model)) return device._nodeDelay.get(model);
  const cls = nodeClasses(device);
  const lut = lutPinIndex(device), lp = model.lutPin || [0, 0, 0, 0];
  const d = new Float32Array(cls.length);
  const pad = padWires(device, model.pad);
  for (let n = 0; n < cls.length; n++) d[n] = model.wire[cls[n]] + (lut[n] ? lp[lut[n] - 1] : 0) + pad(n);
  device._nodeDelay.set(model, d);
  return d;
}

// ------------------------------------------------------------------ routed nets
/**
 * The routing tree of a routed net: from its source nodes through its PIPs. Returns
 * { parent: Map node -> parent node (-1 for a source), children: Map node -> count, at: Map node -> the
 * tile of the PIP that reaches it } or null when a PIP is not in the device.
 */
export function netTree(pips, sources, device) {
  const adj = new Map();
  const edge = (a, b, k) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, k]); };
  for (const p of pips) {
    const k = device.tile(p.tile);
    const i = k === undefined ? -1 : device.findPip(k, p.from, p.to);
    if (i < 0) return null;
    const [a, b] = device.pipNodes(k, i);
    edge(a, b, k);
    if (device.pipIsBidi(k, i)) edge(b, a, k);
  }
  const parent = new Map(), children = new Map(), at = new Map();
  const q = [];
  for (const s of sources) if (!parent.has(s)) { parent.set(s, -1); q.push(s); }
  while (q.length) {
    const a = q.shift();
    for (const [b, k] of adj.get(a) || []) if (!parent.has(b)) { parent.set(b, a); at.set(b, k); children.set(a, (children.get(a) || 0) + 1); q.push(b); }
  }
  return { parent, children, at };
}

/** The nodes from the source to `sink` in a tree (source first), or null when not reached. */
export function treePath(tree, sink) {
  if (!tree.parent.has(sink)) return null;
  const path = [];
  for (let n = sink; n !== -1; n = tree.parent.get(n)) path.push(n);
  return path.reverse();
}

/** The delay of a routed connection: the nodes of its path (source first) in a tree. A dedicated
 *  connection (no general routing wire on it: carry chain, F5 / FX -> FXIN) takes no time. */
export function pathDelay(path, tree, device, model = SPEED_4) {
  const cls = nodeClasses(device);
  const branches = model.source * Math.max(0, (tree.children.get(path[0]) || 0) - 1);
  let d = model.base + (regOutputs(device)[path[0]] ? branches : Math.min(branches, model.sourceMax ?? Infinity)), routed = false;
  for (let j = 1; j < path.length; j++) {
    const n = path[j], c = cls[n];
    if (c > WIRE.OUT) routed = true;
    d += model.wire[c] + model.branch[c] * Math.max(0, (tree.children.get(n) || 0) - 1)
      + reachDelay(c, tree.at?.get(n), tree.at?.get(path[j + 1]), device, model.reach);
  }
  const lut = model.lutPin && lutPinIndex(device)[path[path.length - 1]];
  const P = model.pad, end = path[path.length - 1];
  const pad = padWires(device, P)(end) + (P?.wireIQ && padRegOutputs(device)[path[0]] ? P.wireIQ : 0);
  return routed ? d + (lut ? model.lutPin[lut - 1] : 0) + pad : 0;
}

/** The estimated delay of an unrouted connection between two nodes (Manhattan distance in tiles). */
export function distanceDelay(a, b, device, model = SPEED_4) {
  const d = Math.abs(device.nodeR0[a] - device.nodeR0[b]) + Math.abs(device.nodeC0[a] - device.nodeC0[b]);
  const { base, perTile, knee, far } = model.dist;
  return base + perTile * Math.min(d, knee) + far * Math.max(0, d - knee);
}

/** The kinds of connection the delay table tells apart (#104): from a combinational output (X, Y,
 *  and any other driver pin) or from a flip-flop's (XQ, YQ). A flip-flop's output reaches every input
 *  through an output multiplexer (OMUX), its own CLB's too, where X / Y have the CLB's fast connects
 *  and drive doubles straight from the pin. */
export const DELAY_KIND = { COMB: 0, REG: 1 };
export const delayKind = fromPin => (fromPin === 'XQ' || fromPin === 'YQ' ? DELAY_KIND.REG : DELAY_KIND.COMB);

/**
 * The delay of the fastest route from a slice's outputs to the slices' inputs at each offset, by the
 * model and the device's own wires (for the placer: what a connection over a distance costs once
 * routed, the direct connections to the neighbours and the reach of hexes and long lines included).
 * From each of a few CLBs spread over the device, a search by delay (Dijkstra, no congestion) from
 * the X and Y pins of its slices, and another from their XQ and YQ pins (DELAY_KIND), to the LUT and
 * BX / BY pins of every slice; the delay at an offset (columns, rows: tiles) is the mean over the
 * target's pins of the fastest arrival, averaged over the source CLBs. allowPip(tileName, from, to):
 * only these PIPs (as the router). Returns { at(dc, dr, kind = COMB) -> ns, dc0, dr0, w, h, d:
 * Float32Array (the two kinds' tables one after the other, w x h each) } (cached on the device per
 * allowPip and model).
 */
export function delayTable(device, { allowPip = null, model = SPEED_4, sources = null } = {}) {
  device._delayTable ||= new Map();
  const key = allowPip || 'all';
  const cached = device._delayTable.get(key);
  if (cached && cached.model === model && !sources) return cached.table;
  const E = device.routingEdges();
  const N = device.nodeCount;
  const ndel = nodeDelays(device, model);
  const ok = new Uint8Array(E.edgeTo.length);   // 0 undecided, 1 allowed, 2 not
  const edgeOk = e => {
    if (!ok[e]) {
      if (E.edgeFlags[e] & 2) ok[e] = 2;     // route-through (fpga/device.js PIP_ROUTETHRU)
      else if (!allowPip) ok[e] = 1;
      else { const [a, b] = device.pipWires(E.edgeTile[e], E.edgePip[e]); ok[e] = allowPip(device.tileNames[E.edgeTile[e]], a, b) ? 1 : 2; }
    }
    return ok[e] === 1;
  };
  // the CLBs: tile of each slice
  const clbs = new Map();     // tile index -> [slice names]
  for (const s of [...device.sites('SLICEL'), ...device.sites('SLICEM')]) { if (!clbs.has(s.tile)) clbs.set(s.tile, []); clbs.get(s.tile).push(s.name); }
  const tiles = [...clbs.keys()];
  const rows = tiles.map(k => device.tileRow[k]), cols = tiles.map(k => device.tileCol[k]);
  const r0 = Math.min(...rows), r1 = Math.max(...rows), c0 = Math.min(...cols), c1 = Math.max(...cols);
  const h = 2 * (r1 - r0) + 1, w = 2 * (c1 - c0) + 1, dc0 = c1 - c0, dr0 = r1 - r0;
  const WH = w * h;
  const sum = new Float64Array(2 * WH), cnt = new Float64Array(2 * WH);
  // source CLBs: the one nearest the centre and four around it, halfway to the corners
  const nearest = (r, c) => tiles.reduce((b, k) => (Math.abs(device.tileRow[k] - r) + Math.abs(device.tileCol[k] - c) < Math.abs(device.tileRow[b] - r) + Math.abs(device.tileCol[b] - c) ? k : b), tiles[0]);
  const mr = (r0 + r1) / 2, mc = (c0 + c1) / 2, qr = (r1 - r0) / 4, qc = (c1 - c0) / 4;
  const srcTiles = sources || [...new Set([[mr, mc], [mr - qr, mc - qc], [mr - qr, mc + qc], [mr + qr, mc - qc], [mr + qr, mc + qc]].map(([r, c]) => nearest(Math.round(r), Math.round(c))))];
  const g = new Float64Array(N);
  const heapK = [], heapV = [];
  const push = (k, v) => {
    let i = heapK.length; heapK.push(k); heapV.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (heapK[p] <= k) break; heapK[i] = heapK[p]; heapV[i] = heapV[p]; i = p; }
    heapK[i] = k; heapV[i] = v;
  };
  const pop = () => {
    const top = heapV[0], k = heapK.pop(), v = heapV.pop(), n = heapK.length;
    if (!n) return top;
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapK[c + 1] < heapK[c]) c++; if (heapK[c] >= k) break; heapK[i] = heapK[c]; heapV[i] = heapV[c]; i = c; }
    heapK[i] = k; heapV[i] = v;
    return top;
  };
  const OUT_PINS = [['X', 'Y'], ['XQ', 'YQ']], IN_PINS = ['F1', 'F2', 'F3', 'F4', 'G1', 'G2', 'G3', 'G4', 'BX', 'BY'];
  for (const st of srcTiles) for (const kind of [DELAY_KIND.COMB, DELAY_KIND.REG]) {
    g.fill(Infinity);
    heapK.length = 0; heapV.length = 0;
    for (const s of clbs.get(st)) for (const p of OUT_PINS[kind]) { const n = device.sitePinNode(s, p); if (n >= 0) { g[n] = 0; push(0, n); } }
    while (heapK.length) {
      const d = heapK[0], n = pop();
      if (d > g[n]) continue;
      for (let e = E.edgeStart[n]; e < E.edgeStart[n + 1]; e++) {
        const m = E.edgeTo[e], dm = d + ndel[m];
        if (dm < g[m] && edgeOk(e)) { g[m] = dm; push(dm, m); }
      }
    }
    for (const [k, names] of clbs) {
      let s = 0, c = 0;
      for (const sn of names) for (const p of IN_PINS) { const n = device.sitePinNode(sn, p); if (n >= 0 && g[n] < Infinity) { s += g[n]; c++; } }
      if (!c) continue;
      const i = kind * WH + (device.tileRow[k] - device.tileRow[st] + dr0) * w + (device.tileCol[k] - device.tileCol[st] + dc0);
      sum[i] += s / c + model.base; cnt[i]++;
    }
  }
  // a device whose slices have no flip-flop outputs (a test's): their table is the X / Y outputs'
  if (!cnt.subarray(WH).some(Boolean)) { sum.copyWithin(WH, 0, WH); cnt.copyWithin(WH, 0, WH); }
  const d = new Float32Array(2 * WH);
  for (let i = 0; i < d.length; i++) if (cnt[i]) d[i] = sum[i] / cnt[i];
  // offsets no source CLB has a CLB at (rows of clock tiles, block-RAM columns, beyond the
  // device): from their neighbours, outwards
  for (const o of [0, WH]) {
    for (let filled = true; filled;) {
      filled = false;
      const next = cnt.slice(o, o + WH);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = o + y * w + x;
        if (cnt[i]) continue;
        let s = 0, c = 0;
        for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (u >= 0 && v >= 0 && u < w && v < h && cnt[o + v * w + u]) { s += d[o + v * w + u]; c++; }
        if (c) { d[i] = s / c; next[i - o] = 1; filled = true; }
      }
      cnt.set(next, o);
    }
  }
  // rows count down the device: dr is in tile rows, as the placer's y counts up (dr = -dy)
  const table = {
    dc0, dr0, w, h, d,
    at(dc, dr, kind = DELAY_KIND.COMB) {
      const x = Math.max(0, Math.min(w - 1, Math.round(dc) + dc0)), y = Math.max(0, Math.min(h - 1, Math.round(dr) + dr0));
      return d[kind * WH + y * w + x];
    },
  };
  if (!sources) device._delayTable.set(key, { model, table });
  return table;
}

// ------------------------------------------------------------------ static timing analysis
// an instance clocked on the falling edge: its clock inverted (a slice's CLKINV, a block RAM's CLKAINV / CLKBINV, a
// multiplier's CLKINV = *_B; a latch with an active-high gate, CLK_B, closes on the falling edge too)
const fallingEdge = inst => (inst.cfg.some(c => /^(CLK[AB]?|ICLK[12]|OTCLK[12])INV$/.test(c.attr) && /_B$/.test(c.value)) ? 1 : 0);
// the clock pins of the sites (an IOB's registers': ICLK1, OTCLK1, #96; ICLK2, OTCLK2 on the second flip-flops, #749)
export const CLOCK_PIN = /^(CLK[AB]?|ICLK[12]|OTCLK[12])$/;
// an IOB register's pin (IQk after its clock, Ok / Tk before it) -> its clock pin: an IOB's registers may have two
// clocks, or both edges of one (the DDR registers, #96: ICLK2INV::ICLK2_B on C0's net)
const ioClockPin = pin => { const m = /^(IQ|O|T)([12])$/.exec(pin); return m ? `${m[1] === 'IQ' ? 'ICLK' : 'OTCLK'}${m[2]}` : null; };
// a block RAM port's pin -> its clock pin (the Spartan-3E's names, the Spartan-6's: DIA0, ADDRAWADDR3): each port may have a clock, or an edge, of its own (#9904)
const RAM_PORT = /^(?:ADDR|DIP?|DOP?|EN|WE|SSR|RST|REGCE)([AB])/;
// (a RAMB8BWER's simple dual port: every data input and write enable port A's, every data output, its reset and enable port B's)
const ownClockPins = (inst, pin) => {
  const io = ioClockPin(pin), m = RAM_PORT.exec(pin);
  if (io || !m) return io ? [io] : [];
  const sdp = /^(DI|WE|DO|RST|REGCE)/.test(pin) && inst?.cfg?.some(c => c.attr === 'RAM_MODE' && c.value === 'SDP');
  return (sdp ? /^(DI|WE)/.test(pin) : m[1] === 'A') ? ['CLKA', 'CLKAWRCLK'] : ['CLKB', 'CLKBRDCLK'];
};
// the edge of the clock at an instance's clock pin (an IOB's or a block RAM port's: its own inverter; the others: the instance's)
const edgeAt = (inst, clockPin) => {
  if (!/^((ICLK|OTCLK)[12]|CLK[AB](WRCLK|RDCLK)?)$/.test(clockPin || '')) return fallingEdge(inst);
  const c = inst.cfg.find(x => x.attr === `${clockPin}INV`);
  return c && /_B$/.test(c.value) ? 1 : 0;
};

/**
 * The timing graph of a design (parseXdl's structure, placed; routed or not): the pins of the
 * instances, the connections of the nets (driver pin -> load pin; not the clocks, not the
 * constants) and the arcs through the instances. Returns { conns: [{ net, fromPin: { inst, pin },
 * toPin }], connIndex: Map 'net\0inst\0pin' -> index, pins, analyze(connDelay) }.
 * analyze(connDelay: delay of each connection, ns) -> { period, clocks: [{ clock, period, path }],
 * slack: Float64Array, crit: Float64Array } covers the paths from a flip-flop to a flip-flop on the
 * same clock net (what trce's "minimum period" of each clock covers); the criticality of a
 * connection is 1 - slack / period, the slack taken against the worst clock's period. A path between
 * the clock's two edges (a rising-edge flip-flop into a falling-edge one, CLKINV = CLK_B, or back)
 * has half a period: it limits the period to twice its delay, as trce counts it (#442; the clock's
 * `half`: its critical path is one). analyze's clockAt (Map inst -> ns, optional) adds the clock's skew: its
 * arrival at a path's start, less its arrival at the path's end (its .pin, Map 'inst\0clock pin' -> ns, first: an IOB's
 * registers may have two clocks). A clock that is another one through a LUT, inverted there, is that clock at its other
 * edge (#9892: derived, derivedClocks's Map; its delay the skew). The family's arcs (arcs(inst, model), instArcs's
 * shape) and clock pins (clockPin) are the Spartan-3E's unless given (the Spartan-6's, fpga/s6/timing.js, #732).
 */
export function timingGraph(design, model = SPEED_4, { arcs = instArcs, clockPin = CLOCK_PIN } = {}) {
  const pinId = new Map(), pinName = [];
  const pid = (inst, pin) => { const k = `${inst}\u0000${pin}`; let i = pinId.get(k); if (i === undefined) { i = pinName.length; pinId.set(k, i); pinName.push({ inst, pin }); } return i; };
  const instByName = new Map(design.insts.map(i => [i.name, i]));
  // the clock of each instance: the net on its CLK pin
  const clockOf = new Map();
  // (a block RAM's CLKA / CLKB: its clock too)
  const clockAt = new Map();   // 'inst\0clock pin' -> its clock net
  // (a constant is no clock: a block RAM's unused port has its clock tied to 0)
  for (const n of design.nets) if (!isConstNet(n)) for (const p of n.inpins) if (clockPin.test(p.pin)) { clockOf.set(p.inst, n.name); clockAt.set(`${p.inst}\u0000${p.pin}`, n.name); }
  const derived = derivedClocks(design, clockPin);
  const own = (net, edge) => { const d = derived.get(net); return d ? [d.clock, edge ^ d.invert] : [net, edge]; };
  // edges: from pin, to pin, delay, connection (-1: an arc through an instance)
  const eFrom = [], eTo = [], eDelay = [], eConn = [];
  const conns = [], connIndex = new Map();
  for (const n of design.nets) {
    if (!n.outpins.length || isConstNet(n)) continue;
    const src = n.outpins[0];
    if (/^BUFG/.test(instByName.get(src.inst)?.type || '')) continue;
    for (const p of n.inpins) {
      if (clockPin.test(p.pin)) continue;
      const c = conns.length;
      conns.push({ net: n.name, fromPin: src, toPin: p });
      connIndex.set(`${n.name}\u0000${p.inst}\u0000${p.pin}`, c);
      eFrom.push(pid(src.inst, src.pin)); eTo.push(pid(p.inst, p.pin)); eDelay.push(0); eConn.push(c);
    }
  }
  const starts = [], ends = [];   // [pin, ns, clock, edge (0 rising, 1 falling)]; an end's fifth: its hold margin (#2226), its sixth: its flip-flop in the slice (#10426), its seventh: whether it ends a component's own limit
  const padIns = [], padOuts = [];   // [pin, ns]: an input pad's I (its delay from the pad, and its earliest), an output pad's O1 (to the pad)
  for (const inst of design.insts) {
    const a = arcs(inst, model);
    const clk = clockOf.get(inst.name) || null;
    for (const [i, o, d] of a.comb) { eFrom.push(pid(inst.name, i)); eTo.push(pid(inst.name, o)); eDelay.push(d); eConn.push(-1); }
    for (const [i, d, min] of a.input) if (pinId.has(`${inst.name}\u0000${i}`)) padIns.push([pid(inst.name, i), d, min ?? d]);
    for (const [o, d] of a.output) if (pinId.has(`${inst.name}\u0000${o}`)) padOuts.push([pid(inst.name, o), d]);
    if (!clk) continue;
    const edge = fallingEdge(inst);
    // (an IOB's register pins, a block RAM's ports': their own clock pin's net and edge)
    const at = (p, pin) => { const cp = pin ?? ownClockPins(inst, p).find(x => clockAt.has(`${inst.name}\u0000${x}`)) ?? ioClockPin(p); return cp ? own(clockAt.get(`${inst.name}\u0000${cp}`) || clk, edgeAt(inst, cp)) : own(clk, edge); };
    for (const [o, d] of a.clkToOut) starts.push([pid(inst.name, o), d, ...at(o)]);
    for (const [i, d, h, cp, ff, limit] of a.setup) ends.push([pid(inst.name, i), d, ...at(i, cp), h ?? 0, ff, limit]);
  }
  const P = pinName.length, E = eFrom.length;
  // edges by from-pin, and a topological order (Kahn; pins on a combinational loop are left out)
  const outStart = new Int32Array(P + 1), indeg = new Int32Array(P);
  for (let e = 0; e < E; e++) { outStart[eFrom[e] + 1]++; indeg[eTo[e]]++; }
  for (let p = 0; p < P; p++) outStart[p + 1] += outStart[p];
  const fill = outStart.slice(0, P), outEdge = new Int32Array(E);
  for (let e = 0; e < E; e++) outEdge[fill[eFrom[e]]++] = e;
  const order = [];
  for (let p = 0; p < P; p++) if (!indeg[p]) order.push(p);
  for (let j = 0; j < order.length; j++) for (let x = outStart[order[j]]; x < outStart[order[j] + 1]; x++) { const q = eTo[outEdge[x]]; if (--indeg[q] === 0) order.push(q); }
  const clocks = [...new Set(starts.map(s => s[2]))].sort();
  // a pin's instance's value in a map of clock arrivals (an IOB register's, a block RAM port's: its own clock pin's)
  const clockValue = (m, p) => {
    const { inst, pin } = pinName[p], cp = m?.pin && ownClockPins(instByName.get(inst), pin).find(x => clockAt.has(`${inst}\u0000${x}`));
    // (a pin with a clock pin of its own, on a clock not derived: no skew of the other's)
    return cp && derived.size ? m.pin.get(`${inst}\u0000${cp}`) ?? (m.pin.has(`${inst}\u0000${cp === 'CLKA' ? 'CLKB' : 'CLKA'}`) ? 0 : m.get(inst) ?? 0) : m?.get(inst) ?? 0;
  };

  // the clock's uncertainty in a path to a register, and at a pad (#10699, model.clock.uncertainty: the Spartan-6's), as trce adds it: none
  // in a component's own limit
  const uncertain = model.clock?.uncertainty ?? { path: 0, pad: 0 }, unsure = end => (end[6] ? 0 : uncertain.path);

  function analyze(connDelay, clockAt = null) {
    // (clockAt: the clock's arrival at each instance, its skew in the paths: later at a start, earlier at an end)
    const at = p => clockValue(clockAt, p);
    const delay = Float64Array.from(eDelay);
    for (let e = 0; e < E; e++) if (eConn[e] >= 0) delay[e] = connDelay[eConn[e]];
    const req = new Float64Array(P), prevE = new Int32Array(P);
    const crit = new Float64Array(conns.length), slack = new Float64Array(conns.length).fill(Infinity);
    const perClock = [], passes = [], cross = [];
    // the arrivals from some starts (each at its clock-to-out, its clock's skew added), each pin's last edge in prev
    const propagate = (from, prev) => {
      const arr = new Float64Array(P).fill(-Infinity);
      prev.fill(-1);
      for (const [p, d] of from) if (d + at(p) > arr[p]) arr[p] = d + at(p);
      for (const p of order) {
        if (arr[p] === -Infinity) continue;
        for (let x = outStart[p]; x < outStart[p + 1]; x++) { const e = outEdge[x], q = eTo[e], t = arr[p] + delay[e]; if (t > arr[q]) { arr[q] = t; prev[q] = e; } }
      }
      return arr;
    };
    // the critical path, back from its end (an end: [pin, setup, clock, edge]) in a pass's arrivals
    const traceBack = (arr, wEnd, prev = prevE) => {
      const path = [{ ...pinName[wEnd[0]], kind: 'setup', delay: wEnd[1], arrival: arr[wEnd[0]] + wEnd[1], ...(wEnd[5] && { ff: wEnd[5] }) }];
      for (let p = wEnd[0]; ;) {
        const e = prev[p];
        path.unshift({ ...pinName[p], kind: e < 0 ? 'clock-to-out' : eConn[e] >= 0 ? 'net' : 'logic', delay: e < 0 ? arr[p] : delay[e], arrival: arr[p] });
        if (e < 0) break;
        p = eFrom[e];
      }
      return path;
    };
    for (const clk of clocks) {
      // one pass per launching edge; a path to the other edge counts twice (half a period)
      let best = null;
      for (const launch of [0, 1]) {
        if (!starts.some(s => s[2] === clk && s[3] === launch)) continue;
        const arr = propagate(starts.filter(s => s[2] === clk && s[3] === launch), prevE);
        passes.push({ clock: clk, launch, arr, prev: prevE.slice() });
        // (#601: the slowest path into each other clock's flip-flops of each edge, timed against the two clocks' edges)
        const into = new Map();
        for (const end of ends) {
          if (end[2] === clk || arr[end[0]] === -Infinity) continue;
          const k = `${end[2]}\u0000${end[3]}`, t = arr[end[0]] + end[1] - at(end[0]) + unsure(end);
          if (!into.has(k) || t > into.get(k).t) into.set(k, { t, end });
        }
        for (const { t, end } of into.values()) cross.push({ from: clk, launch, to: end[2], capture: end[3], delay: t, path: traceBack(arr, end) });
        let worst = -Infinity, wEnd = null;
        for (const end of ends) {
          if (end[2] !== clk || arr[end[0]] === -Infinity) continue;
          const t = (arr[end[0]] + end[1] - at(end[0]) + unsure(end)) * (end[3] === launch ? 1 : 2);
          if (t > worst) { worst = t; wEnd = end; }
        }
        if (!wEnd || (best && best.period >= worst)) continue;
        best = { clock: clk, period: worst, path: traceBack(arr, wEnd), half: wEnd[3] !== launch, uncertainty: unsure(wEnd) };
      }
      if (best) perClock.push(best);
    }
    const period = perClock.reduce((a, c) => Math.max(a, c.period), 0);
    // required times against the worst period (half of it at the other edge)
    for (const c of passes) {
      req.fill(Infinity);
      for (const end of ends) { const [p, d, k, ed] = end, r = (ed === c.launch ? period : period / 2) - d + at(p) - unsure(end); if (k === c.clock && r < req[p]) req[p] = r; }
      for (let j = order.length - 1; j >= 0; j--) {
        const p = order[j];
        for (let x = outStart[p]; x < outStart[p + 1]; x++) { const e = outEdge[x], t = req[eTo[e]] - delay[e]; if (t < req[p]) req[p] = t; }
      }
      for (let e = 0; e < E; e++) {
        const ci = eConn[e];
        if (ci < 0 || c.arr[eFrom[e]] === -Infinity || req[eTo[e]] === Infinity) continue;
        const s = req[eTo[e]] - c.arr[eFrom[e]] - delay[e];
        if (s < slack[ci]) slack[ci] = s;
      }
    }
    for (let ci = 0; ci < conns.length; ci++) crit[ci] = period > 0 && slack[ci] < Infinity ? Math.max(0, Math.min(1, 1 - slack[ci] / period)) : 0;
    // the n slowest paths of each clock's flip-flops (#3178): the worst into each end, slowest first; delay: from the
    // clock's edge to the end's setup, period: what it asks of the clock (twice the delay between its two edges).
    // Between two chosen points: from (a start's { inst, pin } -> whether it is one: its own passes) and to (an end's);
    // registers: the worst into each flip-flop a pin ends in (an F pin's own and, by the carry, FFY, #10426), not into the pin
    const paths = (n = 10, { from = null, to = null, registers = false } = {}) => {
      const worst = new Map();
      const own = !from ? passes : passes.flatMap(c => {
        const sel = starts.filter(s => s[2] === c.clock && s[3] === c.launch && from(pinName[s[0]]));
        if (!sel.length) return [];
        const prev = new Int32Array(P);
        return [{ clock: c.clock, launch: c.launch, arr: propagate(sel, prev), prev }];
      });
      for (const c of own) {
        for (const end of ends) {
          if (end[2] !== c.clock || c.arr[end[0]] === -Infinity || (to && !to(pinName[end[0]]))) continue;
          const half = end[3] !== c.launch, delay = c.arr[end[0]] + end[1] - at(end[0]) + unsure(end), per = delay * (half ? 2 : 1);
          const k = `${end[0]}\u0000${end[2]}\u0000${registers && end[5] || ''}`;
          if (!worst.has(k) || per > worst.get(k).period) worst.set(k, { clock: c.clock, delay, period: per, half, end, c });
        }
      }
      return [...worst.values()].sort((a, b) => b.period - a.period).slice(0, n)
        .map(w => ({ clock: w.clock, delay: w.delay, period: w.period, half: w.half, path: traceBack(w.c.arr, w.end, w.c.prev) }));
    };
    // (the flip-flops' clock-to-out pins and setup pins: the points the paths go between)
    const pins = () => ({ starts: starts.map(s => pinName[s[0]]), ends: ends.map(e => pinName[e[0]]) });
    return { period, clocks: perClock.map(c => ({ clock: c.clock, period: c.period, path: c.path, half: c.half, ...(c.uncertainty && { uncertainty: c.uncertainty }) })), cross, crit, slack, paths, pins };
  }

  // The paths at the pads and the hold check (#26), apart from the period: clockArr (Map instance -> the arrival of
  // its clock at its clock pin from the clock's pad, ns: clockArrivals) gives each flip-flop its clock's time.
  // - inputs: [{ pad, clock, setup, hold, path }]: an input pad to the setups of a clock's flip-flops, the data's
  //   arrival plus the setup minus the clock's earliest arrival there (clockArr.early, else minNet x it: trce's
  //   "pad to setup", what OFFSET IN BEFORE bounds), and the hold: the clock's arrival (clockArr.hold, else its latest) less the data's earliest
  //   (from the pad's earliest delay, as the flip-flops' hold paths below) and the end's hold margin; an asynchronous set / reset
  //   is not a data input (trce leaves it out);
  // - outputs: [{ pad, clock, delay, path }]: the clock's pad through a flip-flop of that clock to an output pad
  //   (trce's "clock to pad", OFFSET OUT AFTER);
  // - padToPad: [{ from, to, delay, path }]: an input pad through logic only to an output pad;
  // - hold: [{ clock, slack, path }]: the shortest path from a flip-flop to a flip-flop of the same clock and edge,
  //   at its earliest, plus the end's hold margin, less the clock's skew between the two (#2224), as trce's hold paths
  //   (#2226: trce's earliest delays, model.clock.minLogic x the logic's and minNet x the wires'; a model without them,
  //   minScale x the path less model.clock.hold).
  // A flip-flop with no clock arrival (a clock made by logic) is left out of inputs and outputs.
  function pads(connDelay, clockArr = new Map()) {
    const delay = Float64Array.from(eDelay);
    for (let e = 0; e < E; e++) if (eConn[e] >= 0) delay[e] = connDelay[eConn[e]];
    // (the hold check's earliest delays, #2226: the logic's and the wires' scaled apart)
    const { minLogic, minNet } = model.clock, byKind = minNet !== undefined;
    const early = byKind ? delay.map((d, e) => d * (eConn[e] >= 0 ? minNet : minLogic)) : delay;
    const arr = new Float64Array(P), prevE = new Int32Array(P);
    let cur = delay;
    const run = (seeds, min = false, dl = delay) => {
      cur = dl;
      arr.fill(min ? Infinity : -Infinity);
      prevE.fill(-1);
      for (const [p, t] of seeds) if (min ? t < arr[p] : t > arr[p]) arr[p] = t;
      for (const p of order) {
        if (!Number.isFinite(arr[p])) continue;
        for (let x = outStart[p]; x < outStart[p + 1]; x++) {
          const e = outEdge[x], q = eTo[e], t = arr[p] + dl[e];
          if (min ? t < arr[q] : t > arr[q]) { arr[q] = t; prevE[q] = e; }
        }
      }
    };
    const trace = (end, kind, d, start) => {
      const path = [{ ...pinName[end], kind, delay: d, arrival: arr[end] + d }];
      for (let p = end; ;) {
        const e = prevE[p];
        path.unshift({ ...pinName[p], kind: e < 0 ? start : eConn[e] >= 0 ? 'net' : 'logic', delay: e < 0 ? arr[p] : cur[e], arrival: arr[p] });
        if (e < 0) break;
        p = eFrom[e];
      }
      return path;
    };
    const out = { inputs: [], outputs: [], padToPad: [], hold: [] };
    const known = pin => clockArr.has(pinName[pin].inst);
    const { minScale: sc = minNet, hold: Th } = model.clock;
    const isAsync = q => pinName[q].pin === 'SR' && instByName.get(pinName[q].inst)?.cfg?.some(c => c.attr === 'SYNC_ATTR' && c.value === 'ASYNC');
    const dataEnds = ends.filter(([q]) => !isAsync(q));
    for (const [p, d, min] of padIns) {
      run([[p, min]], true, early);
      const first = Float64Array.from(arr);
      run([[p, d]]);
      const pad = pinName[p].inst;
      for (const clk of clocks) {
        let w = null, hold = -Infinity;
        for (const [e, su, c, , h] of dataEnds) {
          if (c !== clk || !Number.isFinite(arr[e]) || !known(e)) continue;
          const ca = clockArr.get(pinName[e].inst), t = arr[e] + su - (clockArr.early?.get(pinName[e].inst) ?? sc * ca) + uncertain.pad;
          if (!w || t > w.t) w = { t, e, su };
          hold = Math.max(hold, (clockArr.hold?.get(pinName[e].inst) ?? ca) - (byKind ? first[e] + h : sc * first[e] - Th));
        }
        if (w) out.inputs.push({ pad, clock: clk, setup: w.t, hold, path: trace(w.e, 'setup', w.su, 'pad') });
      }
      for (const [o, d2] of padOuts) if (Number.isFinite(arr[o])) out.padToPad.push({ from: pad, to: pinName[o].inst, delay: arr[o] + d2, path: trace(o, 'pad', d2, 'pad') });
    }
    for (const clk of clocks) {
      run(starts.filter(([p, , c]) => c === clk && known(p)).map(([p, d]) => [p, clockArr.get(pinName[p].inst) + d]));
      for (const [o, d2] of padOuts) if (Number.isFinite(arr[o])) out.outputs.push({ pad: pinName[o].inst, clock: clk, delay: arr[o] + d2 + uncertain.pad, path: trace(o, 'pad', d2, 'clock-to-out') });
      // hold: the shortest path, per launching edge, into the flip-flops of that edge
      // (#2224: a clock's detour through general routing, clockArr.skew, later at the launch and at the capture)
      const sk = p => clockValue(clockArr.skew, p);
      let w = null;
      for (const launch of [0, 1]) {
        const seeds = starts.filter(([, , c, ed]) => c === clk && ed === launch);
        if (!seeds.length) continue;
        run(seeds.map(([p, d]) => [p, (byKind ? minLogic * d : d) + sk(p)]), true, early);
        for (const [e, , c, ed, h] of dataEnds) {
          if (c !== clk || ed !== launch || !Number.isFinite(arr[e])) continue;
          const slack = byKind ? arr[e] + h - sk(e) : sc * arr[e] - Th - sk(e);
          if (!w || slack < w.slack) w = { clock: clk, slack, path: trace(e, 'hold', byKind ? h : -Th, 'clock-to-out') };
        }
      }
      if (w) out.hold.push(w);
    }
    return out;
  }
  return { conns, connIndex, pins: pinName, derived, analyze, pads };
}

/**
 * The derived clocks (#9892: another clock through a LUT) in a design's clock arrivals (clockArrivals'): the skew of their
 * loads after their clock's (derivedSkew's, returned), and their arrival from the pad, the clock's own with it.
 */
function addDerivedClocks(arr, design, device, tg, model) {
  const inst = new Map(design.insts.map(i => [i.name, i])), trees = new Map();
  const node = p => { const i = inst.get(p.inst); return i?.placed ? device.sitePinNode(i.site, p.pin) : -1; };
  const route = (n, load) => {
    const s = node(n.outpins[0]), k = node(load);
    if (!trees.has(n)) trees.set(n, n.pips.length && s >= 0 ? netTree(n.pips, [s], device) : null);
    return { s, k, tree: trees.get(n), path: trees.get(n) && k >= 0 ? treePath(trees.get(n), k) : null };
  };
  const sc = model.clock.minNet;
  const d = derivedSkew(design, tg.derived, CLOCK_PIN, {
    wire: (n, load) => { const { s, k, tree, path } = route(n, load); return path ? pathDelay(path, tree, device, model) : s >= 0 && k >= 0 ? distanceDelay(s, k, device, model) : 0; },
    lut: (name, from, to) => instArcs(inst.get(name), model).comb.find(a => a[0] === from && a[1] === to)?.[2] ?? 0,
    // (the buffer and its global line: a pad's clock less its input buffer; the wire between the two is counted in it)
    buffer: model.clock.buffer[0],
    line: (n, load) => { const { tree, path } = route(n, load); return (path && clockDetour(path, tree, device, model)) || 0; },
  });
  const loads = net => design.nets.find(n => n.name === net).inpins.filter(p => CLOCK_PIN.test(p.pin));
  for (const c of d.clocks) {
    const of = loads(c.clock).find(p => arr.has(p.inst))?.inst, off = arr.skew.get(of) ?? 0;
    for (const p of loads(c.net)) {
      const s = d.pin.get(`${p.inst}\u0000${p.pin}`);
      if (d.inst.has(p.inst)) arr.skew.set(p.inst, s);
      if (of === undefined || arr.has(p.inst)) continue;
      arr.set(p.inst, arr.get(of) - off + s); arr.early.set(p.inst, arr.early.get(of) - sc * off + sc * s); arr.hold.set(p.inst, arr.hold.get(of) - off + s);
    }
  }
  if (d.pin.size) arr.skew.pin = d.pin;
  return d.clocks;
}

/**
 * The arrival of each instance's clock at its clock pin (CLK, CLKA / CLKB, an IOB's ICLK1 / OTCLK1), from the clock's pad (ns): the input
 * pad's delay and the routed (or estimated) delays of the nets on the way; through a global buffer, model.clock.buffer after
 * the pad's own delay for every load (the global lines reach them all at once, #26). Through a DCM (#601): the arrival at its CLKIN plus
 * model.clock.dcm (deskewed: earlier than the pad's own global clock), and the output's phase (clockSources' first
 * edge, o x the port's PERIOD; clocks: parseUcf().clocks, no phase without one), as trce's clock arrival. A clock made
 * by logic has none (left out). Map instance name -> ns, the latest; its .early and .hold: Map instance name -> ns, the
 * earliest (an input's setup) and the one of its hold (a pad's clock: the latest; a DCM's, model.clock.dcm's).
 */
export function clockArrivals(design, device, model = SPEED_4, clocks = []) {
  const inst = new Map(design.insts.map(i => [i.name, i]));
  const pinNode = p => { const i = inst.get(p.inst); return i && i.placed ? device.sitePinNode(i.site, p.pin) : -1; };
  const netOfPin = new Map();   // 'inst\0pin' -> net (inputs)
  for (const n of design.nets) for (const p of n.inpins) netOfPin.set(`${p.inst}\u0000${p.pin}`, n);
  const { minNet: sc, buffer: B, dcm: D } = model.clock;
  const src = clockSources(design);
  const periodOf = new Map(clocks.map(k => [String(k.net).toLowerCase(), k.period]));
  const at = new Map();         // net name -> Map 'inst\0pin' -> [latest, earliest, hold] arrival at that load
  // a DCM's clocks, from the arrival at its CLKIN: [latest, earliest, hold]
  const dcmOut = (di, depth) => {
    const n = netOfPin.get(`${di.name}\u0000CLKIN`);
    const a = n && loadsOf(n, depth + 1)?.get(`${di.name}\u0000CLKIN`);
    if (!a) return null;
    const drv = inst.get(n.outpins[0]?.inst), fromPad = !!drv && /^(IOB|IBUF|DIFF[MS]I?)$/.test(drv.type);
    const taps = 7 - (parseInt(di.cfg?.find(c => c.attr === 'DESKEW_ADJUST')?.value ?? '7', 10) || 0);
    return a.map((x, k) => x + (fromPad ? D.pad : D.global)[k] + taps * D.tap[k]);
  };
  const loadsOf = (n, depth = 0) => {
    if (at.has(n.name)) return at.get(n.name);
    at.set(n.name, null);
    const drv = n.outpins[0], di = drv && inst.get(drv.inst);
    if (di && /^BUFG/.test(di.type) && depth < 8) {
      const pin = netOfPin.has(`${di.name}\u0000I0`) ? 'I0' : 'I', inNet = netOfPin.get(`${di.name}\u0000${pin}`);
      const from = inNet && inst.get(inNet.outpins[0]?.inst);
      // a global buffer's loads: all at once (trce: no clock skew on the global lines, #26); a pad's clock the
      // buffer's delay after the pad's; a DCM's deskewed, then its phase, and a falling-edge flip-flop's edge half the output's period later
      // (trce times it from that edge, not from the pad's falling one)
      let g = null, half = 0;
      if (from && /^DCM/.test(from.type)) {
        const a = dcmOut(from, depth), s = src.get(n.name), T = s && periodOf.get(String(s.port).toLowerCase());
        if (a) g = T ? a.map(x => x + s.o * T) : a;
        if (T) half = s.f * T / 2;
      } else if (inNet && loadsOf(inNet, depth + 1)?.get(`${di.name}\u0000${pin}`)) {
        const { Tiopi, early } = padDelays(from, model);
        g = [Tiopi + B[0], early + B[1], Tiopi + B[0]];
      }
      if (!g) return null;
      // (#2224: a load the global lines do not reach, routed off them through general routing, later by its detour)
      const s0 = pinNode(drv), tree = n.pips.length && s0 >= 0 ? netTree(n.pips, [s0], device) : null;
      const m = new Map(n.inpins.map(p => {
        const h = half && inst.has(p.inst) && edgeAt(inst.get(p.inst), p.pin) ? half : 0;
        const sink = tree && CLOCK_PIN.test(p.pin) ? pinNode(p) : -1, path = sink >= 0 ? treePath(tree, sink) : null;
        const off = path ? clockDetour(path, tree, device, model) : null;
        if (off === null) return [`${p.inst}\u0000${p.pin}`, h ? g.map(x => x + h) : g];
        const a = [g[0] + h + off, g[1] + h + sc * off, g[2] + h + off];
        a.skew = off;
        a.detour = true;
        return [`${p.inst}\u0000${p.pin}`, a];
      }));
      at.set(n.name, m);
      return m;
    }
    if (!di || !/^(IOB|IBUF|DIFF[MS]I?)$/.test(di.type)) return null;
    const s0 = pinNode(drv);
    const tree = n.pips.length && s0 >= 0 ? netTree(n.pips, [s0], device) : null;
    const m = new Map(), { Tiopi, early } = padDelays(di, model);
    for (const p of n.inpins) {
      const sink = pinNode(p);
      const path = tree && sink >= 0 ? treePath(tree, sink) : null;
      const w = path ? pathDelay(path, tree, device, model) : s0 >= 0 && sink >= 0 ? distanceDelay(s0, sink, device, model) : 0;
      m.set(`${p.inst}\u0000${p.pin}`, [Tiopi + w, early + sc * w, Tiopi + w]);
    }
    at.set(n.name, m);
    return m;
  };
  const out = new Map();
  out.early = new Map();
  out.hold = new Map();
  out.skew = new Map();
  out.detours = [];
  for (const n of design.nets) {
    let pins = 0, worst = 0;
    for (const p of n.inpins) {
      if (!CLOCK_PIN.test(p.pin)) continue;
      const a = loadsOf(n)?.get(`${p.inst}\u0000${p.pin}`);
      if (a?.detour) { pins++; worst = Math.max(worst, a.skew); }
      if (!a || out.has(p.inst)) continue;
      out.set(p.inst, a[0]); out.early.set(p.inst, a[1]); out.hold.set(p.inst, a[2]);
      if (a.skew) out.skew.set(p.inst, a.skew);
    }
    if (pins) out.detours.push({ clock: n.name, pins, of: n.inpins.filter(p => CLOCK_PIN.test(p.pin)).length, skew: worst });
  }
  return out;
}

// the wires of general routing (a block RAM's BRAM_CLK, an I/O tile's IOIS_CLK: the global lines' own way into a pin)
const GENERAL = new Set([WIRE.OMUX, WIRE.DOUBLE, WIRE.HEX, WIRE.LONG]);

/**
 * The detour of a global clock's load through general routing (#2224): null when the path from the global buffer to the
 * clock pin stays on the global lines (trce: no clock skew between their loads); else how much later than on them the
 * clock arrives there, ISE's delay of that connection less a global line's (model.clock.detour, fitted to trce's clock
 * paths).
 */
function clockDetour(path, tree, device, model = SPEED_4) {
  const cls = nodeClasses(device);
  const k = path.findIndex(n => GENERAL.has(cls[n]));
  if (k < 0) return null;
  // the general wires from where it leaves the global lines, as a data connection's
  let d = 0;
  for (let j = k; j < path.length; j++) d += model.wire[cls[path[j]]] + model.branch[cls[path[j]]] * Math.max(0, (tree.children.get(path[j]) || 0) - 1);
  const [a, b] = model.clock.detour;
  return Math.max(0, a + b * d);
}

/** The delay of every connection of a timing graph from the routing of the design (Float64Array);
 *  a connection not routed (no PIPs, or not reached by them) is estimated from the distance. */
export function routedDelays(design, device, tg, model = SPEED_4) {
  const instByName = new Map(design.insts.map(i => [i.name, i]));
  const pinNode = p => { const i = instByName.get(p.inst); return i && i.placed ? device.sitePinNode(i.site, p.pin) : -1; };
  const netByName = new Map(design.nets.map(n => [n.name, n]));
  const byNet = new Map();
  tg.conns.forEach((c, i) => { if (!byNet.has(c.net)) byNet.set(c.net, []); byNet.get(c.net).push(i); });
  const connDelay = new Float64Array(tg.conns.length);
  for (const [name, idx] of byNet) {
    const net = netByName.get(name);
    const src = pinNode(net.outpins[0]);
    const tree = net.pips.length && src >= 0 ? netTree(net.pips, [src], device) : null;
    for (const i of idx) {
      const sink = pinNode(tg.conns[i].toPin);
      const path = tree && sink >= 0 ? treePath(tree, sink) : null;
      connDelay[i] = path ? pathDelay(path, tree, device, model) : src >= 0 && sink >= 0 ? distanceDelay(src, sink, device, model) : 0;
    }
  }
  return connDelay;
}

/**
 * Static timing analysis of a placed (and routed) design: connection delays from the routing (the
 * nets' PIPs) or, for a net without them, from the distance. opts: { model, clocks (parseUcf().clocks: the phases of
 * a DCM's clocks at the pads, #601) }. Returns timingGraph's analysis plus
 * conns: [{ net, from: 'inst.pin', to, delay, slack, crit }] and pads (timingGraph's pads(): the paths at the
 * pads and the hold check, #26).
 */
export function analyzeTiming(design, device, opts = {}) {
  const model = opts.model || SPEED_4;
  const tg = timingGraph(design, model);
  const connDelay = routedDelays(design, device, tg, model);
  // (opts.clocks: the UCF's PERIOD constraints, parseUcf().clocks: a DCM output's phase in its clock's arrival, #601)
  const arr = clockArrivals(design, device, model, opts.clocks || []);
  const derived = addDerivedClocks(arr, design, device, tg, model);
  // the skew of a global clock's loads reached through general routing (#2224; none on the global lines)
  const r = tg.analyze(connDelay, arr.skew);
  r.conns = tg.conns.map((c, i) => ({ net: c.net, from: `${c.fromPin.inst}.${c.fromPin.pin}`, to: `${c.toPin.inst}.${c.toPin.pin}`, delay: connDelay[i], slack: r.slack[i], crit: r.crit[i] }));
  r.detours = arr.detours;
  r.derived = derived;
  // the pads' paths and the hold check (#26), apart from the period
  r.pads = tg.pads(connDelay, arr);
  return r;
}
