In detail:

- **The synthesis Verilog of what leaves a loop early (#10732, #10742, `src/synth-leave.js`):** a function's `return` in a loop
  guards what comes after the loop and its later turns; `exit when` and `next when` have their condition, and a label its loop;
  a procedure's or a task's `return`, SystemVerilog's `break` and `continue` are written, where they were refused.
- **An `out` parameter that a path does not assign** starts at its type's first value, as in the simulator, with a warning.
