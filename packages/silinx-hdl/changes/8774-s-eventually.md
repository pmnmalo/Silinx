In detail:

- **Liveness properties (#8774):** a concurrent assertion of one clock with `s_eventually` (`[a |-> | a |=>]
  s_eventually b`, `disable iff`) is lowered to its monitor: a wire `silinx$live<N>`, 1 while an obligation is outstanding,
  and its register `silinx$pending<N>`. The simulation runs them and checks nothing; Silinx's Verify proves them. Not
  checked, with a warning: `assume property` with `s_eventually`, a pass or else action, no clocking event.
