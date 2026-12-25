In short:

- **pong runs at real time in the page's Try it** again (Basys2): it had fallen to 0.4 of real time.

In detail:

- Chrome refuses, since October 2026, to optimize a function whose stack frame is over 4 KB, and for good. It met that limit on
  the compiled engine's code of pong-fpga (273 values, all in registers since #10520) when it replaced it while it ran, as the
  frame then holds the interpreter's registers too; the code stayed two times slower (#10655). Corrected with #10683.
