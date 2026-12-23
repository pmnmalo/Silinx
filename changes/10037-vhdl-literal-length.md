In detail:

- **The length of a `signed` with a string literal (#10037):** in VHDL `y <= v + "0001"` gave a false "width mismatch" warning, the
  literal counted with one bit more; the result has the length the package gives it. With `std_logic_signed` the literal is
  signed in a `report`'s text too.
