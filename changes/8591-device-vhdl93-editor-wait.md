In detail:

- **device-vhdl93 waits for the new Petri net's editor (#8591):** Add Source opens the new drawing without waiting for
  it; under CI's load its editor became the active document after the test had opened the bench. The test now waits
  for the Petri net's editor before it opens the bench.
