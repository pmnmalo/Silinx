In detail:

- **A pull request's check runs the timed simulations when the timing changes (#10211):** a change to the Spartan-3E's static
  timing (`timing.js`, `timing-arcs.js`, `timing-checks.js`, `timing-clocks.js`) or to the post-place & route model
  (`core/sim-model.js`, `core/sdf.js`) runs `test/sim-model-par.test.js` and vga-fpga's timed simulations, in VHDL and in
  Verilog; the longer examples' stay in the nightly run.
