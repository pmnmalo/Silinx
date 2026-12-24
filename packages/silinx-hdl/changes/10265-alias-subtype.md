In detail:

- **A VHDL alias with a subtype of its own (#10265)** has the bounds and the direction it says, no longer those of the object it names. One of
  another length, or an array of vectors under other bounds, is an error.
