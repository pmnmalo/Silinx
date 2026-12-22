In detail:

- **`c ? x : y` between two unpacked structs or arrays (#9730):** a struct with a string or a real beside an integral
  member, or an array, stopped the simulation with an internal error; it is the one chosen now, in a struct of structs and
  in a function too, and with an unknown condition the two are combined element by element (IEEE 1800-2017 11.4.11).
