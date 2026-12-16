In short:

- **isqrt-fpga's random test bench:** `sim/tb_isqrt_random.vhd` tests the C function's hardware at random through its
  handshake, against `isqrt.c` itself.

In detail:

- **isqrt-fpga's constrained-random bench (#8696):** made by the Test Bench Wizard (the handshake guessed, 64 values of
  `n` from seed 1, 0 and 255 among them, the expected values from `isqrt.c`); TEST PASSED in VHDL and in Verilog, its cover
  points counted, and a wrong C's first mismatch reported with its cycle and the seed.
