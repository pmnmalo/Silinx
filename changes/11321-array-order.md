In short:

- **VHDL**: `<`, `<=`, `>` and `>=` compare two arrays of a type that the design declares.

In detail:

- **VHDL: the order of two arrays (#11321):** `m < n`, of arrays of `std_logic`, `bit`, `integer`, `character`, `boolean` or an enumeration, stopped the run ("operator < on arrays"). Of other elements it is an error at Check Syntax.
