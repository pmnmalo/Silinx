In detail:

- **The wires to the registers in the IOBs (#10164):** the Spartan-3E's timing counts the wires into a second output register and into the
  set / resets and enables as long as ISE does on average; minimum periods they set were up to 0.35 ns shorter. A design with no
  register in an IOB keeps its figures. Test: s3e-ioregs-trce.
