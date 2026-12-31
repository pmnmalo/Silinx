In detail:

- **VHDL: a table indexed by a state type (#12053)** is taken when a second state type that shares a name with it, `idle`, is declared after the table: it was
  refused as if nothing said which type `idle` is of.
