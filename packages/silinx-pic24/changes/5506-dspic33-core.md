In short:

- **The dsPIC33's core:** `silinx-pic24/dspic` runs the dsPIC's DSP instructions, and assembles them.

In detail:

- **The dsPIC33's core (#5506):** an entry of its own, `silinx-pic24/dspic` (`DspCPU`, `dspAssemble`): the PIC24's core with the DSP
  engine: the two 40-bit accumulators, MAC, MSC, MPY, MPY.N, ED, EDAC, CLR, MOVSAC with their prefetches and write-back, ADD,
  SUB, NEG, LAC, SAC, SAC.R, SFTAC, MUL.xx to an accumulator, DIVF and the branches on the accumulators' flags; saturation, rounding, fractions and
  integers, signed, unsigned and mixed; DO, four loops deep; modulo and bit-reversed addressing; the arithmetic error
  traps. Its encodings are xc16-as's, its results the reference manual's worked examples'; the core alone, no chip's memory map nor peripherals.
- **The PIC24's core with places for it (#5506):** its instructions' handlers a field of the CPU (`cpu.ops`), a pointer's step and
  offset two of its methods; it behaves and runs as before.
