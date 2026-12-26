In short:

- **VHDL simulation:** a `process (all)` runs again when a signal changes that only a procedure called in it reads; its outputs kept an old value.

In detail:

- **`process (all)` and the procedures it calls (#10963):** the signals that a procedure reads in its own body, and those of the procedures and functions it calls, are
  in the process's sensitivity list, as VHDL-2008 says; only a function's were. The synthesis was right. Verilog's `always @*` is as it was: the language leaves a
  task's body out.
