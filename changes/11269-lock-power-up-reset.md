In short:

- **lock-fpga**: the first digit typed is shown alone on the display, the others blank, when Reset was not pressed first.

In detail:

- lock-fpga makes a reset at power-up, as isqrt-fpga and micro80-fpga do, and takes BTN2, its Reset, through the same two
  flip-flops, synchronised to the clock (#11269). The digits typed are kept by a C++ static (`typed.cpp`), which has its
  first value from a reset: used without one, the lock showed 0002 for the first digit, 2. Its code, its lock-outs and its
  alarm were right. A project already made from the example keeps its own `top.vhd`.
