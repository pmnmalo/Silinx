In short:

- **Synthesis:** a process's variable that keeps its value (`if en = '1' then r := d; end if; q <= r;`) gives `q` the value kept.
  On the board and in the compiled simulation `q` followed `d` even with `en` at 0, though a latch was announced. Verilog's
  blocking assignments had the same fault, and Silinx 16.0.3 has it.

In detail:

- **A latched variable read in its own process (#10745):** the synthesis writes the value it keeps in a block of its own, as
  Yosys wires what else reads it in the process to the latch's data. Every other process is written as before.
