In detail:

- **Program blocks (#8814):**
  - The Verilog parser reads `program … endprogram` as a module marked `program: true`. It refuses `always` and module instances inside it, and no longer refuses `program` itself.
  - The simulator holds a program's `initial` processes and their threads in a reactive queue, run once the time step's active and nonblocking regions have settled, and finishes (`'program'`) when they have all ended.
  - Synthesis refuses a program's processes.
  - The interface flattening reads a program's interface ports.
