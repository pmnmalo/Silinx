In short:

- **SystemVerilog**: an `always_comb` whose signals are read by the function it calls is simulated as its circuit works.
- **Check Syntax**: a warning for an always block that never runs again, as only a task or a function that it calls reads its signals.

In detail:

- **SystemVerilog: always_comb and always_latch wait for what the functions they call read (#11908, IEEE 1800-2017, 9.2.2.2.1):** one whose signals were read only inside a void function, `always_comb p();`, never ran again in the simulation, while the synthesis made its circuit. It waits for the signals that the functions it calls read, by those that they call too, a package's and a class's among them; not for what a task reads. Its first run, at time 0, comes after every initial and always has started, wherever it is in the file. Who sees a difference by that order: an initial or an always that reads, at time 0 with no delay, what an always_comb gives sees x, where it saw the value if the block came before it in the file; what counts the runs or the changes of time 0 may count one fewer. From the first delay on, `#0` too, the values are the same. Test: lang-verilog-sv-comb-calls.
- **Check Syntax: a block that waits for nothing (#11908):** an `always @*`, or an always_comb that calls a task, whose signals are read only by the task or the function that it calls, has a warning that names them, with its explanation and in Portuguese.
- **Verilog to VHDL: a function that reads the module's signals (#11908)** is an `impure function`, declared after them, and the process that calls it has them in its sensitivity list; one that reads what the block has just given with = has no translation, and says so.
