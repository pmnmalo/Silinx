In detail:

- **A VHDL `signed` slice of a run-time length divided by an integer (#11214)**: `g(h downto 0) mod 5`, `/` and `rem`, and an integer divided by such a slice, gave a wrong value when the integer fits the vector and not the slice
  (-1 for 1). They give `numeric_std`'s values.
