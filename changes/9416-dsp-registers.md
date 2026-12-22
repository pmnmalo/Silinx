In short:

- A multiplier's register that starts at or is reset to a value other than 0 works with the Silinx toolchain on the 7-series and the Spartan-6

In detail:

- **A multiplier's register that starts at a value other than 0, on the 7-series and the Spartan-6 (#9416):** the
  synthesis no longer stops ("Assert `it->second[i] == State::S0 …' failed", in Yosys's `xilinx_dsp.cc`): the register
  stays in flip-flops, its initial value kept, and the multiplier in its DSP. Any of the DSP's registers
  (A, B, C, D, AD, M, P) did it when the bit that starts at 1 was not among those the DSP takes: a 32-bit product, on three
  DSPs, or a register wider than the product. The other designs' netlists are the same, byte for byte (the twelve examples).
- **A multiplier's output register reset to a value other than 0 (#9551):** its bits reset to 1 are flip-flops; it was
  packed into the DSP, whose reset gives 0, with no message.
- **The DSP48E1's simulation model (#9552):** its registers take their inputs on the clock's rising edge; they did on the
  falling one, a clock early in a post-synthesis simulation when a flip-flop feeds them. Tests: synth-dsp, unisim-xc7.
