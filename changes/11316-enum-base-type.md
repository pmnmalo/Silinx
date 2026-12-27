In short:

- **SystemVerilog**: `enum logic [1:0] {IDLE, RUN} state, next;`, an enumeration with a base type and no `typedef`, is read.

In detail:

- **SystemVerilog: an enumeration's base type in a declaration with no `typedef` (#11316):** `logic`, `reg`, `integer` and `time` were a syntax error there; `bit`, `int` and `byte` were read.
