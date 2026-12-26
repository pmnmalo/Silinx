In detail:

- **SystemVerilog simulation: a cast to a 2-state type (`int'`, `byte'`, `bit'`, a type of `bit`s) makes x and z 0 (#11174),** as assigning to a variable of that type does. It kept them.
