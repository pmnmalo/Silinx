In short:

- **Check Syntax no longer says that an input is never used** when a task or a procedure reads it.

In detail:

- **Check Syntax: an input or a signal read only by a task, a void function or a procedure (#11913)**, in Verilog and in VHDL, was said never used, and so was a bit given to one in its call, `p(v(1))`. The bits of a bus
  that nothing reads are still named, and a signal that only a procedure reads and nothing assigns now has its warning.
  A signal of two drivers that only a procedure or a task reads is now the error of multiple drivers, as one that the process reads: it was a warning that nothing reads it, and one of the two was left out of the circuit. Its simulation, whose value was right, is refused with it.
