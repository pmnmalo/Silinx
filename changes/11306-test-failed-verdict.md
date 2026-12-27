In short:

- **A test bench that prints TEST FAILED has failed:** Run Regression, the mutation check, the exercises' and the labs'
  test benches no longer pass a Verilog test bench whose checks went wrong, nor a UVM one with errors.

In detail:

- **One judgement of a test bench's run (#11306):** the Test Bench Wizard's Verilog and SystemVerilog test benches print
  `TEST FAILED` with `$display`, which the regression took for a pass; so did a UVM test bench's `UVM_ERROR` reports. The
  regression, the mutation check, the MCP's `simulate`, an exercise's test bench and a lab's simulation now ask the same
  function (`core/bench-verdict.js`), for the test benches already generated too; `simulate`, the exercises and the labs
  also take a printed `ERROR: …` for a failure, as the regression did. A count of none (`TEST FAILED: 0`) and the word
  "failed" in a sentence are no failure.
