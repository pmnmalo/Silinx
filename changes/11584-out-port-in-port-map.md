In short:

- **An output port connected to an instance's input is now refused in a VHDL-93 source**, as ISE refuses it: in VHDL-93 an output cannot be
  read. To correct it, give the output's value to an internal signal, connect the instance to that signal and write `q <= q_int;` (the quick
  fix does it), or put the source in VHDL-2008, which accepts it.

In detail:

- **An output port in a port map (#11584):** `port map (a => q)`, `q` an output of the module and `a` an input of the instance, reads `q`,
  which VHDL-93 does not allow: Check Syntax, the check as one types, the labs and the grading now say `Object <q> of mode OUT can not be
  read.`, as of an output read by a statement. A bit, a slice or a conversion of it too, and an `inout` of the instance; not its length
  (`q'length`), nor in VHDL-2008. XST refuses the same forms (HDLParsers:1411). The
  quick fix (an internal signal) is offered there as well.
