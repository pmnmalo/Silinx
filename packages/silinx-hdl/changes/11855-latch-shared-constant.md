In detail:

- **What a latch is given is written behind a double inversion (#11855):** Yosys's `proc_dlatch` takes a constant among the multiplexers of a
  latch's data for its set or reset, and takes it away from what else reads them. It goes through multiplexers alone, and the inversions
  go in its later passes. `synth-latch.js` writes it for the variables and the signals of a combinational block that some path leaves as
  they were; a latch's own reset by a constant stays one. Test: latch-shared-constant. So it is through a task's `inout`,
  wider than the signal too, and through a variable that carries the latch's value and gives it back; not yet for a constant given to that
  variable itself.
