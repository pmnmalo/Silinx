In short:

- **VHDL**: a record converted to its own type, `rec(x)`, no longer stops the simulation.

In detail:

- **VHDL: a record converted to its own type (#11852):** `z <= rec(x);`, x a rec, stopped the simulation with "Cannot read properties of undefined"; it is x as it is, and so for a record in a record, for an element of an array of records, and for a function's result. To another record type, though its fields are the same, or of a value that is no record, it is an error, "a conversion to 'oth' of a value that is no record of that type", as in GHDL; it was synthesized with nothing said. Test: lang-vhdl-record-convert.
