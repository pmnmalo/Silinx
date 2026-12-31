In short:

- **VHDL**: Check Syntax takes `"10" & v` as two elements of an array of vectors.

In detail:

- **VHDL: `"10" & v` for an array of vectors (#12027):** an `&` of a string literal and a vector is two elements of an array of vectors where one is expected, as `v & w` was; Check Syntax refused it ("… is a std_logic_vector: convert it"), and the simulation had it right.
