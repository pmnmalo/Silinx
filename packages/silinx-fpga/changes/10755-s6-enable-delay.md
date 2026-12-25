In detail:

- **The Spartan-6's timing report has the paths to a pad's output enable (part of #10755).** A path that ends at a tri-state or bidirectional
  pin's enable was left out; it is reported as an output's, with ISE's delays: the pad's own is its data's (trce's Tiotp and Tioop are the same on
  all 884 pads measured), and the wires to it were fitted to ISE's (on pads kept out of the fit, those over 0.1 ns too fast fall from 87 to 2 of
  228 at -3, and from 70 to 4 of 98 at -2). An LVCMOS33 output at 24 mA has its own delay, up to 0.18 ns shorter than 16 mA's, which it had.
  Tests: s6-pads-ise.
