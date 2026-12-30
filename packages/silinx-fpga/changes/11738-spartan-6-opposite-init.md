In short:

- **On the Spartan-6, a flip-flop or latch instance with the `INIT` opposite to its set or reset starts at that `INIT`**; it
  started at the value of its set or reset. One with neither (`FD`, `FDE`, `LD`, `LDE`) and `INIT` 1 starts at 1: it started at 0.

In detail:

- **The opposite `INIT` of an instance, on the Spartan-6 (#11738):** `synth-s6-starts.js` maps those instances onto Yosys's own
  flip-flops and latches before the synthesis, which makes them of cells that the device has.
  Run only for a design that names one of those cells: another's netlist stays as it was.
