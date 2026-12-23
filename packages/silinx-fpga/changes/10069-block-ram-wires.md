In short:

- The Spartan-3E's timing counts the wires into a block RAM's address in full: they were 0.18 ns too short.

In detail:

- **The wires into a block RAM's address (#10069):** a delay of their own in the timing model (timing.js, the class
  `hard_addr`), fitted on ISE's delays of two routed designs and checked on two others. A design whose critical path ends at a
  block RAM's address had a period up to 4 % shorter than ISE's. Test: fpga-timing.
