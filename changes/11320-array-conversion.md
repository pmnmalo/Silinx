In short:

- **VHDL**: conversions between array types that the design declares, and to and from `std_logic_vector`, are computed, in the simulation and in the synthesis.

In detail:

- **VHDL: a conversion between arrays (#11320):** `u_t(m)`, `m_t(v)` and `std_logic_vector(m)`, with an array type of the design, stopped the elaboration or the run with an internal error. An element or a slice of a conversion is synthesized too. Of elements of another type, or of another length, they are an error that says so; `bit` and `std_logic` are taken as one type here, and an array of one converts to an array of the other with no error (#11332).
