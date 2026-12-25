// The Spartan-6's pads' own delays by I/O standard, drive and slew (#10777), written in the models by fit-model6.mjs: an
// input's Tiopi and an output's Tioop (ns, slow corner), by grade. Tioop: a row for each slew (SLOW, FAST, QUIETIO), a
// column for each drive (2, 4, 6, 8, 12, 16 mA; LVCMOS12 and LVCMOS15 to 8; LVCMOS33 to 24, #10755). Measured on an output pad or more of each,
// from ISE's trce -a and reportgen -delay on designs routed here: a pad's clock-to-pad time in trce's data sheet less the
// clock's arrival at its flip-flop, the flip-flop's Tcko, its net and the uncertainty; every pad of a combination gives the
// same figure to the ps, as do the paths trce writes out. Tiopi: from those paths; -2's LVCMOS15 and LVCMOS18 and -3's
// LVCMOS15 from the inputs' setup times (to 0.01 ns).
// An output enable's (Tiotp) is Tioop, to the ps, at every standard, drive and slew measured (#10755, fit-tristate6.mjs).
export const PAD_ARCS = {
  3: {
    LVCMOS12: { Tiopi: 0.88, Tioop: [[4.971, 2.831, 2.761, 2.331], [3.451, 2.341, 1.781, 1.671], [6.391, 4.971, 4.641, 4.221]] },
    LVCMOS15: { Tiopi: 0.95, Tioop: [[4.171, 3.411, 2.281, 2.291], [3.281, 2.261, 1.771, 1.721], [5.461, 4.601, 4.061, 3.901]] },
    LVCMOS18: { Tiopi: 1.15, Tioop: [[4.611, 3.681, 2.991, 2.181, 1.981, 1.981], [3.581, 2.381, 1.871, 1.801, 1.701, 1.701], [5.911, 4.731, 4.041, 3.701, 3.341, 3.191]] },
    LVCMOS25: { Tiopi: 0.79, Tioop: [[3.771, 2.781, 2.721, 2.471, 2.001, 2.001], [3.341, 2.241, 2.081, 2.011, 1.551, 1.551], [4.801, 3.691, 3.451, 3.191, 2.821, 2.631]] },
    LVCMOS33: { Tiopi: 1.31, Tioop: [[4.361, 2.971, 2.571, 2.641, 2.381, 2.301, 2.271], [3.751, 2.471, 2.311, 2.061, 1.641, 1.641, 1.641], [5.391, 4.021, 3.501, 3.361, 2.931, 2.761, 2.581]] },
    LVTTL: { Tiopi: 1.364, Tioop: [[4.351, 3.161, 2.751, 2.581, 2.571, 2.381], [3.771, 2.481, 2.431, 2.311, 1.821, 1.821], [5.381, 4.281, 3.741, 3.221, 3.271, 2.931]] },
  },
  2: {
    LVCMOS12: { Tiopi: 1.127, Tioop: [[5.312, 3.172, 3.102, 2.672], [3.792, 2.682, 2.122, 2.012], [6.732, 5.312, 4.982, 4.562]] },
    LVCMOS15: { Tiopi: 1.197, Tioop: [[4.512, 3.752, 2.622, 2.632], [3.622, 2.602, 2.112, 2.062], [5.802, 4.942, 4.402, 4.242]] },
    LVCMOS18: { Tiopi: 1.387, Tioop: [[4.952, 4.022, 3.332, 2.522, 2.322, 2.322], [3.922, 2.722, 2.212, 2.142, 2.042, 2.042], [6.252, 5.072, 4.382, 4.042, 3.682, 3.532]] },
    LVCMOS25: { Tiopi: 1.037, Tioop: [[4.112, 3.122, 3.062, 2.812, 2.342, 2.342], [3.682, 2.582, 2.422, 2.352, 1.892, 1.892], [5.142, 4.032, 3.792, 3.532, 3.162, 2.972]] },
    LVCMOS33: { Tiopi: 1.557, Tioop: [[4.702, 3.312, 2.912, 2.982, 2.722, 2.642, 2.612], [4.092, 2.812, 2.652, 2.402, 1.982, 1.982, 1.982], [5.732, 4.362, 3.842, 3.702, 3.272, 3.102, 2.922]] },
    LVTTL: { Tiopi: 1.547, Tioop: [[4.692, 3.502, 3.092, 2.922, 2.912, 2.722], [4.112, 2.822, 2.772, 2.652, 2.162, 2.162], [5.722, 4.622, 4.082, 3.562, 3.612, 3.272]] },
  },
};
