// The Spartan-6's carry chain's delays (#10432) by speed grade and by the slice's tile (the X slices have no chain), ns,
// the slowest trce gives, read by hand from its reports of designs routed by ISE (24 December 2026: adders, counters and the
// reports there were; the designs kept out of the fit are in the pull request). fit-model6.mjs puts them in the models it writes.
//   op, o5, x, init: from a LUT's input that selects at stage a to d (its O6), from one that is the chain's data through O5,
//     from the bypass that is the chain's data, from AX as the chain's first carry in (PRECYINIT): each { a … d: the setup of
//     stage A's to D's flip-flop through the XOR (null: no such path) }, and cout, to the carry out
//   cin: CIN to each stage's flip-flop; byp: CIN to the carry out
//   mux: how much sooner than the flip-flop's setup the XOR's output is on the slice's multiplexer; cy: the carry's own
//     output there (CY) after the XOR's
// Not measured, by the other tile's or grade's: CLEXL -3: o5, init; CLEXM -2: o5, init, mux (0); init's a in all.
const n = null;
export const CARRY_ARCS = {
  3: {
    CLEXL: {
      op: { a: [0.446, 0.501, 0.602, 0.619], b: [n, 0.437, 0.583, 0.606], c: [n, n, 0.461, 0.48], d: [n, n, n, 0.443], cout: [0.395, 0.375, 0.295, 0.26] },
      o5: { a: [n, 0.504, 0.6, 0.617], b: [n, n, 0.554, 0.563], c: [n, n, n, 0.52], d: [n, n, n, n], cout: [0.402, 0.312, 0.298, 0.26] },
      x: { a: [n, 0.319, 0.413, 0.438], b: [n, n, 0.386, 0.379], c: [n, n, n, 0.328], d: [n, n, n, n], cout: [0.225, 0.157, 0.107, 0.097] },
      init: { a: [0.346, 0.429, 0.419, 0.483], cout: [0.234] },
      cin: [0.246, 0.329, 0.341, 0.341], byp: 0.076, mux: 0.069, cy: 0.072,
    },
    CLEXM: {
      op: { a: [0.382, 0.451, 0.549, 0.578], b: [n, 0.388, 0.538, 0.583], c: [n, n, 0.425, 0.447], d: [n, n, n, 0.405], cout: [0.379, 0.38, 0.277, 0.261] },
      o5: { a: [n, 0.454, 0.547, 0.576], b: [n, n, 0.509, 0.54], c: [n, n, n, 0.487], d: [n, n, n, n], cout: [0.386, 0.312, 0.28, 0.261] },
      x: { a: [n, 0.267, 0.36, 0.389], b: [n, n, 0.322, 0.353], c: [n, n, n, 0.3], d: [n, n, n, n], cout: [0.199, 0.125, 0.093, 0.087] },
      init: { a: [0.271, 0.361, 0.351, 0.415], cout: [0.208] },
      cin: [0.214, 0.304, 0.273, 0.314], byp: 0.076, mux: 0.01, cy: 0.072,
    },
  },
  2: {
    CLEXL: {
      op: { a: [0.479, 0.549, 0.666, 0.697], b: [n, 0.458, 0.643, 0.674], c: [n, n, 0.499, 0.523], d: [n, n, n, 0.476], cout: [0.472, 0.448, 0.325, 0.29] },
      o5: { a: [n, 0.554, 0.654, 0.699], b: [n, n, 0.584, 0.612], c: [n, n, n, 0.525], d: [n, n, n, n], cout: [0.495, 0.411, 0.348, 0.29] },
      x: { a: [n, 0.34, 0.44, 0.485], b: [n, n, 0.37, 0.398], c: [n, n, n, 0.311], d: [n, n, n, n], cout: [0.281, 0.197, 0.134, 0.121] },
      init: { a: [0.366, 0.433, 0.436, 0.522], cout: [0.259] },
      cin: [0.24, 0.307, 0.319, 0.319], byp: 0.091, mux: 0.03, cy: 0.09,
    },
    CLEXM: {
      op: { a: [0.449, 0.525, 0.626, 0.66], b: [n, 0.457, 0.643, 0.688], c: [n, n, 0.488, 0.529], d: [n, n, n, 0.456], cout: [0.474, 0.483, 0.328, 0.312] },
      o5: { a: [n, 0.554, 0.654, 0.699], b: [n, n, 0.584, 0.612], c: [n, n, n, 0.525], d: [n, n, n, n], cout: [0.495, 0.411, 0.348, 0.312] },
      x: { a: [n, 0.285, 0.384, 0.431], b: [n, n, 0.369, 0.396], c: [n, n, n, 0.326], d: [n, n, n, n], cout: [0.248, 0.156, 0.117, 0.109] },
      init: { a: [0.366, 0.433, 0.436, 0.522], cout: [0.259] },
      cin: [0.213, 0.303, 0.272, 0.313], byp: 0.091, mux: 0, cy: 0.09,
    },
  },
};

/** A model's arcs with the grade's chain: a slice's by its site class, CLEXL's, the slower, with none (not placed yet). */
export const withCarry = (arcs, grade) => ({ ...arcs, carry: CARRY_ARCS[grade].CLEXL,
  classes: Object.fromEntries(Object.entries(arcs.classes).map(([c, t]) => [c, { ...t, ...(/ lm$/.test(c) ? { carry: CARRY_ARCS[grade][c.slice(0, 5)] } : {}) }])) });
