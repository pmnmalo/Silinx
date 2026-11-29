In short:

- **The Atlys's Spartan-6 routes in seconds on every seed:** on some placements, nextpnr took 60 to 100 s to route a
  design whose nets cross the middle of the XC6SLX45's die; it now takes under 2 s.

In detail:

- **Spartan-6 routing round the XC6SLX45's hole (#6061):** in rows 0 to 35 of the XC6SLX45, no general wire crosses
  columns 25 to 34, and a second such hole lies at columns 53 to 71 from row 2 (the area of the LX45T's GTPs and PCIe
  block). Only the clock rows' wires cross them. Router 2's bounding box of an arc from one side to the other stayed in those rows, so its only way
  across was one global clock line, through a PLL's input and a BUFH. On seeds 4 and 10 of
  `test/s6-pad-paths-lib.mjs`'s design, q<0> and q<1> fought over it: 11 wires overused for 42 iterations. nextpnr-spartan6
  0.5.3 (pmnmalo/nextpnr-spartan#60) widens such a box to the nearest rows where a general wire crosses, so seed 4's
  route takes 1.6 s (was 56–100 s). No box on the XC6SLX16 changes. The Atlys's Verilog case of
  `test/s6-pad-paths-atlys.test.js` is back on seeds 4 to 6 (#6040 had moved it to 7 to 9); its VHDL case stays on 7 to 9,
  whose placements take a third less (both from seed 4 took 590 s of their 600 on GitHub's runners). Seed 4's placement is the only one of seeds 1 to 9 to put a
  port without a LOC on one of #3349's pads (`q<3>` on C11). Measured on one process: placements 45–47 s a seed, routes
  1.6 s (seed 4), 0.3 s and 0.2 s (seeds 5 and 6), 154 s for the file. Its assertions, the warnings among them, are
  unchanged.
