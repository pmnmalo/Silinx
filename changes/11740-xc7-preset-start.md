In short:

- **A register with a preset or a set and no initial value powers up at 1 on the 7-series and the Zynq-7000**, its
  library's default. The Silinx toolchain's bitstream started it at 0.

In detail:

- **The power-up value of a flip-flop with no `INIT` written, on the 7-series (#11740):** an `FDPE` or an `FDSE`, an
  instance or a register that the synthesis makes, starts at 1 in the bitstream and in the model of the routed design. A
  written 0 or 1 is kept.
- **The user guide says when a VHDL `bit` starts at 1 on the board (#11740):** one with a preset or a set and no value written, which
  starts at `'0'` in the simulation (`docs/user/en/simulating.md`).
