In short:

- **Ports declared `0 to 7` or `7 downto 4` get the right pins:** with the Silinx toolchain, a port of the top module whose range did
  not end `downto 0` had its bits on the wrong pins, or on none. Releases 16.0.0 and 16.1.0 have this fault. A design built with
  them has to be synthesized again (**Rerun** on Synthesize), and if you exchanged pins in your constraints file to make up for it, put them back.

In detail:

- **A top port of any declared range has the pins that the constraints give its bits (#11628)**, on every family of the Silinx
  toolchain, in VHDL and in Verilog. A port `(0 to n)` or `[0:n]` was built with its bits in the opposite order, with no message. One
  that does not go down to 0 had its pins left out, on the Spartan-3E with no message, on the other families with a warning or an
  error about ports `y[0]`, `y[1]`. The bitstream is now that of the same design with `n-1 downto 0`.
- **The simulation models declare those ports as the design does (#11628)**: `( 0 to 3 )`, `( 5 downto 4 )`, `[0:3]`, so a test
  bench may connect them bit by bit.
