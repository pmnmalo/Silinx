In detail:

- **A variable that keeps its value, given as an `inout` (#11819):** `keptValues` (`synth-latch.js`) took what a call gives back as
  assigned whole. It goes through the procedure's paths now (`inoutOf`), bit by bit, for the constant arguments of the call: what a
  path leaves is kept, and read from the latch, in the procedure too. A static Verilog task's `output` the same. Test: synth-latch.
- **What a called body assigns by name (#11841, #11843):** `keptValues` goes through every call's body, the calls in it too, in place of only
  noting the process's variables in the first. A module's signal given there is kept, and is one that the block of another kept variable
  writes under a name of its own. Test: synth-inout-kept.
- **The turns of a loop that moves its own variable (#11826)** are not known to `keptValues`, which took the header's.
- **A copy of what nothing reads before it is given** (a loop's variable) starts at 0 in the block of a kept variable, not at its own value,
  whose reading made a false latch of it. A loop that is not left early runs its first turn on every path where its header says so. Test:
  synth-inout-kept.
- **`sameExpr` knows a variable of the process in its procedures (#11867)**, so `v := v` is nothing there too; and a variable read before
  any path has given it, then given whole, is kept (`early`): what it is given may be what it was. Test: synth-inout-kept.
