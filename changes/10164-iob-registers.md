In short:

- The Spartan-3E boards' minimum period counts the registers in the pads (IOB = TRUE, IDDR2, ODDR2) as ISE does, their clock enables
  and synchronous resets included: it was up to 1.6 ns too short.

In detail:

- **The registers in the IOBs (#10164):** the Silinx toolchain's timing report and the post-place & route simulation take ISE's delays for
  them, and the paths to their enables and synchronous set / resets, which were not timed. A design with none keeps its figures.
  Test: s3e-ioregs-trce.
