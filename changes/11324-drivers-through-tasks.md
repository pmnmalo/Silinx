In short:

- **Check Syntax and the synthesis**: a signal that two processes assign through tasks, functions or procedures is an error, "Multi-source", as one that they assign themselves. It built wrong hardware with no error.

In detail:

- **A signal assigned by two processes through what they call (#11324):** the check of the nets driven twice reads the assignments of the tasks, functions and procedures that a process calls, and that those call, and gives the lines of the calls. A design with no tri-state was stopped later, at its netlist, with no line of the source; one with an `inout` or a `'bz` anywhere was built, with constant registers. A correct design, with one
  loop variable used in a task and in a block, was stopped at its netlist, and is built now. A design with one now stops until one process alone assigns the signal. The loops' variable that several blocks share (#11183) may be used in a task or in a function too.
