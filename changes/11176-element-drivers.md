In short:

- VHDL simulation: a bus kept in a record or in an array works: two units that drive it, or read it through an `inout` port, see its resolved value.

In detail:

- **VHDL: the elements of a record and of an array are resolved among their drivers (#11176),** as a signal of their own. The last value written stayed, with no message.
- An `inout` port connected to a record's field or an array's element reads it: the port only drove it, and the unit read `X`.
- A process that may write an element drives it from the start: a memory that two processes write at a variable address shows `X`, as in GHDL.
