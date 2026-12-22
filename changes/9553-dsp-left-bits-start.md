In detail:

- **The bits of a register beside a multiplier's DSP start at 0 as written, on the 7-series and the Spartan-6 (#9553):**
  when a DSP takes some of a register's bits, those left in flip-flops keep their initial value 0. They had lost it: one
  loaded with a constant 1 was 1 from the start, before the first clock edge. The DSPs take the same registers as before, and
  the twelve examples' netlists are the same, byte for byte. Test: synth-dsp.
