In detail:

- **The Cyclone V's resources (#9219):** `resources.js` describes the Cyclone V's own resources, its M10K blocks, DSP blocks,
  global clock buffers (their number not known) and fractional PLLs (`pll`, the Clocking Wizard's `altera_pll`), counted from
  synth_intel_alm's cells; the synthesis's utilization keeps its rows, the PLLs among them, with the part's totals.
