In detail:

- **VHDL: a slice of a string as a target (#12087):** `g(2 to 4) := "xyz"` stopped the simulation (`invalid assignment target strslice`). It is assigned, in variables, signals, records, arrays and aliases; one character of a record's string too.
