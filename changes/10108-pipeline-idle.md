In detail:

- **A pipelined function's `ap_idle` (#10108):** at a II over 1 it rose as soon as no call was in the pipeline, before the module could
  take the next one: a circuit that starts a call for one cycle when `ap_idle` is 1 lost it. It rises now when a call is taken at once.
  Silinx HLS's co-simulation did so and said "a call did not end" for a function of few stages; it waits for `ap_idle`. A circuit that
  holds `ap_start` until `ap_ready`, as the protocol says and as Silinx's AXI4-Lite slave does, was right already.
