In short:

- **VHDL**: an aggregate given by its places to an array's or a record's port is simulated.

In detail:

- **VHDL: an aggregate given by its places to an array's or a record's port (#12026):** `u : entity work.p port map (("01", "10"), a);`, the port an array of vectors or a record, stopped the simulation at its start with an internal error; only the aggregate with names, `(0 => "01", 1 => "10")`, was given the port's type. Both are now.
