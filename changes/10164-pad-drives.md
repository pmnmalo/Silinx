In short:

- The Spartan-3E boards' pad times (setup, hold, clock to pad, pad to pad) follow each pin's I/O standard, drive and slew: the
  output of a weak or a fast pin was reported with the time of a 12 mA, SLOW one.

In detail:

- **Pad times by standard, drive and slew (#10164):** the Silinx toolchain's timing report, its OFFSET checks and the post-place & route
  simulation take the delays ISE gives each; the hold into a block RAM has margins of its own. No minimum period changes.
  Test: s3e-pads-trce.
