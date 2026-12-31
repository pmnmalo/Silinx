In short:

- **A false latch warning gone**: a Verilog `for` loop that changes its own variable and writes a vector at its index had one for each bit.

In detail:

- **A bit written at the index of a loop that changes its own variable (#11936):** it is written to Yosys at the constant the index is in that turn, and
  what the turns give whole has no latch warning; the circuit was right. A task called in the loop that writes at its argument still has it.
