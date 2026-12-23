In detail:

- **Optimization Maximum (#9522):** `spec.maximum: true` (`maximumOf(impl)`, open-steps.js) at `synthGoal: 'speed'` has the
  iCE40's, the ECP5's and the Gowin's Place & Route try up to 40 seeds for five minutes at most, never fewer than Speed's
  (`seedPlan`, `src/nextpnr-seeds.js`); the other families do not read it.
