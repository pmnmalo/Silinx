In detail:

- **The routed connections measured against the estimate's (#6793):** research/synth-quality/net-delay.mjs routes the
  examples on the Basys2-250 and the Nexys2-1200 at Fast and Speed. It sets each connection's routed delay against its
  driver, fan-out, load pin and slice, and the estimate against the routed period and its ranking of two netlists. A
  LUT-to-LUT connection stays inside one slice in 18 % of the critical ones. A model priced by the load's pin is no better
  at ranking netlists than `NET` (7 of 12 pairs either way), so `NET` stays. The estimate's resolution within a design is
  about 3 to 4 %, the size of the mapping rules' margins (findings in research/synth-quality/README.md).
