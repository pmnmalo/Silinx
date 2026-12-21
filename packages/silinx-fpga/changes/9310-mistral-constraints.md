In detail:

- **src/mistral-constraints.js, the Cyclone V's constraints as nextpnr-mistral takes them (#9310-#9314):**
  mistralConstraints(model, bits, qsfName) -> { model, warnings }: an `IO_STANDARD` other than 3.3-V LVTTL, a weak pull-up
  and any other instance assignment to a port said not applied, port by port (#9310); an assignment to a whole bus or a
  pattern given to each bit (#9311); a line kept as it is said, but `set_global_assignment` (#9312); a clock of no port said
  and left out (#9314). open-flow-mistral's Place & Route logs them as warnings, and each clock's constraint is its own
  period, not nextpnr's (the fastest clock's, its `--freq`, #9313).
