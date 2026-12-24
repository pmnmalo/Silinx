In detail:

- **Aggregates and cases longer than a call takes arguments (#10356):** a VHDL aggregate (its elements in order or named, its
  bounds given or its own) and a Verilog `case` of more than about 110,000 words stopped the elaboration with "Maximum call
  stack size exceeded". They are gone through with loops. Test: `test/elab-large.test.js`.
