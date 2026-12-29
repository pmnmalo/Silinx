In short:

- **An output port in a process's sensitivity list is now refused in a VHDL-93 source**, as ISE refuses it: `process (a, q)` reads `q`. To
  correct it, use an internal signal (the quick fix does it), or put the source in VHDL-2008, which accepts it.

In detail:

- **Where an output port's reading is said (#11591):** `Object <q> of mode OUT can not be read.` is now also said of a process's sensitivity
  list that names an output port, and of a `wait on` that does, which gave no error when no statement of the process read the port. A
  statement over several lines is said at the line and column that name the port, no longer at its first line. A process has at most two
  messages for each port, its list's and its first reading's. The lines are those XST names; nothing is said in VHDL-2008.
