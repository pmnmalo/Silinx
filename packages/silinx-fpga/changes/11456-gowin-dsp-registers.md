In short:

- Gowin boards: an instantiated DSP's registers do what the source says in four cases where they did not: a reset mode left out,
  the second pre-adder of a pair on a clock of its own, an ALU54D's B register, a register turned off with a plain `0`.

In detail:

- **A Gowin DSP's reset mode left out (#11456):** synchronous, the primitives' default, where the packer set it asynchronous as
  Apicula 0.32's does; a pre-adder's `BSEL_MODE` left out is 1. Test: gowin-dsp-registers.
- **A pre-adder's low half (#11457):** its A and B registers have its own clock, enable and reset, which went to the multiplier's.
- **An ALU54D's B register (#11458):** its synchronous reset its own; A's was set for both.
- **A DSP parameter with no width (#11464):** `AREG(0)`, 32 bits in Verilog, turned the register on; it is off, as `1'b0`.
