In detail:

- **Try it after regenerating another board's constraints runs once (#8792):** the bench's run took the design as it ran
  with the constraints read before Try it regenerated them (#3742), so the check for a change saved while it was
  prepared (#8405) found one and compiled it again ("the design changed: run again."); the constraints are read first.
