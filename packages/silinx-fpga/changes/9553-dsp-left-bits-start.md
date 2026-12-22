In detail:

- **The initial value of the bits `xilinx_dsp` leaves in flip-flops (#9553):** it clears a whole register's when a DSP takes
  some of its bits; `synth-dsp.js` marks the registers with a bit that starts at 0 before it and gives them it back after it
  (`setundef -init -zero`). An undefined start beside a 0 in the same register is 0 too. Test: synth-dsp.
