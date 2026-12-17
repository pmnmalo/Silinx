In short:

- **Liveness properties:** Verify Assertions proves that something comes eventually, written as SystemVerilog's
  `assert property (@(posedge clk) req |-> s_eventually ack)`. A failure is shown as the loop of clock cycles that
  never brings it.

In detail:

- **Liveness proofs (#8774):** the Verilog front end reads `s_eventually` in a concurrent assertion of one clock
  (`|->`, `|=>`, none, `disable iff`) and lowers it to its monitor. `core/verify-live.js` translates the module's AIG to
  safety (liveness to safety: a saved state, a flag per property, the assumptions kept), and ABC's bmc3 and pdr check
  it. The verdicts are proved, failed (the property's place, its loop, the cycles before it, a bench that plays the loop
  twice) or bounded. The MCP's `verify` gives the same, its data's `lives`, `live` and `safety`.
