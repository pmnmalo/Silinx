In detail:

- **The usability tests expect the stopwatch's 56 signals (#6203):** the constraints, emulator and tablet tests wait
  for the stopwatch's Check Syntax line as it is since its `to_decimal` gives each multiplier its own register.
