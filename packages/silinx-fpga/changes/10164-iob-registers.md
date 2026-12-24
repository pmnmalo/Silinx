In short:

- The Spartan-3E's timing has trce's delays for the registers in the IOBs, and times their clock enables and synchronous set / resets:
  minimum periods were up to 1.6 ns too short.

In detail:

- **The registers in the IOBs (#10164):** clock to IQ 0.508 ns, setup at O1 0.684, O2 0.650, T1 0.483 (0.6 and 0.5 estimated before); new
  paths into ICE, OCE, TCE and a synchronous SR; a wire out of IQ1 / IQ2 counted 0.271 ns longer and one into T1 0.243 (timing.js,
  timing-arcs.js). `SPEED_4.pad` has `Tioock2`, `Tioceck`, `Tiosrck`, `wireIQ` and `wireT` more. Checked on ten routed designs, two of them in no fit.
  A design with no register in an IOB keeps its figures. Test: s3e-ioregs-trce.
