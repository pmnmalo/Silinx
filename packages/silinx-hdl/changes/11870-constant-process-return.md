In detail:

- **A block that reads no signal is an `always_comb` only when every path gives its signals (#11870):** one with a signal that some path leaves
  (`latchedOf`), a statement after a `return` too, stays an `always @*`, where Yosys warns of a latch in place of refusing it. Test:
  synth-constant-blocks.
