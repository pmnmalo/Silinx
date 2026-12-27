In short:

- **VHDL**: a string literal, `"0110"`, is read for an array of `std_logic` (or of `bit`, `character`…) that the design declares.

In detail:

- **VHDL: a string literal for an array type of the design (#11311):** `signal m : m_t := "01"`, given, assigned, passed to a subprogram, joined by `&` or compared, which was refused ("array value expected"). One of another length, or with a character that the elements do not have, is an error that says so.
