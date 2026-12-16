In short:

- **The lock example's state diagram checks with one warning, not eight:** its transitions no longer overlap; the lock
  works as before.

In detail:

- **The lock's state diagram, its transitions exclusive (#8618):** lock-fpga's and lock-circuit's `lock.fsm.json` checked
  with seven overlapping transitions (D1–D3's Clear and Enter both true, HOLD's alarm and done), which were right; the
  conditions now say the priority (`enter && !clear && ok`; HOLD's `done && !alarm` listed before `alarm`, which keeps
  the open synthesis's netlist at its 129 slices), so each state takes the same next state for every input as before,
  and lock.vhd is generated again. ALARM's "no exit" stays: the third failure locks it until a
  reset, by design.
