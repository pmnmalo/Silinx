In short:

- Silinx HLS: the functions of a `DATAFLOW` region and the `hls::task`s are made for the board's clock, no longer always for 100 MHz.

In detail:

- **Silinx HLS: a `DATAFLOW` region's processes and the tasks scheduled for the clock and the family of the board (#10194)**, as the rest of the
  design: they were always scheduled for 10 ns, so took more cycles than needed on a slower clock, and on a faster one could miss its timing.
