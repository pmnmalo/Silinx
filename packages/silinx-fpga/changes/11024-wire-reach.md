In short:

- Spartan-3E: the pads' setup, hold and clock to pad are nearer ISE's; the minimum periods stay as they were, but for a few designs.

In detail:

- **What a wire crosses (#11024):** a hex across a block RAM column takes 0.105 ns more, across the DCMs' 0.307, one that turns at the die's
  edge 0.280, a long line 0.010 a tile; the wires into and out of the pads, and the DCMs' arrivals, fitted again with them. Against
  ISE's on designs in no fit, connections more than 0.3 ns off go from 62 to 25 of 10,703. The rms error of 150 inputs' setup goes from
  0.186 to 0.139 ns, their hold's from 0.167 to 0.125, 173 outputs' clock to pad from 0.150 to 0.139, and the paths between two DCM
  clocks from 0.179 to 0.033.
- Worse: on the XC3S100E 14 of those connections are over 0.3 ns off, 5 before, most of them of one net (#11072), and micro80's period
  is 2.2 % over ISE's, 1.2 before. Two outputs' clock to pad are early by up to 0.525 ns, 0.493 before. nextpnr's own delays are as
  before. Tests: fpga-wire-reach, fpga-timing, s3e-pads-trce, s3e-ioregs-trce.
