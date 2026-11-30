In short:

- The System examples (and the processor boards' examples) keep their System on their bench: none has a System document
  any more.

In detail:

- **The System examples bench-only (#6477, the bench-only design's phase 2):** the 33 examples with a System document
  (uart-avr, spi-avr, i2c-avr, regs-avr, adc-pmod, uart-zynq, regs-zynq, the uart-fpga-* and the processor boards'
  examples) have it moved onto their bench (`bench/bench.circ.json`, a processor board's with a shield
  `shield/shield.circ.json`) and deleted, as an older project's is when it opens. New Project from a processor board's
  example on another board of its type changes its board's part on the bench. The tests read an example's System from its
  bench (`test/example-system.mjs`).
