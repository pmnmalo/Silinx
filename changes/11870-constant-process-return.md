In short:

- **A process that reads no signal is no longer refused** by the synthesis when a statement comes after a `return`, or a loop is left early by `next` or `exit`.

In detail:

- **A combinational process that reads no signal, with a statement after a `return` (#11870),** or a loop left early, was refused: "Latch inferred
  … from always_comb process". It is built now, with Yosys's warning of a latch of what is given there, which the circuit does not have.
