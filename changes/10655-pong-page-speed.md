In short:

- **pong runs at real time in the page's Try it** again (Basys2): it had fallen to 0.4 of real time.

In detail:

- Chrome gave up optimizing the compiled engine's code of a design with many values, pong-fpga's 273 (#10655, since #10520):
  its loop held them all in registers, "Function is too big to be optimized", and ran two times slower; Node's engine took it.
  The loop now holds 160 at most, those used most. In the page, on a Mac: pong at 1.0 of real time (0.4 before, 0.9 before
  #10520), blinky, stopwatch and vga at 1.0 as before; micro80 on the Nexys2 at 0.27 (0.37 before, 0.14 before #10520).
