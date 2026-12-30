In short:

- **A Verilog `for` loop whose body changes the loop's variable gives the right circuit, or an error**: it gave a wrong one,
  without a word.

In detail:

- **The loop's own variable changed in its body, in the synthesis (#11780):** `for (i = 0; i < 4; i = i + 1) begin … i = i + 1; end` was
  built as if the body did not change `i`. It now does what the simulation does where each change is known, through a task too;
  one that depends on the circuit's inputs is an error at its line.
