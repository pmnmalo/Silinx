In short:

- **The dsPIC33E's own instructions:** `silinx-pic24/dspic` runs and assembles CALL.L, GOTO.L, CPBxx, MOVPAG and MULW, with the dsPIC33E's cycles.

In detail:

- **The dsPIC33E's CPU outside its DSP engine (#5506):** CALL.L, GOTO.L, CPBEQ, CPBNE, CPBGT, CPBLT, MOVPAG, MULW, REPEAT's 15 bits and
  its whole Wn; its own words for the computed RCALL, GOTO and BRA and for CPSxx, as xc16-as gives them; the Stack Frame Active bit through
  calls, exceptions and returns; the cycles of its data sheet: branches, calls and returns, table reads, program words read as
  data, reads of the registers outside the CPU's. A PIC24 has none of it.
