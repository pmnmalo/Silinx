In detail:

- **The logic analyzer's pair of clocks is known by `silinx_tck` (#10097):** the wrapper's net of JTAG's clock, renamed; a
  design's own clock named `tck` is no longer left out of the pairs said not timed.
