In detail:

- **A run that stops at the last event (#9338):** `sim.run(until, { stall: true })` leaves the time at the last event's when
  nothing is left to run, instead of going on to `until`.
