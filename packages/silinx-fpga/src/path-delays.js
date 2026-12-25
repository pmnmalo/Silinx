// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only (NOTICE)
// The delays of the estimated critical path (#6765: out of synth-open-path.js, which re-exports them): a
// connection's by its driver and fan-out, and the carry chain's; the estimate (synth-open-path.js pathEnds) and the
// packer's criticality before placement (fpga/pack.js connectionCriticality) both read them, so the two keep one model.

// A connection's delay by its driver and fan-out (#6682), fitted on the routed critical paths of the examples (nextpnr's
// placement, Silinx's static timing; the Basys2-250 and Nexys2-1200 at Fast and Speed, 1457 nets): out of a LUT (or a
// MUXF, the carry chain) 0.47 + 0.08 log2(fan-out): 0.52 ns a net of one load, 0.56 of 2 to 4, 0.65 of 5 to 16, 0.86 of
// more; out of a flip-flop 0.85 whatever its fan-out (a register's loads spread). A fixed 0.45 before #6682: the paths
// 11 % short on average, up to 24 % those of LUTs alone (uart, pong, traffic), more the more connections they cross.
export const NET = { base: 0.47, perLog2: 0.08, ff: 0.85 };
// The carry chain (#5698), by trce's arcs of the slice (fpga/timing.js, the SLICEL's): a LUT into its MUXCY's S, then the
// slice's COUT: Topcyf 1.162 (F, through the G stage's MUXCY too) and Topcyg 1.00-1.13 (G), so s 0.40 after the LUT's
// 0.70; a stage of the chain, CIN -> COUT, Tbyp 0.118 a slice of two stages: ci 0.06 a MUXCY; the chain left for logic
// (its MUXCY's O into another slice: on XB or YB, Tcinxb 0.404 and Tcinyb 0.542, #10388): exit 0.44 more; a LUT into its XORCY, Topx 1.06-1.12
// (F) and Togy 1.23-1.29 (G): li 0.50 after the LUT; the chain into the XORCY, Tcinx 0.46 (F) and Tciny 0.87 (G, through
// the F stage): xorCi 0.46; the chain's carry in from logic (BX, Tbxcy 1.10, Tbxxor 1.0): bx 1.0. The model before #5698
// (s 0.25, ci 0.12, li 0.15, no exit, bx 0.12 or 0.46) was 0.21 ns short at each entry and 0.4 at each exit: lock's
// carry netlist (its comparisons on four chains) estimated 10.07 ns, routed 11.68, where its comparisons as logic routed faster.
export const CARRY = { s: 0.40, ci: 0.06, exit: 0.44, li: 0.50, xorCi: 0.46, bx: 1.0 };
/** A connection's delay (ns) out of its driver (ff: a flip-flop's or a latch's output) to its `loads` input pins. */
export const netDelay = (ff, loads) => (ff ? NET.ff : NET.base + NET.perLog2 * Math.log2(Math.max(1, loads || 1)));
