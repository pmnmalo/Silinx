In short:

- **VHDL, a wrong circuit corrected**: two state machines whose types share a state name, `idle` at different positions, are simulated and made as
  written. The name took the position it has in the type declared last, so one of the two machines was wrong, with no message.

In detail:

- **VHDL: a literal of two enumeration types (#11944)** is the one of the type that its context asks for, in Check Syntax, the simulation and the
  synthesis. Where nothing says which, `for i in idle to run`, an error names the types and how to write it, `state'(idle)`, in Portuguese too.
